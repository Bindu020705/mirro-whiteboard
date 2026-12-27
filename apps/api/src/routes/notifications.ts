import { Router } from 'express';
import { AIJob, Notification } from '../models.js';
import { requireAuth, resolveBoardRole } from '../middleware/auth.js';
import { HttpError, isValidObjectId } from '../utils/errors.js';

export const notificationsRouter: Router = Router();

notificationsRouter.use(requireAuth);

notificationsRouter.get('/', async (req, res, next) => {
  try {
    const notifications = await Notification.find({ userId: req.auth!.userId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({
      notifications: notifications.map((n) => ({
        id: String(n._id),
        userId: n.userId,
        type: n.type,
        title: n.title,
        message: n.message,
        boardId: n.boardId,
        commentId: n.commentId,
        actorId: n.actorId,
        read: n.read,
        createdAt: n.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.patch('/:id/read', async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      throw new HttpError(400, 'Invalid notification ID', 'INVALID_ID');
    }
    const updated = await Notification.findOneAndUpdate(
      { _id: req.params.id, userId: req.auth!.userId },
      { $set: { read: true } },
      { new: true }
    );
    if (!updated) throw new HttpError(404, 'Notification not found', 'NOT_FOUND');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post('/read-all', async (req, res, next) => {
  try {
    await Notification.updateMany({ userId: req.auth!.userId, read: false }, { $set: { read: true } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.delete('/:id', async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      throw new HttpError(400, 'Invalid notification ID', 'INVALID_ID');
    }
    const deleted = await Notification.findOneAndDelete({
      _id: req.params.id,
      userId: req.auth!.userId,
    });
    if (!deleted) throw new HttpError(404, 'Notification not found', 'NOT_FOUND');
    res.json({ ok: true, deleted: true });
  } catch (err) {
    next(err);
  }
});

export const aiJobsRouter: Router = Router();
aiJobsRouter.use(requireAuth);

aiJobsRouter.get('/:jobId', async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.jobId)) {
      throw new HttpError(400, 'Invalid job ID', 'INVALID_ID');
    }
    const job = await AIJob.findById(req.params.jobId).lean();
    if (!job) throw new HttpError(404, 'AI job not found', 'NOT_FOUND');

    const { role } = await resolveBoardRole(job.boardId, req.auth!);
    if (!role) throw new HttpError(403, 'Access denied to this job', 'FORBIDDEN');

    res.json({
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
});
