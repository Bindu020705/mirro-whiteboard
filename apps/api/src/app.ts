import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { BOARD_TEMPLATES } from '@mirro/shared';
import { config } from './config.js';
import { authRouter } from './routes/auth.js';
import { workspacesRouter } from './routes/workspaces.js';
import { boardsRouter } from './routes/boards.js';
import { evalRouter } from './routes/eval.js';
import { notificationsRouter, aiJobsRouter } from './routes/notifications.js';
import { errorHandler } from './middleware/auth.js';
import { crdtClient } from './services/crdtClient.js';
import { checkRedisHealth } from './services/queue.js';

export function createApp(): express.Express {
  const app = express();

  app.set('trust proxy', 1);

  // Security headers
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

  // CORS whitelist
  const allowedOrigins = config.clientOrigin
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin) || (!config.isProduction && origin.startsWith('http://localhost:'))) {
          return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
    })
  );

  // Request parsing & limits
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  // Rate limiters (relaxed in test environment)
  if (config.env !== 'test') {
    const generalLimiter = rateLimit({
      windowMs: 60 * 1000,
      max: 300,
      standardHeaders: true,
      legacyHeaders: false,
    });
    const authLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 40,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many authentication attempts. Please try again later.' },
    });
    app.use('/api', generalLimiter);
    app.use('/api/auth', authLimiter);
  }

  // Health check
  app.get('/health', async (_req, res) => {
    const mongoOk = mongoose.connection.readyState === 1;
    const [redisOk, realtime] = await Promise.all([
      checkRedisHealth(),
      crdtClient.health(),
    ]);

    const statusCode = mongoOk ? 200 : 503;
    res.status(statusCode).json({
      status: mongoOk && realtime.ok ? (redisOk ? 'ok' : 'degraded') : 'degraded',
      service: 'api',
      mongo: mongoOk ? 'connected' : 'disconnected',
      redis: redisOk ? 'connected' : 'disconnected',
      realtime: realtime.ok ? 'connected' : 'disconnected',
      aiConfigured: Boolean(config.aiApiKey),
      evalEnabled: config.enableEvalEndpoints,
      timestamp: new Date().toISOString(),
    });
  });

  // Templates catalog (public metadata)
  app.get('/api/templates', (_req, res) => {
    res.json({
      templates: BOARD_TEMPLATES.map((t) => ({
        id: t.id,
        name: t.name,
        description: t.description,
        category: t.category,
        objectCount: t.objects.length,
      })),
    });
  });

  // API routes
  app.use('/api/auth', authRouter);
  app.use('/api/workspaces', workspacesRouter);
  app.use('/api/boards', boardsRouter);
  app.use('/api/eval', evalRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/ai-jobs', aiJobsRouter);

  // 404 fallback
  app.use((_req, res) => {
    res.status(404).json({ error: 'Route not found', code: 'NOT_FOUND' });
  });

  // Centralized error handler
  app.use(errorHandler);

  return app;
}
