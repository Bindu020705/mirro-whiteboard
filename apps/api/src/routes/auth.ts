import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { registerSchema, loginSchema } from '@mirro/shared';
import { config } from '../config.js';
import { User, Workspace, WorkspaceMember } from '../models.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../utils/errors.js';

export const authRouter: Router = Router();

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function signAccessToken(user: { _id: unknown; name: string; email: string; tokenVersion: number }) {
  return jwt.sign(
    {
      sub: String(user._id),
      name: user.name,
      email: user.email,
      tv: user.tokenVersion,
    },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn as SignOptions['expiresIn'] }
  );
}

function signRefreshToken(user: { _id: unknown; tokenVersion: number }) {
  return jwt.sign(
    {
      sub: String(user._id),
      tv: user.tokenVersion,
      type: 'refresh',
      jti: crypto.randomUUID(),
    },
    config.refreshSecret,
    { expiresIn: config.refreshExpiresIn as SignOptions['expiresIn'] }
  );
}

function setAuthCookies(res: import('express').Response, accessToken: string, refreshToken: string) {
  const cookieBase = {
    httpOnly: true,
    sameSite: config.isProduction ? ('none' as const) : ('lax' as const),
    secure: config.isProduction,
    path: '/',
  };
  res.cookie('mirro_token', accessToken, { ...cookieBase, maxAge: 24 * 60 * 60 * 1000 });
  res.cookie('mirro_refresh', refreshToken, {
    ...cookieBase,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/auth',
  });
}

function sanitizeUser(user: {
  _id: unknown;
  name: string;
  email: string;
  avatar?: string;
  createdAt?: Date;
  updatedAt?: Date;
}) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    avatar: user.avatar ?? '',
    createdAt: user.createdAt?.toISOString() ?? new Date().toISOString(),
    updatedAt: user.updatedAt?.toISOString() ?? new Date().toISOString(),
  };
}

authRouter.post('/register', async (req, res, next) => {
  try {
    const parsed = registerSchema.parse(req.body);
    const email = parsed.email.toLowerCase();

    const existing = await User.findOne({ email }).lean();
    if (existing) {
      throw new HttpError(409, 'An account with this email already exists', 'EMAIL_EXISTS');
    }

    const passwordHash = await bcrypt.hash(parsed.password, 12);
    const user = await User.create({
      name: parsed.name,
      email,
      passwordHash,
      tokenVersion: 0,
    });

    // Create a personal default workspace for new users
    const workspace = await Workspace.create({
      name: `${parsed.name.split(' ')[0]}'s Workspace`,
      description: 'Personal collaborative workspace',
      ownerId: String(user._id),
    });
    await WorkspaceMember.create({
      workspaceId: String(workspace._id),
      userId: String(user._id),
      role: 'owner',
    });

    const token = signAccessToken(user);
    const refreshToken = signRefreshToken(user);
    user.refreshTokenHash = hashToken(refreshToken);
    await user.save();
    setAuthCookies(res, token, refreshToken);

    res.status(201).json({
      user: sanitizeUser(user),
      token,
      defaultWorkspaceId: String(workspace._id),
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const email = parsed.email.toLowerCase();

    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user || !user.passwordHash) {
      throw new HttpError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const match = await bcrypt.compare(parsed.password, user.passwordHash);
    if (!match) {
      throw new HttpError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const token = signAccessToken(user);
    const refreshToken = signRefreshToken(user);
    user.refreshTokenHash = hashToken(refreshToken);
    await user.save();
    setAuthCookies(res, token, refreshToken);

    res.json({
      user: sanitizeUser(user),
      token,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', async (req, res, next) => {
  try {
    const refreshToken =
      req.cookies?.mirro_refresh ||
      (typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : null);
    if (!refreshToken) {
      throw new HttpError(401, 'Refresh token missing', 'NO_REFRESH_TOKEN');
    }

    let payload: { sub: string; tv: number; type?: string };
    try {
      payload = jwt.verify(refreshToken, config.refreshSecret) as typeof payload;
    } catch {
      throw new HttpError(401, 'Invalid or expired refresh token', 'INVALID_REFRESH');
    }
    if (payload.type !== 'refresh') {
      throw new HttpError(401, 'Invalid token type', 'INVALID_REFRESH');
    }

    const user = await User.findById(payload.sub).select('+refreshTokenHash');
    if (!user || user.tokenVersion !== payload.tv) {
      throw new HttpError(401, 'Session revoked', 'SESSION_REVOKED');
    }

    // Strict refresh-token rotation: reject reused/superseded refresh tokens
    const incomingHash = hashToken(refreshToken);
    if (!user.refreshTokenHash || user.refreshTokenHash !== incomingHash) {
      throw new HttpError(401, 'Refresh token has already been rotated or revoked', 'REFRESH_REVOKED');
    }

    const newAccessToken = signAccessToken(user);
    const newRefreshToken = signRefreshToken(user);
    user.refreshTokenHash = hashToken(newRefreshToken);
    await user.save();
    setAuthCookies(res, newAccessToken, newRefreshToken);

    res.json({ user: sanitizeUser(user), token: newAccessToken });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', requireAuth, async (req, res, next) => {
  try {
    if (req.auth && !req.auth.evalBoardId) {
      await User.updateOne(
        { _id: req.auth.userId },
        { $inc: { tokenVersion: 1 }, $set: { refreshTokenHash: null } }
      );
    }
    res.clearCookie('mirro_token', { path: '/' });
    res.clearCookie('mirro_refresh', { path: '/api/auth' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    if (req.auth!.evalBoardId) {
      res.json({
        user: {
          id: req.auth!.userId,
          name: req.auth!.name,
          email: req.auth!.email,
          avatar: '',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        evalRole: req.auth!.evalRole,
        evalBoardId: req.auth!.evalBoardId,
      });
      return;
    }
    const user = await User.findById(req.auth!.userId).lean();
    if (!user) {
      throw new HttpError(404, 'User not found', 'NOT_FOUND');
    }
    res.json({ user: sanitizeUser(user as never) });
  } catch (err) {
    next(err);
  }
});
