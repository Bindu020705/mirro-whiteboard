import { Router } from 'express';
import crypto from 'node:crypto';
import * as Y from 'yjs';
import {
  updateBoardSchema,
  createShareLinkSchema,
  inviteMemberSchema,
  createObjectSchema,
  updateObjectSchema,
  createCommentSchema,
  createAIJobSchema,
  createActionItemsSchema,
  updateActionItemSchema,
  createVersionSchema,
  getAllBoardObjects,
  bsonBinaryToUint8,
  toEvaluatorObject,
  hasPermission,
  type Role,
} from '@mirro/shared';
import {
  Board,
  BoardMember,
  BoardShareLink,
  BoardVersion,
  Comment,
  Notification,
  AIJob,
  ActionItem,
  User,
  WorkspaceMember,
} from '../models.js';
import { requireAuth, requireBoardPermission } from '../middleware/auth.js';
import { crdtClient } from '../services/crdtClient.js';
import { enqueueAIJob, enqueueNotificationJob } from '../services/queue.js';
import { config } from '../config.js';
import { HttpError, isValidObjectId } from '../utils/errors.js';

export const boardsRouter: Router = Router();

// Public share link validation (does not require login to inspect link validity)
boardsRouter.get('/share/:token', async (req, res, next) => {
  try {
    const link = await BoardShareLink.findOne({
      token: req.params.token,
      revokedAt: null,
    }).lean();
    if (!link) throw new HttpError(404, 'Share link not found or revoked', 'INVALID_SHARE_LINK');
    if (link.expiresAt && new Date(link.expiresAt).getTime() < Date.now()) {
      throw new HttpError(410, 'Share link has expired', 'EXPIRED_SHARE_LINK');
    }
    const board = await Board.findById(link.boardId).lean();
    if (!board) throw new HttpError(404, 'Board not found', 'BOARD_NOT_FOUND');
    res.json({
      board: {
        id: String(board._id),
        title: board.title,
        description: board.description,
      },
      role: link.role,
      expiresAt: link.expiresAt?.toISOString() ?? null,
    });
  } catch (err) {
    next(err);
  }
});

boardsRouter.use(requireAuth);

// Board metadata
boardsRouter.get('/:boardId', requireBoardPermission('board:view'), async (req, res, next) => {
  try {
    const board = await Board.findById(req.params.boardId).lean();
    if (!board) throw new HttpError(404, 'Board not found', 'BOARD_NOT_FOUND');
    res.json({
      board: {
        id: String(board._id),
        workspaceId: board.workspaceId,
        title: board.title,
        description: board.description,
        createdBy: board.createdBy,
        role: req.boardRole,
        templateId: board.templateId,
        objectCount: board.objectCount ?? 0,
        createdAt: board.createdAt.toISOString(),
        updatedAt: board.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

boardsRouter.patch('/:boardId', requireBoardPermission('board:edit'), async (req, res, next) => {
  try {
    const parsed = updateBoardSchema.parse(req.body);
    const board = await Board.findByIdAndUpdate(
      req.params.boardId,
      { $set: parsed },
      { new: true }
    ).lean();
    if (!board) throw new HttpError(404, 'Board not found', 'BOARD_NOT_FOUND');
    res.json({
      board: {
        id: String(board._id),
        workspaceId: board.workspaceId,
        title: board.title,
        description: board.description,
        createdBy: board.createdBy,
        role: req.boardRole,
        createdAt: board.createdAt.toISOString(),
        updatedAt: board.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

boardsRouter.delete('/:boardId', requireBoardPermission('board:delete'), async (req, res, next) => {
  try {
    const boardId = String(req.params.boardId);
    await Promise.all([
      BoardMember.deleteMany({ boardId }),
      BoardShareLink.deleteMany({ boardId }),
      Comment.deleteMany({ boardId }),
      BoardVersion.deleteMany({ boardId }),
      AIJob.deleteMany({ boardId }),
      Board.deleteOne({ _id: boardId }),
    ]);
    await crdtClient.deleteBoardData(boardId);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// EXACT EVALUATOR API CONTRACT — routed through CRDT Y.Doc
// ============================================================
boardsRouter.get(
  '/:boardId/objects',
  requireBoardPermission('board:view'),
  async (req, res, next) => {
    try {
      const objects = await crdtClient.getObjects(String(req.params.boardId));
      res.json({ objects: objects.map(toEvaluatorObject) });
    } catch (err) {
      next(err);
    }
  }
);

boardsRouter.post(
  '/:boardId/objects',
  requireBoardPermission('board:edit'),
  async (req, res, next) => {
    try {
      const parsed = createObjectSchema.parse(req.body);
      const id = parsed.id ?? `obj_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      const created = await crdtClient.createObject(String(req.params.boardId), {
        ...parsed,
        id,
        createdBy: req.auth!.userId,
        updatedBy: req.auth!.userId,
        origin: 'api',
      });
      res.status(201).json({ id: created.id });
    } catch (err) {
      next(err);
    }
  }
);

boardsRouter.patch(
  '/:boardId/objects/:id',
  requireBoardPermission('board:edit'),
  async (req, res, next) => {
    try {
      const parsed = updateObjectSchema.parse(req.body);
      const { object } = await crdtClient.updateObject(String(req.params.boardId), String(req.params.id), {
        ...parsed,
        parentId: parsed.parentId === null ? undefined : parsed.parentId,
        updatedBy: req.auth!.userId,
        origin: 'api',
      });
      res.json({ id: object.id, object: toEvaluatorObject(object) });
    } catch (err) {
      next(err);
    }
  }
);

boardsRouter.delete(
  '/:boardId/objects/:id',
  requireBoardPermission('board:edit'),
  async (req, res, next) => {
    try {
      await crdtClient.deleteObject(String(req.params.boardId), String(req.params.id));
      res.json({ deleted: true, id: req.params.id });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// Board members & share links
// ============================================================
boardsRouter.get(
  '/:boardId/members',
  requireBoardPermission('board:view'),
  async (req, res, next) => {
    try {
      const board = await Board.findById(req.params.boardId).lean();
      if (!board) throw new HttpError(404, 'Board not found', 'BOARD_NOT_FOUND');
      const [boardMembers, wsMembers] = await Promise.all([
        BoardMember.find({ boardId: req.params.boardId }).lean(),
        WorkspaceMember.find({ workspaceId: board.workspaceId }).lean(),
      ]);
      const combined = new Map<string, { role: Role; joinedAt: Date; id: string }>();
      for (const wm of wsMembers) {
        combined.set(wm.userId, { role: wm.role, joinedAt: wm.createdAt, id: String(wm._id) });
      }
      for (const bm of boardMembers) {
        combined.set(bm.userId, { role: bm.role, joinedAt: bm.createdAt, id: String(bm._id) });
      }
      const users = await User.find({ _id: { $in: Array.from(combined.keys()) } }).lean();
      const userMap = new Map(users.map((u) => [String(u._id), u]));

      res.json({
        members: Array.from(combined.entries()).map(([userId, meta]) => {
          const u = userMap.get(userId);
          return {
            id: meta.id,
            userId,
            name: u?.name ?? 'User',
            email: u?.email ?? '',
            avatar: u?.avatar ?? '',
            role: meta.role,
            addedAt: meta.joinedAt.toISOString(),
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  }
);

boardsRouter.post(
  '/:boardId/members',
  requireBoardPermission('board:manage_members'),
  async (req, res, next) => {
    try {
      const parsed = inviteMemberSchema.parse(req.body);
      const user = await User.findOne({ email: parsed.email.toLowerCase() }).lean();
      if (!user) throw new HttpError(404, 'User not found with that email', 'USER_NOT_FOUND');

      const bm = await BoardMember.findOneAndUpdate(
        { boardId: req.params.boardId, userId: String(user._id) },
        { $set: { role: parsed.role } },
        { upsert: true, new: true }
      );
      const board = await Board.findById(req.params.boardId).lean();
      await Notification.create({
        userId: String(user._id),
        type: 'share',
        title: 'Board shared with you',
        message: `${req.auth!.name} shared "${board?.title ?? 'a board'}" with you as ${parsed.role}.`,
        boardId: req.params.boardId,
        actorId: req.auth!.userId,
      });

      res.status(201).json({
        member: {
          id: String(bm._id),
          userId: String(user._id),
          name: user.name,
          email: user.email,
          avatar: user.avatar ?? '',
          role: bm.role,
          addedAt: bm.createdAt.toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

boardsRouter.delete(
  '/:boardId/members/:userId',
  requireBoardPermission('board:manage_members'),
  async (req, res, next) => {
    try {
      const boardId = String(req.params.boardId);
      const userId = String(req.params.userId);
      await BoardMember.deleteOne({ boardId, userId });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

// Any invited non-owner member can leave the board/room themselves
boardsRouter.post(
  '/:boardId/leave',
  requireBoardPermission('board:view'),
  async (req, res, next) => {
    try {
      const boardId = String(req.params.boardId);
      const userId = req.auth!.userId;
      const board = await Board.findById(boardId).lean();
      if (!board) throw new HttpError(404, 'Board not found', 'BOARD_NOT_FOUND');

      if (board.createdBy === userId && req.boardRole === 'owner') {
        throw new HttpError(
          400,
          'Board owners cannot leave their own board. Delete the board instead.',
          'OWNER_CANNOT_LEAVE'
        );
      }

      await BoardMember.deleteOne({ boardId, userId });
      void crdtClient.broadcastMeta(boardId, {
        type: 'member_left',
        userId,
        name: req.auth!.name,
      });
      res.json({ ok: true, left: true });
    } catch (err) {
      next(err);
    }
  }
);

// Board owner can end the active meeting/session for all live participants
boardsRouter.post(
  '/:boardId/end-meeting',
  requireBoardPermission('board:manage_members'),
  async (req, res, next) => {
    try {
      const boardId = String(req.params.boardId);
      const board = await Board.findById(boardId).lean();
      if (!board) throw new HttpError(404, 'Board not found', 'BOARD_NOT_FOUND');

      void crdtClient.broadcastMeta(boardId, {
        type: 'meeting_ended',
        endedBy: req.auth!.name,
        boardTitle: board.title,
      });
      res.json({ ok: true, ended: true });
    } catch (err) {
      next(err);
    }
  }
);

boardsRouter.get(
  '/:boardId/share-links',
  requireBoardPermission('board:share'),
  async (req, res, next) => {
    try {
      const links = await BoardShareLink.find({ boardId: req.params.boardId })
        .sort({ createdAt: -1 })
        .lean();
      res.json({
        shareLinks: links.map((l) => ({
          id: String(l._id),
          boardId: l.boardId,
          token: l.token,
          role: l.role,
          expiresAt: l.expiresAt?.toISOString() ?? null,
          revokedAt: l.revokedAt?.toISOString() ?? null,
          createdBy: l.createdBy,
          createdAt: l.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

boardsRouter.post(
  '/:boardId/share-links',
  requireBoardPermission('board:share'),
  async (req, res, next) => {
    try {
      const parsed = createShareLinkSchema.parse(req.body);
      const token = crypto.randomBytes(24).toString('base64url');
      const expiresAt = parsed.expiresInHours
        ? new Date(Date.now() + parsed.expiresInHours * 3600 * 1000)
        : null;

      const link = await BoardShareLink.create({
        boardId: req.params.boardId,
        token,
        role: parsed.role,
        expiresAt,
        createdBy: req.auth!.userId,
      });

      res.status(201).json({
        shareLink: {
          id: String(link._id),
          boardId: link.boardId,
          token: link.token,
          role: link.role,
          expiresAt: link.expiresAt?.toISOString() ?? null,
          revokedAt: null,
          createdBy: link.createdBy,
          createdAt: link.createdAt.toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

boardsRouter.delete(
  '/:boardId/share-links/:linkId',
  requireBoardPermission('board:share'),
  async (req, res, next) => {
    try {
      if (!isValidObjectId(String(req.params.linkId))) {
        throw new HttpError(400, 'Invalid share link ID', 'INVALID_ID');
      }
      const updated = await BoardShareLink.findOneAndUpdate(
        { _id: req.params.linkId, boardId: req.params.boardId },
        { $set: { revokedAt: new Date() } },
        { new: true }
      );
      if (!updated) throw new HttpError(404, 'Share link not found', 'NOT_FOUND');
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// Comments & @mentions
// ============================================================
boardsRouter.get(
  '/:boardId/comments',
  requireBoardPermission('board:view'),
  async (req, res, next) => {
    try {
      const filter: Record<string, unknown> = { boardId: req.params.boardId };
      if (typeof req.query.objectId === 'string' && req.query.objectId.length > 0) {
        filter.objectId = req.query.objectId;
      }
      const comments = await Comment.find(filter).sort({ createdAt: 1 }).lean();
      res.json({
        comments: comments.map((c) => ({
          id: String(c._id),
          boardId: c.boardId,
          objectId: c.objectId,
          parentId: c.parentId,
          authorId: c.authorId,
          authorName: c.authorName,
          authorAvatar: c.authorAvatar,
          body: c.body,
          mentions: c.mentions,
          resolved: c.resolved,
          createdAt: c.createdAt.toISOString(),
          updatedAt: c.updatedAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

boardsRouter.post(
  '/:boardId/comments',
  requireBoardPermission('comment:create'),
  async (req, res, next) => {
    try {
      const parsed = createCommentSchema.parse(req.body);
      const board = await Board.findById(req.params.boardId).lean();
      if (!board) throw new HttpError(404, 'Board not found', 'BOARD_NOT_FOUND');

      // Validate mentioned users are permitted members of this board/workspace
      const requestedMentions = parsed.mentions ?? [];
      let validMentionIds: string[] = [];
      if (requestedMentions.length > 0) {
        const [wsMembers, boardMembers] = await Promise.all([
          WorkspaceMember.find({ workspaceId: board.workspaceId }).select('userId').lean(),
          BoardMember.find({ boardId: req.params.boardId }).select('userId').lean(),
        ]);
        const allowedSet = new Set([
          ...wsMembers.map((m) => m.userId),
          ...boardMembers.map((m) => m.userId),
        ]);
        validMentionIds = Array.from(new Set(requestedMentions.filter((id) => allowedSet.has(id))));
      }

      const comment = await Comment.create({
        boardId: req.params.boardId,
        objectId: parsed.objectId ?? null,
        parentId: parsed.parentId ?? null,
        authorId: req.auth!.userId,
        authorName: req.auth!.name,
        authorAvatar: '',
        body: parsed.body,
        mentions: validMentionIds,
      });

      // Notify mentioned users
      const notifiedUsers = new Set<string>([req.auth!.userId]);
      for (const mentionedId of validMentionIds) {
        if (notifiedUsers.has(mentionedId)) continue;
        notifiedUsers.add(mentionedId);
        const notif = await Notification.create({
          userId: mentionedId,
          type: 'mention',
          title: 'You were mentioned',
          message: `${req.auth!.name} mentioned you on "${board.title}": ${parsed.body.slice(0, 120)}`,
          boardId: req.params.boardId,
          commentId: String(comment._id),
          actorId: req.auth!.userId,
        });
        void enqueueNotificationJob({ notificationId: String(notif._id), userId: mentionedId });
      }

      // Notify parent comment author on replies
      if (parsed.parentId && isValidObjectId(parsed.parentId)) {
        const parentComment = await Comment.findOne({
          _id: parsed.parentId,
          boardId: req.params.boardId,
        }).lean();
        if (parentComment && !notifiedUsers.has(parentComment.authorId)) {
          notifiedUsers.add(parentComment.authorId);
          const notif = await Notification.create({
            userId: parentComment.authorId,
            type: 'comment',
            title: 'New reply to your comment',
            message: `${req.auth!.name} replied on "${board.title}": ${parsed.body.slice(0, 120)}`,
            boardId: req.params.boardId,
            commentId: String(comment._id),
            actorId: req.auth!.userId,
          });
          void enqueueNotificationJob({
            notificationId: String(notif._id),
            userId: parentComment.authorId,
          });
        }
      }

      // Broadcast comment event to connected clients
      void crdtClient.broadcastMeta(String(req.params.boardId), {
        type: 'comment_created',
        commentId: String(comment._id),
        objectId: comment.objectId,
      });

      res.status(201).json({
        comment: {
          id: String(comment._id),
          boardId: comment.boardId,
          objectId: comment.objectId,
          parentId: comment.parentId,
          authorId: comment.authorId,
          authorName: comment.authorName,
          authorAvatar: comment.authorAvatar,
          body: comment.body,
          mentions: comment.mentions,
          resolved: comment.resolved,
          createdAt: comment.createdAt.toISOString(),
          updatedAt: comment.updatedAt.toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

boardsRouter.delete(
  '/:boardId/comments/:commentId',
  requireBoardPermission('board:view'),
  async (req, res, next) => {
    try {
      if (!isValidObjectId(String(req.params.commentId))) {
        throw new HttpError(400, 'Invalid comment ID', 'INVALID_ID');
      }
      const comment = await Comment.findOne({
        _id: req.params.commentId,
        boardId: req.params.boardId,
      });
      if (!comment) throw new HttpError(404, 'Comment not found', 'NOT_FOUND');

      const canDeleteAny = hasPermission(req.boardRole!, 'comment:delete_any');
      const isAuthor = comment.authorId === req.auth!.userId;
      if (!canDeleteAny && !(isAuthor && hasPermission(req.boardRole!, 'comment:delete_own'))) {
        throw new HttpError(403, 'Not permitted to delete this comment', 'FORBIDDEN');
      }

      const deletedId = String(comment._id);
      await Comment.deleteMany({
        $or: [{ _id: comment._id }, { parentId: deletedId }],
      });

      // Also clean up notifications referencing the deleted comment
      await Notification.deleteMany({ commentId: deletedId }).catch(() => {});

      // Broadcast deletion live to every participant on this board
      void crdtClient.broadcastMeta(String(req.params.boardId), {
        type: 'comment_deleted',
        commentId: deletedId,
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// Version history & restore
// ============================================================
boardsRouter.get(
  '/:boardId/versions',
  requireBoardPermission('board:view'),
  async (req, res, next) => {
    try {
      const versions = await BoardVersion.find({ boardId: req.params.boardId })
        .select('-state')
        .sort({ versionNumber: -1 })
        .limit(100)
        .lean();

      res.json({
        versions: versions.map((v) => ({
          id: String(v._id),
          boardId: v.boardId,
          versionNumber: v.versionNumber,
          label: v.label,
          objectCount: v.objectCount,
          isNamed: v.isNamed,
          createdBy: v.createdBy,
          createdByName: v.createdByName,
          createdAt: v.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

boardsRouter.post(
  '/:boardId/versions',
  requireBoardPermission('board:edit'),
  async (req, res, next) => {
    try {
      const parsed = createVersionSchema.parse(req.body ?? {});
      const version = await crdtClient.createVersion(String(req.params.boardId), {
        label: parsed.label,
        createdBy: req.auth!.userId,
        createdByName: req.auth!.name,
        isNamed: Boolean(parsed.label),
      });
      res.status(201).json({ version });
    } catch (err) {
      next(err);
    }
  }
);

boardsRouter.get(
  '/:boardId/versions/:versionId/preview',
  requireBoardPermission('board:view'),
  async (req, res, next) => {
    try {
      if (!isValidObjectId(String(req.params.versionId))) {
        throw new HttpError(400, 'Invalid version ID', 'INVALID_ID');
      }
      const version = (await BoardVersion.findOne({
        _id: req.params.versionId,
        boardId: req.params.boardId,
      }).lean()) as { state: unknown; versionNumber: number; label?: string; createdAt: Date } | null;
      if (!version) throw new HttpError(404, 'Version not found', 'NOT_FOUND');

      const doc = new Y.Doc();
      Y.applyUpdate(doc, bsonBinaryToUint8(version.state));
      const objects = getAllBoardObjects(doc);
      doc.destroy();

      res.json({
        version: {
          id: req.params.versionId,
          versionNumber: version.versionNumber,
          label: version.label,
          createdAt: version.createdAt.toISOString(),
        },
        objects,
      });
    } catch (err) {
      next(err);
    }
  }
);

boardsRouter.post(
  '/:boardId/versions/:versionId/restore',
  requireBoardPermission('board:restore_version'),
  async (req, res, next) => {
    try {
      const result = await crdtClient.restoreVersion(
        String(req.params.boardId),
        String(req.params.versionId),
        req.auth!.userId,
        req.auth!.name
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================
// AI Facilitator Jobs
// ============================================================
boardsRouter.get(
  '/:boardId/ai-jobs',
  requireBoardPermission('board:view'),
  async (req, res, next) => {
    try {
      const jobs = await AIJob.find({ boardId: req.params.boardId })
        .sort({ createdAt: -1 })
        .limit(30)
        .lean();
      res.json({
        jobs: jobs.map((j) => ({
          id: String(j._id),
          boardId: j.boardId,
          requestedBy: j.requestedBy,
          type: j.type,
          status: j.status,
          progress: j.progress,
          input: j.input,
          result: j.result,
          error: j.error,
          createdAt: j.createdAt.toISOString(),
          updatedAt: j.updatedAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

boardsRouter.post(
  '/:boardId/ai-jobs',
  requireBoardPermission('board:view'),
  async (req, res, next) => {
    try {
      const parsed = createAIJobSchema.parse(req.body);
      const requiredPerm = parsed.type === 'board_summary' ? 'ai:summary' : 'ai:run';
      if (!hasPermission(req.boardRole!, requiredPerm)) {
        throw new HttpError(
          403,
          `Role '${req.boardRole}' cannot run '${parsed.type}'`,
          'FORBIDDEN'
        );
      }

      if (!config.aiApiKey) {
        throw new HttpError(
          503,
          'AI provider is not configured. Set AI_API_KEY and AI_PROVIDER in the server environment.',
          'AI_NOT_CONFIGURED'
        );
      }

      const job = await AIJob.create({
        boardId: req.params.boardId,
        requestedBy: req.auth!.userId,
        type: parsed.type,
        status: 'queued',
        progress: 5,
        input: parsed,
      });

      const enqueued = await enqueueAIJob({
        jobId: String(job._id),
        boardId: String(req.params.boardId),
        requestedBy: req.auth!.userId,
        type: parsed.type,
        input: parsed as unknown as Record<string, unknown>,
      });

      if (!enqueued) {
        job.status = 'failed';
        job.error = 'Background job queue (Redis) is currently unavailable.';
        await job.save();
        throw new HttpError(
          503,
          'Background AI queue (Redis) is unavailable. Please ensure Redis and the worker service are running.',
          'QUEUE_UNAVAILABLE'
        );
      }

      // Silently wake free-tier AI worker server-side so jobs never stay stuck in "Queued"
      // (zero browser console errors, zero blocking of the 202 response)
      if (config.workerHealthUrl) {
        fetch(config.workerHealthUrl, { signal: AbortSignal.timeout(30_000) }).catch(() => {});
      }

      res.status(202).json({
        job_id: String(job._id),
        status: job.status,
        job: {
          id: String(job._id),
          boardId: job.boardId,
          requestedBy: job.requestedBy,
          type: job.type,
          status: job.status,
          progress: job.progress,
          input: job.input,
          result: job.result,
          error: job.error,
          createdAt: job.createdAt.toISOString(),
          updatedAt: job.updatedAt.toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// Helper to verify an assignee belongs to the board or its parent workspace
async function resolveValidAssignee(
  boardId: string,
  workspaceId: string,
  assigneeId: string | null | undefined
): Promise<{ id: string | null; name: string | null }> {
  if (!assigneeId) return { id: null, name: null };
  if (!isValidObjectId(assigneeId)) {
    throw new HttpError(400, 'Invalid assignee ID', 'INVALID_ASSIGNEE');
  }
  const [wsMember, bMember, targetUser] = await Promise.all([
    WorkspaceMember.findOne({ workspaceId, userId: assigneeId }).lean(),
    BoardMember.findOne({ boardId, userId: assigneeId }).lean(),
    User.findById(assigneeId).select('name').lean(),
  ]);
  if (!targetUser || (!wsMember && !bMember)) {
    throw new HttpError(
      403,
      'Assignee must be a member of this workspace or board',
      'INVALID_ASSIGNEE_SCOPE'
    );
  }
  return { id: String(targetUser._id), name: targetUser.name };
}

function serializeActionItem(doc: {
  _id: unknown;
  boardId: string;
  workspaceId: string;
  title: string;
  description: string;
  assigneeId: string | null;
  assigneeName: string | null;
  creatorId: string;
  priority: 'low' | 'medium' | 'high';
  dueDate: string | null;
  sourceObjectIds: string[];
  status: 'todo' | 'in_progress' | 'done';
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: String(doc._id),
    boardId: doc.boardId,
    workspaceId: doc.workspaceId,
    title: doc.title,
    description: doc.description,
    assigneeId: doc.assigneeId ?? null,
    assigneeName: doc.assigneeName ?? null,
    creatorId: doc.creatorId,
    priority: doc.priority,
    dueDate: doc.dueDate ?? null,
    sourceObjectIds: doc.sourceObjectIds ?? [],
    status: doc.status,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

// Action Items — list
boardsRouter.get(
  '/:boardId/action-items',
  requireBoardPermission('board:view'),
  async (req, res, next) => {
    try {
      const items = await ActionItem.find({ boardId: String(req.params.boardId) })
        .sort({ createdAt: -1 })
        .lean();
      res.json({ actionItems: items.map(serializeActionItem) });
    } catch (err) {
      next(err);
    }
  }
);

// Action Items — bulk confirm/create
boardsRouter.post(
  '/:boardId/action-items',
  requireBoardPermission('board:edit'),
  async (req, res, next) => {
    try {
      const boardId = String(req.params.boardId);
      const board = await Board.findById(boardId).lean();
      if (!board) throw new HttpError(404, 'Board not found', 'BOARD_NOT_FOUND');

      const parsed = createActionItemsSchema.parse(req.body);
      const created = [];

      for (const item of parsed.items) {
        const assignee = await resolveValidAssignee(boardId, board.workspaceId, item.assigneeId);
        const doc = await ActionItem.create({
          boardId,
          workspaceId: board.workspaceId,
          title: item.title,
          description: item.description ?? '',
          assigneeId: assignee.id,
          assigneeName: assignee.name,
          creatorId: req.auth!.userId,
          priority: item.priority ?? 'medium',
          dueDate: item.dueDate ?? null,
          sourceObjectIds: item.sourceObjectIds ?? [],
          status: 'todo',
        });
        created.push(serializeActionItem(doc));
      }

      void crdtClient.broadcastMeta(boardId, { type: 'action_item_updated' });
      res.status(201).json({ actionItems: created });
    } catch (err) {
      next(err);
    }
  }
);

// Action Items — update status, assignee, priority, dueDate, title, description
boardsRouter.patch(
  '/:boardId/action-items/:taskId',
  requireBoardPermission('board:edit'),
  async (req, res, next) => {
    try {
      const boardId = String(req.params.boardId);
      const taskId = String(req.params.taskId);
      if (!isValidObjectId(taskId)) {
        throw new HttpError(400, 'Invalid action item ID', 'INVALID_ID');
      }
      const board = await Board.findById(boardId).lean();
      if (!board) throw new HttpError(404, 'Board not found', 'BOARD_NOT_FOUND');

      const parsed = updateActionItemSchema.parse(req.body);
      const update: Record<string, unknown> = { ...parsed };

      if ('assigneeId' in parsed) {
        const assignee = await resolveValidAssignee(boardId, board.workspaceId, parsed.assigneeId);
        update.assigneeId = assignee.id;
        update.assigneeName = assignee.name;
      }

      const updated = await ActionItem.findOneAndUpdate(
        { _id: taskId, boardId },
        { $set: update },
        { new: true }
      ).lean();
      if (!updated) throw new HttpError(404, 'Action item not found', 'NOT_FOUND');

      void crdtClient.broadcastMeta(boardId, { type: 'action_item_updated', taskId });
      res.json({ actionItem: serializeActionItem(updated) });
    } catch (err) {
      next(err);
    }
  }
);

// Action Items — delete
boardsRouter.delete(
  '/:boardId/action-items/:taskId',
  requireBoardPermission('board:edit'),
  async (req, res, next) => {
    try {
      const boardId = String(req.params.boardId);
      const taskId = String(req.params.taskId);
      if (!isValidObjectId(taskId)) {
        throw new HttpError(400, 'Invalid action item ID', 'INVALID_ID');
      }
      const deleted = await ActionItem.findOneAndDelete({ _id: taskId, boardId }).lean();
      if (!deleted) throw new HttpError(404, 'Action item not found', 'NOT_FOUND');

      void crdtClient.broadcastMeta(boardId, { type: 'action_item_updated', taskId });
      res.json({ deleted: true });
    } catch (err) {
      next(err);
    }
  }
);
