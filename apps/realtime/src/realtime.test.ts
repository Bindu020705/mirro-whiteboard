import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import WebSocket from 'ws';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { getAllBoardObjects, writeObjectToDoc, type BoardObject } from '@mirro/shared';
import { createRealtimeServer } from './server.js';
import { Board, BoardUpdate, BoardSnapshot } from './models.js';
import { config } from './config.js';
import { MSG_SYNC, MSG_AI_UPDATE } from './roomManager.js';

function createSyncedClient(url: string) {
  const doc = new Y.Doc();
  const ws = new WebSocket(url);
  ws.binaryType = 'arraybuffer';

  const ready = new Promise<void>((resolve, reject) => {
    ws.on('open', () => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MSG_SYNC);
      syncProtocol.writeSyncStep1(encoder, doc);
      ws.send(encoding.toUint8Array(encoder));
      resolve();
    });
    ws.on('error', reject);
  });

  ws.on('message', (raw: ArrayBuffer) => {
    const data = new Uint8Array(raw);
    const decoder = decoding.createDecoder(data);
    const msgType = decoding.readVarUint(decoder);
    if (msgType === MSG_SYNC) {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MSG_SYNC);
      const syncType = decoding.readVarUint(decoder);
      if (syncType === syncProtocol.messageYjsSyncStep1) {
        syncProtocol.readSyncStep1(decoder, encoder, doc);
        if (encoding.length(encoder) > 1) ws.send(encoding.toUint8Array(encoder));
      } else if (
        syncType === syncProtocol.messageYjsSyncStep2 ||
        syncType === syncProtocol.messageYjsUpdate
      ) {
        Y.applyUpdate(doc, decoding.readVarUint8Array(decoder), 'ws-remote');
      }
    }
  });

  doc.on('update', (update: Uint8Array, origin: unknown) => {
    if (origin === 'ws-remote') return;
    if (ws.readyState === WebSocket.OPEN) {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MSG_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      ws.send(encoding.toUint8Array(encoder));
    }
  });

  return { doc, ws, ready };
}

async function waitFor(fn: () => boolean, timeoutMs = 4000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('Timed out waiting for condition');
}

describe('@mirro/realtime CRDT WebSocket & persistence', () => {
  let mongod: MongoMemoryServer;
  let server: import('node:http').Server;
  let roomManager: import('./roomManager.js').RoomManager;
  let port: number;
  let boardId: string;

  const makeToken = (role: 'owner' | 'editor' | 'commenter' | 'viewer', userId: string) =>
    jwt.sign(
      { sub: userId, name: `Test ${role}`, evalBoardId: boardId, evalRole: role },
      config.jwtSecret,
      { expiresIn: '1h' }
    );

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    const board = await Board.create({
      workspaceId: 'ws-test',
      title: 'Realtime Test Board',
      createdBy: 'owner-1',
    });
    boardId = String(board._id);

    const created = createRealtimeServer();
    server = created.server;
    roomManager = created.roomManager;
    await new Promise<void>((resolve) => server.listen(0, resolve));
    port = (server.address() as { port: number }).port;
  }, 60_000);

  afterAll(async () => {
    await roomManager?.close();
    server?.close();
    await mongoose.disconnect();
    await mongod?.stop();
  });

  it('rejects unauthenticated WebSocket connections', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/boards/${boardId}`);
    const err = await new Promise<Error>((resolve) => {
      ws.on('error', resolve);
      ws.on('unexpected-response', (_req, res) => {
        resolve(new Error(`HTTP ${res.statusCode}`));
      });
    });
    expect(err.message).toContain('401');
  });

  it('syncs 10 concurrent editors and rejects viewer mutations', async () => {
    const clients = Array.from({ length: 10 }, (_, idx) =>
      createSyncedClient(
        `ws://127.0.0.1:${port}/ws/boards/${boardId}?token=${makeToken('editor', `ed-${idx}`)}`
      )
    );
    const viewer = createSyncedClient(
      `ws://127.0.0.1:${port}/ws/boards/${boardId}?token=${makeToken('viewer', 'viewer-1')}`
    );

    await Promise.all([...clients.map((c) => c.ready), viewer.ready]);

    // Each of the 10 editors creates an object simultaneously
    clients.forEach((c, idx) => {
      writeObjectToDoc(c.doc, {
        id: `concurrent-${idx}`,
        type: 'sticky',
        x: idx * 50,
        y: 100,
        w: 180,
        h: 120,
        text: `Editor ${idx}`,
      });
    });

    // Viewer attempts to write illegally
    writeObjectToDoc(viewer.doc, {
      id: 'illegal-viewer-obj',
      type: 'sticky',
      x: 0,
      y: 0,
      w: 100,
      h: 100,
      text: 'Should be rejected',
    });

    await waitFor(() => getAllBoardObjects(clients[0].doc).length === 10);
    await waitFor(() => getAllBoardObjects(clients[9].doc).length === 10);
    await new Promise((r) => setTimeout(r, 150));

    const serverObjects = await roomManager.getObjects(boardId);
    expect(serverObjects).toHaveLength(10);
    expect(serverObjects.find((o) => o.id === 'illegal-viewer-obj')).toBeUndefined();

    // Clean up sockets
    for (const c of [...clients, viewer]) c.ws.close();
  });

  it('merges offline edits after reconnect', async () => {
    const c1 = createSyncedClient(
      `ws://127.0.0.1:${port}/ws/boards/${boardId}?token=${makeToken('editor', 'off-1')}`
    );
    await c1.ready;

    // Create offline doc (not connected)
    const offlineDoc = new Y.Doc();
    writeObjectToDoc(offlineDoc, {
      id: 'offline-note',
      type: 'sticky',
      x: 500,
      y: 500,
      w: 200,
      h: 120,
      text: 'Written offline',
    });

    // Meanwhile online client edits
    writeObjectToDoc(c1.doc, {
      id: 'online-note',
      type: 'rect',
      x: 200,
      y: 200,
      w: 180,
      h: 100,
      text: 'Written online',
    });

    // Now offline client reconnects & sends its pending state
    const c2 = createSyncedClient(
      `ws://127.0.0.1:${port}/ws/boards/${boardId}?token=${makeToken('editor', 'off-2')}`
    );
    await c2.ready;
    Y.applyUpdate(c2.doc, Y.encodeStateAsUpdate(offlineDoc));

    await waitFor(() => {
      const ids = getAllBoardObjects(c1.doc).map((o) => o.id);
      return ids.includes('offline-note') && ids.includes('online-note');
    });

    c1.ws.close();
    c2.ws.close();
    offlineDoc.destroy();
  });

  it('persists snapshots, compacts updates, and loads 2,000 objects under 2 seconds', async () => {
    const perfBoard = await Board.create({
      workspaceId: 'ws-perf',
      title: '2000 Object Perf Board',
      createdBy: 'owner-1',
    });
    const perfBoardId = String(perfBoard._id);
    const room = await roomManager.getOrCreateRoom(perfBoardId);

    const objs: BoardObject[] = Array.from({ length: 2000 }, (_, i) => ({
      id: `perf-${i}`,
      type: i % 3 === 0 ? 'sticky' : i % 3 === 1 ? 'rect' : 'ellipse',
      x: (i % 50) * 220,
      y: Math.floor(i / 50) * 160,
      w: 180,
      h: 110,
      text: `Node #${i}`,
    }));

    room.doc.transact(() => {
      for (const o of objs) {
        writeObjectToDoc(room.doc, o, 'perf-seed');
      }
    }, 'perf-seed');
    await room.saveQueue;

    const compactRes = await roomManager.createSnapshotAndCompact(room);
    expect(compactRes.objectCount).toBe(2000);
    expect(compactRes.compacted).toBe(true);

    const remainingUpdates = await BoardUpdate.countDocuments({ boardId: perfBoardId });
    const snapshotCount = await BoardSnapshot.countDocuments({ boardId: perfBoardId });
    expect(remainingUpdates).toBe(0);
    expect(snapshotCount).toBeGreaterThanOrEqual(1);

    // Simulate restart by creating a brand new RoomManager and timing load
    const freshManager = new (roomManager.constructor as typeof import('./roomManager.js').RoomManager)();
    const start = performance.now();
    const reloadedObjects = await freshManager.getObjects(perfBoardId);
    const loadMs = performance.now() - start;

    expect(reloadedObjects).toHaveLength(2000);
    expect(loadMs).toBeLessThan(2000);
    console.log(`[perf] Loaded 2,000-object board from MongoDB snapshot in ${loadMs.toFixed(1)} ms`);

    await freshManager.close();
  });

  it('rejects malformed boardId with 401 instead of 500 on WebSocket upgrade', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/boards/not-a-valid-object-id?token=fake`);
    const err = await new Promise<Error>((resolve) => {
      ws.on('error', resolve);
      ws.on('unexpected-response', (_req, res) => {
        resolve(new Error(`HTTP ${res.statusCode}`));
      });
    });
    expect(err.message).toContain('401');
  });

  it('delivers AI updates with MSG_AI_UPDATE so connected clients can undo them in one step', async () => {
    const aiBoard = await Board.create({
      workspaceId: 'ws-ai-undo',
      title: 'AI Undo Test Board',
      createdBy: 'owner-1',
    });
    const aiBoardId = String(aiBoard._id);
    const token = jwt.sign(
      { sub: 'ed-ai', name: 'AI User', evalBoardId: aiBoardId, evalRole: 'editor' },
      config.jwtSecret,
      { expiresIn: '1h' }
    );

    const doc = new Y.Doc();
    const objectsMap = doc.getMap('objects');
    const undoManager = new Y.UndoManager(objectsMap, {
      trackedOrigins: new Set(['local']),
    });
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/boards/${aiBoardId}?token=${token}`);
    ws.binaryType = 'arraybuffer';

    await new Promise<void>((resolve, reject) => {
      ws.on('open', () => {
        const enc = encoding.createEncoder();
        encoding.writeVarUint(enc, MSG_SYNC);
        syncProtocol.writeSyncStep1(enc, doc);
        ws.send(encoding.toUint8Array(enc));
        resolve();
      });
      ws.on('error', reject);
    });

    let gotAiMsg = false;
    ws.on('message', (raw: ArrayBuffer) => {
      const dec = decoding.createDecoder(new Uint8Array(raw));
      const msgType = decoding.readVarUint(dec);
      if (msgType === MSG_AI_UPDATE) {
        const origin = decoding.readVarString(dec);
        const update = decoding.readVarUint8Array(dec);
        undoManager.trackedOrigins.add(origin);
        Y.applyUpdate(doc, update, origin);
        gotAiMsg = true;
      } else if (msgType === MSG_SYNC) {
        const enc = encoding.createEncoder();
        encoding.writeVarUint(enc, MSG_SYNC);
        const syncType = decoding.readVarUint(dec);
        if (syncType === syncProtocol.messageYjsSyncStep1) {
          syncProtocol.readSyncStep1(dec, enc, doc);
          if (encoding.length(enc) > 1) ws.send(encoding.toUint8Array(enc));
        } else if (
          syncType === syncProtocol.messageYjsSyncStep2 ||
          syncType === syncProtocol.messageYjsUpdate
        ) {
          Y.applyUpdate(doc, decoding.readVarUint8Array(dec), 'ws-remote');
        }
      }
    });

    doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === 'ws-remote' || (typeof origin === 'string' && origin.startsWith('ai:'))) {
        return;
      }
      if (ws.readyState === WebSocket.OPEN) {
        const enc = encoding.createEncoder();
        encoding.writeVarUint(enc, MSG_SYNC);
        syncProtocol.writeUpdate(enc, update);
        ws.send(encoding.toUint8Array(enc));
      }
    });

    // Wait until server has finished async room attachment for this WS client
    const room = await roomManager.getOrCreateRoom(aiBoardId);
    await waitFor(() => room.clients.size === 1);

    // Apply an AI-originated mutation on the server room
    writeObjectToDoc(
      room.doc,
      { id: 'ai-node-1', type: 'rect', x: 100, y: 100, w: 160, h: 80, text: 'API Gateway' },
      'ai:job-123'
    );

    await waitFor(() => gotAiMsg && getAllBoardObjects(doc).length === 1);
    expect(undoManager.undoStack.length).toBeGreaterThanOrEqual(1);

    // Undo the AI mutation on the client and verify it syncs deletion back to the server
    undoManager.undo();
    await waitFor(() => getAllBoardObjects(doc).length === 0);
    await waitFor(() => getAllBoardObjects(room.doc).length === 0);

    undoManager.destroy();
    ws.close();
    doc.destroy();
  });
});
