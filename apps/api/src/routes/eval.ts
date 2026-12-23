import { Router } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import type { Role } from '@mirro/shared';
import { config } from '../config.js';
import { Board, BoardMember, User, Workspace, WorkspaceMember } from '../models.js';
import { HttpError } from '../utils/errors.js';

export const evalRouter: Router = Router();

/**
 * Exact Evaluator Session Contract:
 * POST /api/eval/session
 * Returns:
 * {
 *   "board_id": "...",
 *   "owner_token": "...",
 *   "editor_token": "...",
 *   "commenter_token": "...",
 *   "viewer_token": "..."
 * }
 * Gated strictly behind ENABLE_EVAL_ENDPOINTS=true.
 */
evalRouter.post('/session', async (_req, res, next) => {
  try {
    if (!config.enableEvalEndpoints) {
      throw new HttpError(
        403,
        'Evaluator endpoints are disabled. Set ENABLE_EVAL_ENDPOINTS=true to enable.',
        'EVAL_DISABLED'
      );
    }

    const nonce = crypto.randomBytes(6).toString('hex');
    const roles: Role[] = ['owner', 'editor', 'commenter', 'viewer'];
    const dummyHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);

    const createdUsers = await Promise.all(
      roles.map((role) =>
        User.create({
          name: `Eval ${role.charAt(0).toUpperCase() + role.slice(1)}`,
          email: `eval-${role}-${nonce}@eval.mirro.local`,
          passwordHash: dummyHash,
          tokenVersion: 0,
        })
      )
    );

    const userByRole = Object.fromEntries(roles.map((r, i) => [r, createdUsers[i]])) as Record<
      Role,
      (typeof createdUsers)[number]
    >;

    const workspace = await Workspace.create({
      name: `Eval Workspace ${nonce}`,
      description: 'Automated evaluation session',
      ownerId: String(userByRole.owner._id),
    });

    const board = await Board.create({
      workspaceId: String(workspace._id),
      title: `Eval Board ${nonce}`,
      description: 'Board created via /api/eval/session',
      createdBy: String(userByRole.owner._id),
      isEvalBoard: true,
    });

    const boardId = String(board._id);

    await Promise.all([
      WorkspaceMember.create({
        workspaceId: String(workspace._id),
        userId: String(userByRole.owner._id),
        role: 'owner',
      }),
      ...roles.map((role) =>
        BoardMember.create({
          boardId,
          userId: String(userByRole[role]._id),
          role,
        })
      ),
    ]);

    const makeToken = (role: Role) =>
      jwt.sign(
        {
          sub: String(userByRole[role]._id),
          name: userByRole[role].name,
          email: userByRole[role].email,
          evalBoardId: boardId,
          evalRole: role,
        },
        config.jwtSecret,
        { expiresIn: '2h' }
      );

    res.status(201).json({
      board_id: boardId,
      owner_token: makeToken('owner'),
      editor_token: makeToken('editor'),
      commenter_token: makeToken('commenter'),
      viewer_token: makeToken('viewer'),
    });
  } catch (err) {
    next(err);
  }
});
