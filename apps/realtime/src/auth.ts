import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { highestRole, type Role } from '@mirro/shared';
import { config } from './config.js';
import { Board, BoardMember, BoardShareLink, User, WorkspaceMember } from './models.js';

export interface VerifiedWsIdentity {
  userId: string;
  name: string;
  role: Role;
  boardId: string;
  color: string;
}

const CURSOR_COLORS = [
  '#5557D9',
  '#E11D48',
  '#059669',
  '#D97706',
  '#7C3AED',
  '#0284C7',
  '#DB2777',
  '#0D9488',
  '#EA580C',
  '#4F46E5',
];

function colorForUser(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) | 0;
  }
  return CURSOR_COLORS[Math.abs(hash) % CURSOR_COLORS.length];
}

export async function authorizeBoardConnection(
  boardId: string,
  token: string | null,
  shareToken: string | null
): Promise<VerifiedWsIdentity | null> {
  if (!mongoose.Types.ObjectId.isValid(boardId)) return null;
  const board = await Board.findById(boardId).lean() as {
    _id: unknown;
    workspaceId: string;
  } | null;
  if (!board) return null;

  if (token) {
    try {
      const payload = jwt.verify(token, config.jwtSecret) as {
        sub: string;
        name?: string;
        tv?: number;
        evalBoardId?: string;
        evalRole?: Role;
      };
      const userId = payload.sub;
      if (!userId) return null;

      // Support evaluator scoped tokens issued by POST /api/eval/session
      if (payload.evalBoardId && payload.evalRole) {
        if (payload.evalBoardId !== boardId) return null;
        return {
          userId,
          name: payload.name ?? `Eval ${payload.evalRole}`,
          role: payload.evalRole,
          boardId,
          color: colorForUser(userId),
        };
      }

      if (!mongoose.Types.ObjectId.isValid(userId)) return null;
      const user = await User.findById(userId).lean() as {
        _id: unknown;
        name: string;
        tokenVersion?: number;
      } | null;
      if (!user) return null;
      if (typeof payload.tv === 'number' && (user.tokenVersion ?? 0) !== payload.tv) {
        return null;
      }

      const [boardMember, workspaceMember] = await Promise.all([
        BoardMember.findOne({ boardId, userId }).lean() as Promise<{ role: Role } | null>,
        WorkspaceMember.findOne({ workspaceId: board.workspaceId, userId }).lean() as Promise<{
          role: Role;
        } | null>,
      ]);

      const role = highestRole(boardMember?.role, workspaceMember?.role);
      if (!role) return null;

      return {
        userId,
        name: user.name,
        role,
        boardId,
        color: colorForUser(userId),
      };
    } catch {
      return null;
    }
  }

  if (shareToken) {
    const link = await BoardShareLink.findOne({
      boardId,
      token: shareToken,
      revokedAt: null,
    }).lean() as { role: Role; expiresAt?: Date | null } | null;
    if (!link) return null;
    if (link.expiresAt && new Date(link.expiresAt).getTime() < Date.now()) {
      return null;
    }
    const guestId = `guest:${shareToken.slice(0, 8)}:${Math.random().toString(36).slice(2, 6)}`;
    return {
      userId: guestId,
      name: `Guest (${link.role})`,
      role: link.role,
      boardId,
      color: colorForUser(guestId),
    };
  }

  return null;
}
