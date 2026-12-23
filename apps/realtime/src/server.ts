import http from 'node:http';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import * as Y from 'yjs';
import * as encoding from 'lib0/encoding';
import { WebSocketServer } from 'ws';
import {
  getAllBoardObjects,
  getBoardObjectById,
  writeObjectToDoc,
  updateObjectInDoc,
  deleteObjectFromDoc,
  applyBatchMutations,
  replaceAllBoardObjects,
  type BoardObject,
} from '@mirro/shared';
import { config } from './config.js';
import { authorizeBoardConnection } from './auth.js';
import { RoomManager, MSG_META, bsonBinaryToUint8 } from './roomManager.js';
import { BoardVersion } from './models.js';

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 10 * 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, body: unknown) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

function isAuthorizedInternal(req: http.IncomingMessage): boolean {
  const provided = req.headers['x-internal-secret'];
  if (typeof provided !== 'string') return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(config.internalSecret);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createRealtimeServer(roomManager = new RoomManager()) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 5 * 1024 * 1024 });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const pathname = url.pathname;
    const method = req.method ?? 'GET';

    // Health endpoint
    if (method === 'GET' && pathname === '/health') {
      const mongoState = mongoose.connection.readyState;
      const stats = roomManager.getRoomStats();
      return sendJson(res, mongoState === 1 ? 200 : 503, {
        status: mongoState === 1 ? 'ok' : 'degraded',
        service: 'realtime',
        mongo: mongoState === 1 ? 'connected' : 'disconnected',
        ...stats,
        timestamp: new Date().toISOString(),
      });
    }

    // Internal control plane (API / Worker -> authoritative Y.Doc)
    if (pathname.startsWith('/internal/')) {
      if (!isAuthorizedInternal(req)) {
        return sendJson(res, 401, { error: 'Unauthorized internal request' });
      }

      try {
        const deleteBoardMatch = pathname.match(/^\/internal\/boards\/([^/]+)$/);
        if (deleteBoardMatch && method === 'DELETE') {
          const boardId = decodeURIComponent(deleteBoardMatch[1]);
          await roomManager.destroyAndPurgeRoom(boardId);
          return sendJson(res, 200, { ok: true, boardId });
        }

        const objectsMatch = pathname.match(/^\/internal\/boards\/([^/]+)\/objects$/);
        if (objectsMatch) {
          const boardId = decodeURIComponent(objectsMatch[1]);
          const room = await roomManager.getOrCreateRoom(boardId);
          if (method === 'GET') {
            return sendJson(res, 200, { objects: getAllBoardObjects(room.doc) });
          }
          if (method === 'POST') {
            const body = (await readJsonBody(req)) as Partial<BoardObject> & { origin?: string };
            const id = body.id || `obj_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
            const obj: BoardObject = {
              id,
              type: body.type ?? 'sticky',
              x: Number(body.x ?? 0),
              y: Number(body.y ?? 0),
              w: Number(body.w ?? 200),
              h: Number(body.h ?? 100),
              text: body.text,
              title: body.title,
              style: body.style,
              from: body.from,
              to: body.to,
              points: body.points,
              zIndex: body.zIndex,
              rotation: body.rotation,
              parentId: body.parentId,
              createdBy: body.createdBy,
              updatedBy: body.updatedBy,
              createdAt: Date.now(),
              updatedAt: Date.now(),
              aiJobId: body.aiJobId,
            };
            writeObjectToDoc(room.doc, obj, body.origin ?? 'api');
            await room.saveQueue;
            return sendJson(res, 201, { id: obj.id, object: obj });
          }
        }

        const singleObjMatch = pathname.match(/^\/internal\/boards\/([^/]+)\/objects\/([^/]+)$/);
        if (singleObjMatch) {
          const boardId = decodeURIComponent(singleObjMatch[1]);
          const id = decodeURIComponent(singleObjMatch[2]);
          const room = await roomManager.getOrCreateRoom(boardId);
          if (method === 'GET') {
            const obj = getBoardObjectById(room.doc, id);
            if (!obj) return sendJson(res, 404, { error: 'Object not found' });
            return sendJson(res, 200, { object: obj });
          }
          if (method === 'PATCH') {
            const body = (await readJsonBody(req)) as Partial<BoardObject> & { origin?: string };
            const { origin, ...patch } = body;
            const updated = updateObjectInDoc(room.doc, id, patch, origin ?? 'api');
            if (!updated) return sendJson(res, 404, { error: 'Object not found' });
            await room.saveQueue;
            return sendJson(res, 200, { object: updated });
          }
          if (method === 'DELETE') {
            const deleted = deleteObjectFromDoc(room.doc, id, 'api');
            if (!deleted) return sendJson(res, 404, { error: 'Object not found' });
            await room.saveQueue;
            return sendJson(res, 200, { deleted: true, id });
          }
        }

        const batchMatch = pathname.match(/^\/internal\/boards\/([^/]+)\/batch-mutate$/);
        if (batchMatch && method === 'POST') {
          const boardId = decodeURIComponent(batchMatch[1]);
          const room = await roomManager.getOrCreateRoom(boardId);
          const body = (await readJsonBody(req)) as {
            creates?: BoardObject[];
            updates?: Array<{ id: string; patch: Partial<BoardObject> }>;
            deletes?: string[];
            origin?: string;
          };
          applyBatchMutations(
            room.doc,
            {
              creates: body.creates,
              updates: body.updates,
              deletes: body.deletes,
            },
            body.origin ?? 'ai'
          );
          await room.saveQueue;
          return sendJson(res, 200, {
            ok: true,
            objectCount: getAllBoardObjects(room.doc).length,
          });
        }

        const versionMatch = pathname.match(/^\/internal\/boards\/([^/]+)\/versions$/);
        if (versionMatch && method === 'POST') {
          const boardId = decodeURIComponent(versionMatch[1]);
          const room = await roomManager.getOrCreateRoom(boardId);
          const body = (await readJsonBody(req)) as {
            label?: string;
            createdBy?: string;
            createdByName?: string;
            isNamed?: boolean;
          };
          const version = await roomManager.createVersionSnapshot(room, body);
          return sendJson(res, 201, { version });
        }

        const restoreMatch = pathname.match(/^\/internal\/boards\/([^/]+)\/restore$/);
        if (restoreMatch && method === 'POST') {
          const boardId = decodeURIComponent(restoreMatch[1]);
          const room = await roomManager.getOrCreateRoom(boardId);
          const body = (await readJsonBody(req)) as {
            versionId: string;
            restoredBy?: string;
            restoredByName?: string;
          };
          if (!body.versionId || !mongoose.Types.ObjectId.isValid(body.versionId)) {
            return sendJson(res, 400, { error: 'Invalid version ID' });
          }
          const version = (await BoardVersion.findOne({
            _id: body.versionId,
            boardId,
          }).lean()) as { state: Buffer; versionNumber: number } | null;
          if (!version) return sendJson(res, 404, { error: 'Version not found' });

          // Snapshot current state before restoring so restore is reversible
          await roomManager.createVersionSnapshot(room, {
            label: `Auto-backup before restoring v${version.versionNumber}`,
            createdBy: body.restoredBy,
            createdByName: body.restoredByName,
            isNamed: false,
          });

          const tempDoc = new Y.Doc();
          Y.applyUpdate(tempDoc, bsonBinaryToUint8(version.state));
          const restoredObjects = getAllBoardObjects(tempDoc);
          tempDoc.destroy();

          replaceAllBoardObjects(room.doc, restoredObjects, `restore:${body.versionId}`);
          await room.saveQueue;
          return sendJson(res, 200, {
            ok: true,
            objectCount: restoredObjects.length,
            objects: restoredObjects,
          });
        }

        const compactMatch = pathname.match(/^\/internal\/boards\/([^/]+)\/compact$/);
        if (compactMatch && method === 'POST') {
          const boardId = decodeURIComponent(compactMatch[1]);
          const room = await roomManager.getOrCreateRoom(boardId);
          await room.saveQueue;
          const result = await roomManager.createSnapshotAndCompact(room);
          return sendJson(res, 200, { ok: true, ...result });
        }

        const broadcastMatch = pathname.match(/^\/internal\/boards\/([^/]+)\/broadcast$/);
        if (broadcastMatch && method === 'POST') {
          const boardId = decodeURIComponent(broadcastMatch[1]);
          const room = await roomManager.getOrCreateRoom(boardId);
          const body = await readJsonBody(req);
          const encoder = encoding.createEncoder();
          encoding.writeVarUint(encoder, MSG_META);
          encoding.writeVarString(encoder, JSON.stringify(body));
          const message = encoding.toUint8Array(encoder);
          for (const client of room.clients) {
            if (client.ws.readyState === client.ws.OPEN) {
              client.ws.send(message);
            }
          }
          return sendJson(res, 200, { ok: true, recipients: room.clients.size });
        }

        return sendJson(res, 404, { error: 'Internal route not found' });
      } catch (err) {
        console.error('[realtime] Internal route error:', err);
        return sendJson(res, 500, { error: (err as Error).message });
      }
    }

    return sendJson(res, 404, { error: 'Not found' });
  });

  server.on('upgrade', async (req, socket, head) => {
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      const match = url.pathname.match(/^\/(?:ws\/)?boards\/([^/]+)$/);
      if (!match) {
        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
      }

      const boardId = decodeURIComponent(match[1]);
      const authHeader = req.headers.authorization;
      const headerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
      const token = url.searchParams.get('token') ?? headerToken;
      const shareToken = url.searchParams.get('share');

      const identity = await authorizeBoardConnection(boardId, token, shareToken);
      if (!identity) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        // Buffer any messages sent by the client while the room is loading asynchronously from MongoDB
        // so initial syncStep1/awareness messages are never dropped.
        const pendingMessages: Array<Buffer | ArrayBuffer | Buffer[]> = [];
        const bufferHandler = (data: Buffer | ArrayBuffer | Buffer[]) => {
          pendingMessages.push(data);
        };
        ws.on('message', bufferHandler);

        void roomManager
          .attachClient(ws, identity)
          .then(() => {
            ws.off('message', bufferHandler);
            for (const msg of pendingMessages) {
              ws.emit('message', msg);
            }
            pendingMessages.length = 0;
          })
          .catch((err) => {
            ws.off('message', bufferHandler);
            console.error('[realtime] Error attaching WS client:', err);
            ws.close(1011, 'Internal server error');
          });
      });
    } catch (err) {
      console.error('[realtime] Upgrade error:', err);
      socket.write('HTTP/1.1 500 Internal Server Error\r\n\r\n');
      socket.destroy();
    }
  });

  return { server, wss, roomManager };
}
