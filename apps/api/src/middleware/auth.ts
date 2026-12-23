import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { highestRole, hasPermission, type PermissionAction, type Role } from '@mirro/shared';
import { config } from '../config.js';
import { Board, BoardMember, User, WorkspaceMember } from '../models.js';
import { HttpError, isValidObjectId } from '../utils/errors.js';

export interface AuthContext {
  userId: string;
  name: string;
  email: string;
  evalBoardId?: string;
  evalRole?: Role;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
      boardRole?: Role;
      boardWorkspaceId?: string;
    }
  }
}

export function extractBearerOrCookieToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    if (token) return token;
  }
  const cookieToken = req.cookies?.mirro_token;
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }
  return null;
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = extractBearerOrCookieToken(req);
    if (!token) {
      throw new HttpError(401, 'Authentication required', 'UNAUTHORIZED');
    }

    let payload: {
      sub: string;
      name?: string;
      email?: string;
      tv?: number;
      evalBoardId?: string;
      evalRole?: Role;
    };
    try {
      payload = jwt.verify(token, config.jwtSecret) as typeof payload;
    } catch {
      throw new HttpError(401, 'Invalid or expired token', 'INVALID_TOKEN');
    }

    if (!payload.sub) {
      throw new HttpError(401, 'Invalid token payload', 'INVALID_TOKEN');
    }

    // Evaluator-scoped tokens
    if (payload.evalBoardId && payload.evalRole) {
      req.auth = {
        userId: payload.sub,
        name: payload.name ?? `Eval ${payload.evalRole}`,
        email: payload.email ?? `${payload.evalRole}@eval.local`,
        evalBoardId: payload.evalBoardId,
        evalRole: payload.evalRole,
      };
      return next();
    }

    if (!isValidObjectId(payload.sub)) {
      throw new HttpError(401, 'Invalid user identity', 'INVALID_TOKEN');
    }

    const user = (await User.findById(payload.sub).lean()) as {
      _id: unknown;
      name: string;
      email: string;
      tokenVersion?: number;
    } | null;
    if (!user) {
      throw new HttpError(401, 'User account not found', 'UNAUTHORIZED');
    }
    if (typeof payload.tv === 'number' && (user.tokenVersion ?? 0) !== payload.tv) {
      throw new HttpError(401, 'Session has been revoked', 'SESSION_REVOKED');
    }

    req.auth = {
      userId: String(user._id),
      name: user.name,
      email: user.email,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export async function resolveBoardRole(boardId: string, auth: AuthContext): Promise<{
  role: Role | null;
  workspaceId: string | null;
  exists: boolean;
}> {
  if (!isValidObjectId(boardId)) {
    return { role: null, workspaceId: null, exists: false };
  }
  const board = (await Board.findById(boardId).lean()) as {
    _id: unknown;
    workspaceId: string;
  } | null;
  if (!board) {
    return { role: null, workspaceId: null, exists: false };
  }

  if (auth.evalBoardId && auth.evalRole) {
    if (auth.evalBoardId !== boardId) {
      return { role: null, workspaceId: board.workspaceId, exists: true };
    }
    return { role: auth.evalRole, workspaceId: board.workspaceId, exists: true };
  }

  const [bm, wm] = await Promise.all([
    BoardMember.findOne({ boardId, userId: auth.userId }).lean() as Promise<{ role: Role } | null>,
    WorkspaceMember.findOne({
      workspaceId: board.workspaceId,
      userId: auth.userId,
    }).lean() as Promise<{ role: Role } | null>,
  ]);

  return {
    role: highestRole(bm?.role, wm?.role),
    workspaceId: board.workspaceId,
    exists: true,
  };
}

export function requireBoardPermission(action: PermissionAction, paramName = 'boardId') {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.auth) {
        throw new HttpError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      const boardId = (req.params[paramName] ?? req.params.board_id ?? req.params.id) as string;
      const { role, workspaceId, exists } = await resolveBoardRole(boardId, req.auth);
      if (!exists) {
        throw new HttpError(404, 'Board not found', 'BOARD_NOT_FOUND');
      }
      if (!role) {
        throw new HttpError(403, 'You do not have access to this board', 'FORBIDDEN');
      }
      if (!hasPermission(role, action)) {
        throw new HttpError(
          403,
          `Role '${role}' is not permitted to perform '${action}'`,
          'FORBIDDEN'
        );
      }
      req.boardRole = role;
      req.boardWorkspaceId = workspaceId ?? undefined;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export async function resolveWorkspaceRole(workspaceId: string, auth: AuthContext): Promise<Role | null> {
  if (!isValidObjectId(workspaceId)) return null;
  if (auth.evalBoardId) return null;
  const wm = (await WorkspaceMember.findOne({ workspaceId, userId: auth.userId }).lean()) as {
    role: Role;
  } | null;
  return wm?.role ?? null;
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    res.status(err.status).json({
      error: err.message,
      code: err.code,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }
  if (err && typeof err === 'object' && 'name' in err && (err as { name: string }).name === 'ZodError') {
    const zodErr = err as { issues?: unknown };
    res.status(400).json({
      error: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: zodErr.issues,
    });
    return;
  }
  if (err && typeof err === 'object' && 'name' in err && (err as { name: string }).name === 'CastError') {
    res.status(400).json({
      error: 'Invalid identifier format',
      code: 'INVALID_ID',
    });
    return;
  }
  if (err && typeof err === 'object' && 'code' in err && (err as { code: number }).code === 11000) {
    res.status(409).json({
      error: 'Resource already exists',
      code: 'CONFLICT',
    });
    return;
  }
  console.error('[api] Unhandled error:', err);
  res.status(500).json({
    error: 'Internal server error',
    code: 'INTERNAL_ERROR',
  });
}
