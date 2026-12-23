import mongoose from 'mongoose';
import { config } from './config.js';
import { createApp } from './app.js';
import { closeQueues } from './services/queue.js';

async function start() {
  await mongoose.connect(config.mongodbUri);
  console.log('[api] Connected to MongoDB');

  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`[api] Listening on port ${config.port}`);
    console.log(`[api] Eval endpoints enabled: ${config.enableEvalEndpoints}`);
    console.log(`[api] AI provider configured: ${Boolean(config.aiApiKey)} (${config.aiProvider})`);
  });

  const shutdown = async () => {
    console.log('[api] Shutting down gracefully...');
    server.close();
    await closeQueues();
    await mongoose.disconnect();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('[api] Fatal startup error:', err);
  process.exit(1);
});
