import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

export const config = {
  env: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.REALTIME_PORT ?? process.env.PORT ?? 1234),
  mongodbUri: process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/mirro',
  redisUrl: process.env.REDIS_URL ?? 'redis://127.0.0.1:6379',
  redisPubSubEnabled: process.env.REDIS_PUBSUB_ENABLED === 'true',
  jwtSecret: process.env.JWT_SECRET ?? 'mirro-dev-jwt-secret-change-in-production',
  internalSecret:
    process.env.INTERNAL_SERVICE_SECRET ?? 'mirro-dev-internal-secret-change-in-production',
  snapshotThreshold: Number(process.env.SNAPSHOT_UPDATE_THRESHOLD ?? 50),
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
};
