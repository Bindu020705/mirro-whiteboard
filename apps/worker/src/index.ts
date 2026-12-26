import http from 'node:http';
import mongoose, { Schema } from 'mongoose';
import { Worker } from 'bullmq';
import { config } from './config.js';
import { processAIJobPayload } from './processors.js';

const AIJobSchema = new Schema(
  {
    boardId: { type: String, required: true },
    requestedBy: { type: String, required: true },
    type: { type: String, required: true },
    status: { type: String, default: 'queued' },
    progress: { type: Number, default: 0 },
    input: { type: Schema.Types.Mixed, default: {} },
    result: { type: Schema.Types.Mixed, default: null },
    error: { type: String, default: null },
  },
  { timestamps: true, collection: 'ai_jobs' }
);
const AIJob = mongoose.models.AIJob || mongoose.model('AIJob', AIJobSchema);

const CommentSchema = new Schema(
  {
    boardId: { type: String, required: true, index: true },
    objectId: { type: String, default: null },
    parentId: { type: String, default: null },
    authorId: { type: String, required: true },
    authorName: { type: String, required: true },
    body: { type: String, required: true },
    mentions: { type: [String], default: [] },
  },
  { timestamps: true, collection: 'comments' }
);
const Comment = mongoose.models.Comment || mongoose.model('Comment', CommentSchema);

async function notifyRealtime(boardId: string, payload: Record<string, unknown>) {
  await fetch(
    `${config.realtimeInternalUrl.replace(/\/$/, '')}/internal/boards/${encodeURIComponent(boardId)}/broadcast`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-internal-secret': config.internalSecret,
      },
      body: JSON.stringify(payload),
    }
  ).catch(() => {});
}

async function start() {
  await mongoose.connect(config.mongodbUri);
  console.log('[worker] Connected to MongoDB');

  let workerReady = false;

  const aiWorker = new Worker(
    'mirro-ai-jobs',
    async (job) => {
      const data = job.data as {
        jobId: string;
        boardId: string;
        requestedBy: string;
        type:
          | 'cluster_stickies'
          | 'text_to_diagram'
          | 'board_summary'
          | 'critique_design'
          | 'extract_action_items';
        input: Record<string, unknown>;
      };

      await AIJob.updateOne({ _id: data.jobId }, { $set: { status: 'processing', progress: 10 } });
      await notifyRealtime(data.boardId, {
        type: 'ai_job_update',
        jobId: data.jobId,
        status: 'processing',
        progress: 10,
      });

      try {
        const boardComments =
          data.type === 'extract_action_items'
            ? (
                await Comment.find({ boardId: data.boardId })
                  .sort({ createdAt: -1 })
                  .limit(80)
                  .lean()
              ).map((c) => ({
                id: String(c._id),
                objectId: c.objectId ?? null,
                authorName: c.authorName,
                body: c.body,
              }))
            : [];

        const result = await processAIJobPayload(
          data,
          async (pct) => {
            await AIJob.updateOne({ _id: data.jobId }, { $set: { progress: pct } });
            await job.updateProgress(pct);
            await notifyRealtime(data.boardId, {
              type: 'ai_job_update',
              jobId: data.jobId,
              status: 'processing',
              progress: pct,
            });
          },
          async (entry) => {
            const created = await Comment.create({
              boardId: data.boardId,
              objectId: entry.objectId ?? null,
              parentId: null,
              authorId: 'mirro-ai',
              authorName: 'Mirro AI',
              body: entry.body,
              mentions: [],
            });
            await notifyRealtime(data.boardId, {
              type: 'comment_created',
              commentId: String(created._id),
              objectId: entry.objectId ?? null,
            });
          },
          boardComments
        );

        await AIJob.updateOne(
          { _id: data.jobId },
          { $set: { status: 'completed', progress: 100, result, error: null } }
        );
        await notifyRealtime(data.boardId, {
          type: 'ai_job_update',
          jobId: data.jobId,
          status: 'completed',
          progress: 100,
          result,
        });
        return result;
      } catch (err) {
        const message = (err as Error).message;
        await AIJob.updateOne(
          { _id: data.jobId },
          { $set: { status: 'failed', error: message } }
        );
        await notifyRealtime(data.boardId, {
          type: 'ai_job_update',
          jobId: data.jobId,
          status: 'failed',
          error: message,
        });
        throw err;
      }
    },
    {
      connection: { url: config.redisUrl },
      concurrency: 3,
    }
  );

  aiWorker.on('ready', () => {
    workerReady = true;
    console.log('[worker] BullMQ AI worker ready');
  });
  aiWorker.on('error', (err) => {
    workerReady = false;
    console.warn('[worker] Redis/BullMQ error:', err.message);
  });

  const notifWorker = new Worker(
    'mirro-notifications',
    async (job) => {
      // Placeholder for email/push delivery when SMTP/provider is explicitly configured.
      console.log('[worker] Processed notification job:', job.id);
    },
    {
      connection: { url: config.redisUrl },
      concurrency: 5,
    }
  );
  notifWorker.on('error', () => {});

  const healthServer = http.createServer((req, res) => {
    if (req.url === '/health') {
      const mongoOk = mongoose.connection.readyState === 1;
      res.writeHead(mongoOk && workerReady ? 200 : 503, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: mongoOk && workerReady ? 'ok' : 'degraded',
          service: 'worker',
          mongo: mongoOk ? 'connected' : 'disconnected',
          redisQueue: workerReady ? 'connected' : 'disconnected',
          aiConfigured: Boolean(config.aiApiKey),
        })
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });

  healthServer.listen(config.healthPort, () => {
    console.log(`[worker] Health server listening on port ${config.healthPort}`);
  });

  const shutdown = async () => {
    console.log('[worker] Shutting down gracefully...');
    healthServer.close();
    await Promise.all([aiWorker.close(), notifWorker.close()]);
    await mongoose.disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('[worker] Fatal startup error:', err);
  process.exit(1);
});
