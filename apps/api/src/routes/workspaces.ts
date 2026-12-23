import { Router } from 'express';
import crypto from 'node:crypto';
import {
  createWorkspaceSchema,
  updateWorkspaceSchema,
  inviteMemberSchema,
  updateMemberRoleSchema,
  createBoardSchema,
  hasPermission,
  getTemplateById,
  type Role,
} from '@mirro/shared';
import {
  Workspace,
  WorkspaceMember,
  Board,
  BoardMember,
  BoardShareLink,
  BoardVersion,
  Comment,
  AIJob,
  User,
  Notification,
} from '../models.js';
import { requireAuth, resolveWorkspaceRole } from '../middleware/auth.js';
import { crdtClient } from '../services/crdtClient.js';
import { HttpError, isValidObjectId } from '../utils/errors.js';

export const workspacesRouter: Router = Router();

workspacesRouter.use(requireAuth);

workspacesRouter.get('/', async (req, res, next) => {
  try {
    const memberships = (await WorkspaceMember.find({ userId: req.auth!.userId }).lean()) as Array<{
      workspaceId: string;
      role: Role;
    }>;
    const roleMap = new Map(memberships.map((m) => [m.workspaceId, m.role]));
    const workspaceIds = memberships.map((m) => m.workspaceId);

    const workspaces = await Workspace.find({ _id: { $in: workspaceIds } })
      .sort({ updatedAt: -1 })
      .lean();

    const results = await Promise.all(
      workspaces.map(async (ws) => {
        const wsId = String(ws._id);
        const memberCount = await WorkspaceMember.countDocuments({ workspaceId: wsId });
        return {
          id: wsId,
          name: ws.name,
          description: ws.description,
          ownerId: ws.ownerId,
          role: roleMap.get(wsId) ?? 'viewer',
          memberCount,
          createdAt: ws.createdAt.toISOString(),
          updatedAt: ws.updatedAt.toISOString(),
        };
      })
    );

    res.json({ workspaces: results });
  } catch (err) {
    next(err);
  }
});

workspacesRouter.post('/', async (req, res, next) => {
  try {
    if (req.auth!.evalBoardId) {
      throw new HttpError(403, 'Eval tokens cannot create workspaces', 'FORBIDDEN');
    }
    const parsed = createWorkspaceSchema.parse(req.body);
    const workspace = await Workspace.create({
      name: parsed.name,
      description: parsed.description ?? '',
      ownerId: req.auth!.userId,
    });
    await WorkspaceMember.create({
      workspaceId: String(workspace._id),
      userId: req.auth!.userId,
      role: 'owner',
    });

    res.status(201).json({
      workspace: {
        id: String(workspace._id),
        name: workspace.name,
        description: workspace.description,
        ownerId: workspace.ownerId,
        role: 'owner',
        memberCount: 1,
        createdAt: workspace.createdAt.toISOString(),
        updatedAt: workspace.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

workspacesRouter.get('/:id', async (req, res, next) => {
  try {
    const id = req.params.id;
    const role = await resolveWorkspaceRole(id, req.auth!);
    if (!role) throw new HttpError(403, 'Access denied to workspace', 'FORBIDDEN');
    const ws = await Workspace.findById(id).lean();
    if (!ws) throw new HttpError(404, 'Workspace not found', 'NOT_FOUND');
    const memberCount = await WorkspaceMember.countDocuments({ workspaceId: id });
    res.json({
      workspace: {
        id: String(ws._id),
        name: ws.name,
        description: ws.description,
        ownerId: ws.ownerId,
        role,
        memberCount,
        createdAt: ws.createdAt.toISOString(),
        updatedAt: ws.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

workspacesRouter.patch('/:id', async (req, res, next) => {
  try {
    const id = req.params.id;
    const role = await resolveWorkspaceRole(id, req.auth!);
    if (!role || !hasPermission(role, 'workspace:edit')) {
      throw new HttpError(403, 'Only workspace owners can update workspace settings', 'FORBIDDEN');
    }
    const parsed = updateWorkspaceSchema.parse(req.body);
    const ws = await Workspace.findByIdAndUpdate(id, { $set: parsed }, { new: true }).lean();
    if (!ws) throw new HttpError(404, 'Workspace not found', 'NOT_FOUND');
    res.json({
      workspace: {
        id: String(ws._id),
        name: ws.name,
        description: ws.description,
        ownerId: ws.ownerId,
        role,
        createdAt: ws.createdAt.toISOString(),
        updatedAt: ws.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

workspacesRouter.delete('/:id', async (req, res, next) => {
  try {
    const id = req.params.id;
    const role = await resolveWorkspaceRole(id, req.auth!);
    if (!role || !hasPermission(role, 'workspace:delete')) {
      throw new HttpError(403, 'Only workspace owners can delete a workspace', 'FORBIDDEN');
    }
    const boards = await Board.find({ workspaceId: id }).select('_id').lean();
    const boardIds = boards.map((b) => String(b._id));
    await Promise.all([
      BoardMember.deleteMany({ boardId: { $in: boardIds } }),
      BoardShareLink.deleteMany({ boardId: { $in: boardIds } }),
      Comment.deleteMany({ boardId: { $in: boardIds } }),
      BoardVersion.deleteMany({ boardId: { $in: boardIds } }),
      AIJob.deleteMany({ boardId: { $in: boardIds } }),
      Board.deleteMany({ workspaceId: id }),
      WorkspaceMember.deleteMany({ workspaceId: id }),
      Workspace.deleteOne({ _id: id }),
      ...boardIds.map((boardId) => crdtClient.deleteBoardData(boardId)),
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Members
workspacesRouter.get('/:id/members', async (req, res, next) => {
  try {
    const id = req.params.id;
    const role = await resolveWorkspaceRole(id, req.auth!);
    if (!role) throw new HttpError(403, 'Access denied', 'FORBIDDEN');

    const members = await WorkspaceMember.find({ workspaceId: id }).lean();
    const userIds = members.map((m) => m.userId);
    const users = await User.find({ _id: { $in: userIds } }).lean();
    const userMap = new Map(users.map((u) => [String(u._id), u]));

    res.json({
      members: members.map((m) => {
        const u = userMap.get(m.userId);
        return {
          id: String(m._id),
          userId: m.userId,
          name: u?.name ?? 'Unknown',
          email: u?.email ?? '',
          avatar: u?.avatar ?? '',
          role: m.role,
          joinedAt: m.createdAt.toISOString(),
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

workspacesRouter.post('/:id/members', async (req, res, next) => {
  try {
    const id = req.params.id;
    const role = await resolveWorkspaceRole(id, req.auth!);
    if (!role || !hasPermission(role, 'workspace:manage_members')) {
      throw new HttpError(403, 'Only owners can invite members', 'FORBIDDEN');
    }
    const parsed = inviteMemberSchema.parse(req.body);
    const invitee = await User.findOne({ email: parsed.email.toLowerCase() }).lean();
    if (!invitee) {
      throw new HttpError(404, 'No user found with that email address', 'USER_NOT_FOUND');
    }
    const ws = await Workspace.findById(id).lean();
    if (!ws) throw new HttpError(404, 'Workspace not found', 'NOT_FOUND');

    const membership = await WorkspaceMember.findOneAndUpdate(
      { workspaceId: id, userId: String(invitee._id) },
      { $set: { role: parsed.role } },
      { upsert: true, new: true }
    );

    await Notification.create({
      userId: String(invitee._id),
      type: 'share',
      title: 'Added to workspace',
      message: `${req.auth!.name} added you to "${ws.name}" as ${parsed.role}.`,
      actorId: req.auth!.userId,
    });

    res.status(201).json({
      member: {
        id: String(membership._id),
        userId: String(invitee._id),
        name: invitee.name,
        email: invitee.email,
        avatar: invitee.avatar ?? '',
        role: membership.role,
        joinedAt: membership.createdAt.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

workspacesRouter.patch('/:id/members/:userId', async (req, res, next) => {
  try {
    const { id, userId } = req.params;
    const role = await resolveWorkspaceRole(id, req.auth!);
    if (!role || !hasPermission(role, 'workspace:manage_members')) {
      throw new HttpError(403, 'Only owners can manage roles', 'FORBIDDEN');
    }
    const parsed = updateMemberRoleSchema.parse(req.body);
    const updated = await WorkspaceMember.findOneAndUpdate(
      { workspaceId: id, userId },
      { $set: { role: parsed.role } },
      { new: true }
    );
    if (!updated) throw new HttpError(404, 'Member not found', 'NOT_FOUND');
    res.json({ member: { userId, role: updated.role } });
  } catch (err) {
    next(err);
  }
});

workspacesRouter.delete('/:id/members/:userId', async (req, res, next) => {
  try {
    const { id, userId } = req.params;
    const role = await resolveWorkspaceRole(id, req.auth!);
    if (!role || (!hasPermission(role, 'workspace:manage_members') && req.auth!.userId !== userId)) {
      throw new HttpError(403, 'Not permitted to remove this member', 'FORBIDDEN');
    }
    await WorkspaceMember.deleteOne({ workspaceId: id, userId });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Boards inside workspace
workspacesRouter.get('/:id/boards', async (req, res, next) => {
  try {
    const id = req.params.id;
    const role = await resolveWorkspaceRole(id, req.auth!);
    if (!role) throw new HttpError(403, 'Access denied to workspace', 'FORBIDDEN');

    const boards = await Board.find({ workspaceId: id, isEvalBoard: { $ne: true } })
      .sort({ updatedAt: -1 })
      .lean();

    res.json({
      boards: boards.map((b) => ({
        id: String(b._id),
        workspaceId: b.workspaceId,
        title: b.title,
        description: b.description,
        createdBy: b.createdBy,
        role,
        templateId: b.templateId,
        objectCount: b.objectCount ?? 0,
        createdAt: b.createdAt.toISOString(),
        updatedAt: b.updatedAt.toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});

workspacesRouter.post('/:id/boards', async (req, res, next) => {
  try {
    const id = req.params.id;
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid workspace ID', 'INVALID_ID');
    const role = await resolveWorkspaceRole(id, req.auth!);
    if (!role || !hasPermission(role, 'board:edit')) {
      throw new HttpError(403, 'Not permitted to create boards in this workspace', 'FORBIDDEN');
    }
    const parsed = createBoardSchema.parse(req.body);
    const board = await Board.create({
      workspaceId: id,
      title: parsed.title,
      description: parsed.description ?? '',
      createdBy: req.auth!.userId,
      templateId: parsed.templateId ?? 'blank',
      objectCount: 0,
    });
    await BoardMember.create({
      boardId: String(board._id),
      userId: req.auth!.userId,
      role: 'owner',
    });

    // Seed template objects through the authoritative CRDT service if available
    const template = parsed.templateId ? getTemplateById(parsed.templateId) : undefined;
    if (template && template.objects.length > 0) {
      const creates = template.objects.map((o) => ({
        ...o,
        id: `obj_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
        createdBy: req.auth!.userId,
        updatedBy: req.auth!.userId,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }));
      try {
        await crdtClient.batchMutate(String(board._id), { creates, origin: 'template' });
        await Board.updateOne({ _id: board._id }, { $set: { objectCount: creates.length } });
      } catch (err) {
        console.warn('[api] Template CRDT seeding failed (realtime offline):', (err as Error).message);
      }
    }

    res.status(201).json({
      board: {
        id: String(board._id),
        workspaceId: board.workspaceId,
        title: board.title,
        description: board.description,
        createdBy: board.createdBy,
        role: 'owner',
        templateId: board.templateId,
        objectCount: template?.objects.length ?? 0,
        createdAt: board.createdAt.toISOString(),
        updatedAt: board.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});
