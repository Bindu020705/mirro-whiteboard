import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

export const config = {
  env: process.env.NODE_ENV ?? 'development',
  mongodbUri: process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/mirro',
  redisUrl: process.env.REDIS_URL ?? 'redis://127.0.0.1:6379',
  internalSecret:
    process.env.INTERNAL_SERVICE_SECRET ?? 'mirro-dev-internal-secret-change-in-production',
  realtimeInternalUrl: process.env.REALTIME_INTERNAL_URL ?? 'http://127.0.0.1:1234',
  aiProvider: (process.env.AI_PROVIDER ?? 'openai').toLowerCase(),
  aiModel: process.env.AI_MODEL ?? '',
  aiApiKey: process.env.AI_API_KEY ?? '',
  healthPort: Number(process.env.WORKER_HEALTH_PORT ?? process.env.PORT ?? 4010),
};
