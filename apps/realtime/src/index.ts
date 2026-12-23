import mongoose from 'mongoose';
import { config } from './config.js';
import { createRealtimeServer } from './server.js';

async function start() {
  await mongoose.connect(config.mongodbUri);
  console.log('[realtime] Connected to MongoDB');

  const { server, roomManager } = createRealtimeServer();
  const pubSubActive = await roomManager.initRedisPubSub();
  if (pubSubActive) {
    console.log('[realtime] Redis Pub/Sub enabled');
  }

  server.listen(config.port, () => {
    console.log(`[realtime] Listening on port ${config.port}`);
  });

  const shutdown = async () => {
    console.log('[realtime] Shutting down gracefully...');
    await roomManager.close();
    server.close();
    await mongoose.disconnect();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('[realtime] Fatal startup error:', err);
  process.exit(1);
});
