import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { config } from '../config.js';

let redisClient: Redis | null = null;
let aiQueue: Queue | null = null;
let notificationQueue: Queue | null = null;

function getRedisConnection(): Redis {
  if (!redisClient) {
    redisClient = new Redis(config.redisUrl, {
      maxRetriesPerRequest: null,
      lazyConnect: true,
      enableOfflineQueue: false,
      retryStrategy: () => null,
    });
    redisClient.on('error', () => {
      // Handled by caller health/enqueue checks
    });
  }
  return redisClient;
}

export async function checkRedisHealth(): Promise<boolean> {
  try {
    const conn = getRedisConnection();
    if (conn.status === 'wait' || conn.status === 'close' || conn.status === 'end') {
      await conn.connect();
    }
    const pong = await conn.ping();
    return pong === 'PONG';
  } catch {
    return false;
  }
}

export async function enqueueAIJob(jobData: {
  jobId: string;
  boardId: string;
  requestedBy: string;
  type: string;
  input: Record<string, unknown>;
}): Promise<boolean> {
  try {
    const healthy = await checkRedisHealth();
    if (!healthy) return false;
    if (!aiQueue) {
      aiQueue = new Queue('mirro-ai-jobs', {
        connection: { url: config.redisUrl },
        defaultJobOptions: {
          attempts: 2,
          backoff: { type: 'exponential', delay: 1500 },
          removeOnComplete: 200,
          removeOnFail: 200,
        },
      });
    }
    await aiQueue.add(jobData.type, jobData, { jobId: jobData.jobId });
    return true;
  } catch {
    return false;
  }
}

export async function enqueueNotificationJob(payload: Record<string, unknown>): Promise<boolean> {
  try {
    const healthy = await checkRedisHealth();
    if (!healthy) return false;
    if (!notificationQueue) {
      notificationQueue = new Queue('mirro-notifications', {
        connection: { url: config.redisUrl },
        defaultJobOptions: { attempts: 2, removeOnComplete: 500 },
      });
    }
    await notificationQueue.add('notify', payload);
    return true;
  } catch {
    return false;
  }
}

export async function closeQueues(): Promise<void> {
  await Promise.all([
    aiQueue?.close().catch(() => {}),
    notificationQueue?.close().catch(() => {}),
    redisClient?.quit().catch(() => {}),
  ]);
}
