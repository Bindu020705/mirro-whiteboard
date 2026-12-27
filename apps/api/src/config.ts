import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

export const config = {
  env: process.env.NODE_ENV ?? 'development',
  isProduction: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT ?? 4000),
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
  mongodbUri: process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/mirro',
  redisUrl: process.env.REDIS_URL ?? 'redis://127.0.0.1:6379',
  jwtSecret: process.env.JWT_SECRET ?? 'mirro-dev-jwt-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '1d',
  refreshSecret:
    process.env.REFRESH_TOKEN_SECRET ?? 'mirro-dev-refresh-secret-change-in-production',
  refreshExpiresIn: process.env.REFRESH_TOKEN_EXPIRES_IN ?? '7d',
  internalSecret:
    process.env.INTERNAL_SERVICE_SECRET ?? 'mirro-dev-internal-secret-change-in-production',
  realtimeInternalUrl: process.env.REALTIME_INTERNAL_URL ?? 'http://127.0.0.1:1234',
  workerHealthUrl:
    process.env.WORKER_HEALTH_URL ??
    (process.env.NODE_ENV === 'production' ? 'https://mirro-worker.onrender.com/health' : ''),
  aiProvider: process.env.AI_PROVIDER ?? 'openai',
  aiApiKey: process.env.AI_API_KEY ?? '',
  enableEvalEndpoints: process.env.ENABLE_EVAL_ENDPOINTS === 'true',
};
