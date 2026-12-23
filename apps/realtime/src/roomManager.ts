import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import type { WebSocket } from 'ws';
import { Redis } from 'ioredis';
import {
  getAllBoardObjects,
  getBoardDocMaps,
  canEditBoard,
  bsonBinaryToUint8,
  type BoardObject,
} from '@mirro/shared';
import { config } from './config.js';
import { Board, BoardSnapshot, BoardUpdate, BoardVersion } from './models.js';
import type { VerifiedWsIdentity } from './auth.js';

export { bsonBinaryToUint8 };

export const MSG_SYNC = 0;
export const MSG_AWARENESS = 1;
export const MSG_META = 2;
export const MSG_AI_UPDATE = 3;

export interface ConnectedClient {
  ws: WebSocket;
  identity: VerifiedWsIdentity;
  controlledClientIds: Set<number>;
}

export interface BoardRoom {
  boardId: string;
  doc: Y.Doc;
  awareness: awarenessProtocol.Awareness;
  clients: Set<ConnectedClient>;
  updatesSinceSnapshot: number;
  lastUpdateId: string | null;
  saveQueue: Promise<void>;
  cleanupTimer: NodeJS.Timeout | null;
}

export class RoomManager {
  private rooms = new Map<string, BoardRoom>();
  private loading = new Map<string, Promise<BoardRoom>>();
  private pubClient: Redis | null = null;
  private subClient: Redis | null = null;
  private instanceId = Math.random().toString(36).slice(2, 10);

  async initRedisPubSub(): Promise<boolean> {
    if (!config.redisPubSubEnabled) return false;
    try {
      this.pubClient = new Redis(config.redisUrl, { lazyConnect: true, maxRetriesPerRequest: 2 });
      this.subClient = new Redis(config.redisUrl, { lazyConnect: true, maxRetriesPerRequest: 2 });
      await Promise.all([this.pubClient.connect(), this.subClient.connect()]);
      await this.subClient.psubscribe('mirro:board:*');
      this.subClient.on('pmessageBuffer', (_pattern, channel, message) => {
        const ch = channel.toString();
        const parts = ch.split(':');
        const boardId = parts[2];
        const room = this.rooms.get(boardId);
        if (!room) return;
        const sender = message.subarray(0, 8).toString();
        if (sender === this.instanceId) return;
        const update = new Uint8Array(message.subarray(8));
        Y.applyUpdate(room.doc, update, 'redis-remote');
      });
      return true;
    } catch (err) {
      console.warn('[realtime] Redis pub/sub unavailable, continuing single-instance:', (err as Error).message);
      this.pubClient = null;
      this.subClient = null;
      return false;
    }
  }

  async close(): Promise<void> {
    for (const room of this.rooms.values()) {
      if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
      await room.saveQueue.catch(() => {});
      for (const client of room.clients) {
        client.ws.close(1001, 'Server shutting down');
      }
      room.awareness.destroy();
      room.doc.destroy();
    }
    this.rooms.clear();
    await Promise.all([
      this.pubClient?.quit().catch(() => {}),
      this.subClient?.quit().catch(() => {}),
    ]);
  }

  getActiveRoomCount(): number {
    return this.rooms.size;
  }

  getRoomStats() {
    let connections = 0;
    for (const room of this.rooms.values()) {
      connections += room.clients.size;
    }
    return {
      rooms: this.rooms.size,
      connections,
      redisPubSub: Boolean(this.pubClient),
    };
  }

  async getOrCreateRoom(boardId: string): Promise<BoardRoom> {
    const existing = this.rooms.get(boardId);
    if (existing) {
      if (existing.cleanupTimer) {
        clearTimeout(existing.cleanupTimer);
        existing.cleanupTimer = null;
      }
      return existing;
    }

    const inFlight = this.loading.get(boardId);
    if (inFlight) return inFlight;

    const promise = this.loadRoom(boardId).finally(() => {
      this.loading.delete(boardId);
    });
    this.loading.set(boardId, promise);
    return promise;
  }

  private async loadRoom(boardId: string): Promise<BoardRoom> {
    const doc = new Y.Doc();
    getBoardDocMaps(doc);

    // 1. Load latest snapshot
    const snapshot = (await BoardSnapshot.findOne({ boardId })
      .sort({ createdAt: -1 })
      .lean()) as { state: Buffer; lastUpdateId?: unknown; _id: unknown } | null;

    if (snapshot?.state) {
      Y.applyUpdate(doc, bsonBinaryToUint8(snapshot.state), 'persistence-load');
    }

    // 2. Replay incremental updates after snapshot
    const updateQuery: Record<string, unknown> = { boardId };
    if (snapshot?.lastUpdateId) {
      updateQuery._id = { $gt: snapshot.lastUpdateId };
    }
    const updates = await BoardUpdate.find(updateQuery).sort({ _id: 1 }).lean();

    for (const u of updates) {
      if (u.update) {
        Y.applyUpdate(doc, bsonBinaryToUint8(u.update), 'persistence-load');
      }
    }

    const awareness = new awarenessProtocol.Awareness(doc);
    const room: BoardRoom = {
      boardId,
      doc,
      awareness,
      clients: new Set(),
      updatesSinceSnapshot: updates.length,
      lastUpdateId: updates.length > 0 ? String(updates[updates.length - 1]._id) : null,
      saveQueue: Promise.resolve(),
      cleanupTimer: null,
    };

    // Broadcast & persist on every Yjs document update
    doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === 'persistence-load') return;

      // Broadcast to all connected clients in this room.
      // Tag AI-originated updates so clients can register the origin in Y.UndoManager.
      const encoder = encoding.createEncoder();
      if (typeof origin === 'string' && origin.startsWith('ai:')) {
        encoding.writeVarUint(encoder, MSG_AI_UPDATE);
        encoding.writeVarString(encoder, origin);
        encoding.writeVarUint8Array(encoder, update);
      } else {
        encoding.writeVarUint(encoder, MSG_SYNC);
        syncProtocol.writeUpdate(encoder, update);
      }
      const message = encoding.toUint8Array(encoder);
      for (const client of room.clients) {
        if (client.ws.readyState === client.ws.OPEN && client.ws !== origin) {
          client.ws.send(message);
        }
      }

      // Publish to Redis for multi-instance sync
      if (this.pubClient && origin !== 'redis-remote') {
        const prefix = Buffer.from(this.instanceId.padEnd(8, '0').slice(0, 8));
        const payload = Buffer.concat([prefix, Buffer.from(update)]);
        void this.pubClient.publish(`mirro:board:${boardId}`, payload).catch(() => {});
      }

      // Persist incremental update (only once — avoid double-persisting redis-remote)
      if (origin !== 'redis-remote') {
        const originStr = typeof origin === 'string' ? origin : 'client';
        this.enqueuePersist(room, update, originStr);
      }
    });

    // Broadcast awareness changes to connected clients
    awareness.on(
      'update',
      (
        { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
        origin: unknown
      ) => {
        const changedClients = added.concat(updated, removed);
        if (origin && typeof origin === 'object' && 'controlledClientIds' in origin) {
          const client = origin as ConnectedClient;
          for (const id of added) client.controlledClientIds.add(id);
          for (const id of removed) client.controlledClientIds.delete(id);
        }
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MSG_AWARENESS);
        encoding.writeVarUint8Array(
          encoder,
          awarenessProtocol.encodeAwarenessUpdate(awareness, changedClients)
        );
        const message = encoding.toUint8Array(encoder);
        for (const client of room.clients) {
          if (client.ws.readyState === client.ws.OPEN) {
            client.ws.send(message);
          }
        }
      }
    );

    this.rooms.set(boardId, room);
    return room;
  }

  private enqueuePersist(room: BoardRoom, update: Uint8Array, origin: string): void {
    room.saveQueue = room.saveQueue
      .then(async () => {
        const saved = await BoardUpdate.create({
          boardId: room.boardId,
          update: Buffer.from(update),
          origin,
        });
        room.lastUpdateId = String(saved._id);
        room.updatesSinceSnapshot += 1;

        const objectCount = getAllBoardObjects(room.doc).length;
        await Board.updateOne({ _id: room.boardId }, { $set: { objectCount, updatedAt: new Date() } }).catch(
          () => {}
        );

        if (room.updatesSinceSnapshot >= config.snapshotThreshold) {
          await this.createSnapshotAndCompact(room);
        }
      })
      .catch((err) => {
        console.error(`[realtime] Failed to persist update for board ${room.boardId}:`, err);
      });
  }

  async createSnapshotAndCompact(room: BoardRoom): Promise<{ objectCount: number; compacted: boolean }> {
    const state = Buffer.from(Y.encodeStateAsUpdate(room.doc));
    const objectCount = getAllBoardObjects(room.doc).length;
    const lastId = room.lastUpdateId;

    await BoardSnapshot.create({
      boardId: room.boardId,
      state,
      objectCount,
      lastUpdateId: lastId ?? null,
    });

    // Preserve named/version history in BoardVersion; compact only disposable replay updates
    // that are now captured in the snapshot.
    if (lastId) {
      await BoardUpdate.deleteMany({
        boardId: room.boardId,
        _id: { $lte: lastId },
      });
    }
    room.updatesSinceSnapshot = 0;

    return { objectCount, compacted: Boolean(lastId) };
  }

  async createVersionSnapshot(
    room: BoardRoom,
    opts: { label?: string; createdBy?: string; createdByName?: string; isNamed?: boolean }
  ) {
    const latest = (await BoardVersion.findOne({ boardId: room.boardId })
      .sort({ versionNumber: -1 })
      .lean()) as { versionNumber: number } | null;
    const nextNumber = (latest?.versionNumber ?? 0) + 1;
    const state = Buffer.from(Y.encodeStateAsUpdate(room.doc));
    const objectCount = getAllBoardObjects(room.doc).length;

    const version = await BoardVersion.create({
      boardId: room.boardId,
      versionNumber: nextNumber,
      label: opts.label,
      state,
      objectCount,
      isNamed: opts.isNamed ?? Boolean(opts.label),
      createdBy: opts.createdBy,
      createdByName: opts.createdByName,
    });

    return {
      id: String(version._id),
      boardId: room.boardId,
      versionNumber: nextNumber,
      label: version.label,
      objectCount,
      isNamed: version.isNamed,
      createdBy: version.createdBy,
      createdByName: version.createdByName,
      createdAt: version.createdAt.toISOString(),
    };
  }

  async attachClient(ws: WebSocket, identity: VerifiedWsIdentity): Promise<void> {
    const room = await this.getOrCreateRoom(identity.boardId);
    const client: ConnectedClient = {
      ws,
      identity,
      controlledClientIds: new Set(),
    };
    room.clients.add(client);

    // Send initial sync step 1
    const syncEncoder = encoding.createEncoder();
    encoding.writeVarUint(syncEncoder, MSG_SYNC);
    syncProtocol.writeSyncStep1(syncEncoder, room.doc);
    ws.send(encoding.toUint8Array(syncEncoder));

    // Send existing awareness states
    const awarenessStates = room.awareness.getStates();
    if (awarenessStates.size > 0) {
      const awEncoder = encoding.createEncoder();
      encoding.writeVarUint(awEncoder, MSG_AWARENESS);
      encoding.writeVarUint8Array(
        awEncoder,
        awarenessProtocol.encodeAwarenessUpdate(room.awareness, Array.from(awarenessStates.keys()))
      );
      ws.send(encoding.toUint8Array(awEncoder));
    }

    ws.on('message', (data: Buffer | ArrayBuffer | Buffer[]) => {
      try {
        const bytes = Buffer.isBuffer(data)
          ? new Uint8Array(data)
          : data instanceof ArrayBuffer
            ? new Uint8Array(data)
            : new Uint8Array(Buffer.concat(data));

        const decoder = decoding.createDecoder(bytes);
        const messageType = decoding.readVarUint(decoder);

        switch (messageType) {
          case MSG_SYNC: {
            const encoder = encoding.createEncoder();
            encoding.writeVarUint(encoder, MSG_SYNC);
            const syncMessageType = decoding.readVarUint(decoder);

            if (syncMessageType === syncProtocol.messageYjsSyncStep1) {
              syncProtocol.readSyncStep1(decoder, encoder, room.doc);
              if (encoding.length(encoder) > 1) {
                ws.send(encoding.toUint8Array(encoder));
              }
            } else if (
              syncMessageType === syncProtocol.messageYjsSyncStep2 ||
              syncMessageType === syncProtocol.messageYjsUpdate
            ) {
              // Enforce server-side role authorization: viewers and commenters CANNOT mutate CRDT state
              if (!canEditBoard(client.identity.role)) {
                const errEncoder = encoding.createEncoder();
                encoding.writeVarUint(errEncoder, MSG_META);
                encoding.writeVarString(
                  errEncoder,
                  JSON.stringify({
                    type: 'error',
                    code: 'FORBIDDEN',
                    message: 'Your role does not allow editing this board.',
                  })
                );
                ws.send(encoding.toUint8Array(errEncoder));
                return;
              }
              const update = decoding.readVarUint8Array(decoder);
              Y.applyUpdate(room.doc, update, client.ws);
            }
            break;
          }
          case MSG_AWARENESS: {
            const update = decoding.readVarUint8Array(decoder);
            awarenessProtocol.applyAwarenessUpdate(room.awareness, update, client);
            break;
          }
          default:
            break;
        }
      } catch (err) {
        console.warn('[realtime] Invalid WebSocket message:', (err as Error).message);
      }
    });

    ws.on('close', () => {
      room.clients.delete(client);
      if (client.controlledClientIds.size > 0) {
        awarenessProtocol.removeAwarenessStates(
          room.awareness,
          Array.from(client.controlledClientIds),
          'disconnect'
        );
      }
      if (room.clients.size === 0) {
        room.cleanupTimer = setTimeout(async () => {
          if (room.clients.size === 0) {
            await room.saveQueue.catch(() => {});
            room.awareness.destroy();
            room.doc.destroy();
            this.rooms.delete(room.boardId);
          }
        }, 60_000);
      }
    });
  }

  getObjects(boardId: string): Promise<BoardObject[]> {
    return this.getOrCreateRoom(boardId).then((room) => getAllBoardObjects(room.doc));
  }

  async destroyAndPurgeRoom(boardId: string): Promise<void> {
    const room = this.rooms.get(boardId);
    if (room) {
      if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
      await room.saveQueue.catch(() => {});
      for (const client of room.clients) {
        client.ws.close(1000, 'Board deleted');
      }
      room.awareness.destroy();
      room.doc.destroy();
      this.rooms.delete(boardId);
    }
    await Promise.all([
      BoardSnapshot.deleteMany({ boardId }),
      BoardUpdate.deleteMany({ boardId }),
    ]);
  }
}
