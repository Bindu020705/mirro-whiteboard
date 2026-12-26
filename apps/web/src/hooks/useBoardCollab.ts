import { useEffect, useRef, useState, useCallback } from 'react';
import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import {
  getAllBoardObjects,
  getBoardDocMaps,
  writeObjectToDoc,
  updateObjectInDoc,
  deleteObjectFromDoc,
  type BoardObject,
  type PresenceState,
  type Role,
} from '@mirro/shared';
import { getStoredToken, getWsBaseUrl, refreshAccessToken } from '../lib/api';

const MSG_SYNC = 0;
const MSG_AWARENESS = 1;
const MSG_META = 2;
const MSG_AI_UPDATE = 3;

export type SyncStatus = 'connecting' | 'connected' | 'syncing' | 'reconnecting' | 'offline';

export interface LiveReaction {
  id: string;
  emoji: string;
  name: string;
  color: string;
  ts: number;
}

export interface RemoteViewport {
  x: number;
  y: number;
  scale: number;
  timestamp: number;
}

const COLORS = ['#5557D9', '#E11D48', '#059669', '#D97706', '#7C3AED', '#0284C7', '#DB2777'];

export interface UseBoardCollabOptions {
  boardId: string;
  user?: { id: string; name: string } | null;
  role: Role;
  shareToken?: string | null;
  onMetaMessage?: (msg: Record<string, unknown>) => void;
}

export function useBoardCollab({
  boardId,
  user,
  role,
  shareToken,
  onMetaMessage,
}: UseBoardCollabOptions) {
  const [objects, setObjects] = useState<BoardObject[]>([]);
  const [status, setStatus] = useState<SyncStatus>('connecting');
  const [participants, setParticipants] = useState<PresenceState[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [liveReactions, setLiveReactions] = useState<LiveReaction[]>([]);
  const [remoteViewports, setRemoteViewports] = useState<Record<string, RemoteViewport>>({});
  const seenReactionsRef = useRef<Set<string>>(new Set());

  const docRef = useRef<Y.Doc | null>(null);
  const awarenessRef = useRef<awarenessProtocol.Awareness | null>(null);
  const undoManagerRef = useRef<Y.UndoManager | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const onMetaRef = useRef(onMetaMessage);
  onMetaRef.current = onMetaMessage;

  useEffect(() => {
    if (!boardId) return;

    const doc = new Y.Doc();
    docRef.current = doc;
    const { objects: objectsMap } = getBoardDocMaps(doc);
    const awareness = new awarenessProtocol.Awareness(doc);
    awarenessRef.current = awareness;

    // Undo manager tracks local user edits and grouped AI operations!
    const undoManager = new Y.UndoManager(objectsMap, {
      trackedOrigins: new Set(['local']),
      captureTimeout: 500,
    });
    undoManagerRef.current = undoManager;

    const syncObjects = () => {
      setObjects(getAllBoardObjects(doc));
    };

    const updateUndoState = () => {
      setCanUndo(undoManager.undoStack.length > 0);
      setCanRedo(undoManager.redoStack.length > 0);
    };
    undoManager.on('stack-item-added', updateUndoState);
    undoManager.on('stack-item-popped', updateUndoState);

    // Track remote AI origin dynamically when server notifies of AI job applied
    const trackAiOrigin = (origin: string) => {
      if (typeof origin === 'string' && origin.startsWith('ai:')) {
        undoManager.trackedOrigins.add(origin);
      }
    };

    // Offline persistence in IndexedDB
    const idbProvider = new IndexeddbPersistence(`mirro-board-${boardId}`, doc);
    idbProvider.on('synced', () => {
      syncObjects();
    });

    const userColor =
      COLORS[
        Math.abs(
          (user?.id ?? 'guest')
            .split('')
            .reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 0)
        ) % COLORS.length
      ];

    awareness.setLocalStateField('user', {
      userId: user?.id ?? 'guest',
      name: user?.name ?? 'Guest',
      color: userColor,
      role,
      cursor: null,
      selection: [],
    } satisfies PresenceState);

    const updateParticipants = () => {
      const list: PresenceState[] = [];
      const newReactions: LiveReaction[] = [];
      const viewports: Record<string, RemoteViewport> = {};
      const now = Date.now();
      awareness.getStates().forEach((st) => {
        if (st.user) {
          const u = st.user as PresenceState;
          list.push(u);
          if (st.viewport) {
            viewports[u.userId] = st.viewport as RemoteViewport;
          }
        }
        const rx = st.reaction as LiveReaction | undefined;
        if (
          rx &&
          rx.id &&
          !seenReactionsRef.current.has(rx.id) &&
          now - rx.ts < 8_000
        ) {
          seenReactionsRef.current.add(rx.id);
          newReactions.push(rx);
        }
      });
      setParticipants(list);
      setRemoteViewports(viewports);
      if (newReactions.length > 0) {
        setLiveReactions((prev) => [...prev, ...newReactions].slice(-8));
        const ids = new Set(newReactions.map((r) => r.id));
        window.setTimeout(() => {
          setLiveReactions((prev) => prev.filter((r) => !ids.has(r.id)));
        }, 4_000);
      }
    };
    awareness.on('change', updateParticipants);
    updateParticipants();

    let destroyed = false;
    let reconnectTimer: number | null = null;
    let retryDelay = 800;
    let consecutiveFailures = 0;

    const sendRaw = (data: Uint8Array) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    };

    const onDocUpdate = (update: Uint8Array, origin: unknown) => {
      if (typeof origin === 'string') trackAiOrigin(origin);
      syncObjects();
      if (origin === 'ws-remote' || origin === 'idb' || (typeof origin === 'string' && origin.startsWith('ai:'))) {
        return;
      }
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MSG_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      sendRaw(encoding.toUint8Array(encoder));
    };
    doc.on('update', onDocUpdate);

    const onAwarenessUpdate = ({
      added,
      updated,
      removed,
    }: {
      added: number[];
      updated: number[];
      removed: number[];
    }) => {
      const changed = added.concat(updated, removed);
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MSG_AWARENESS);
      encoding.writeVarUint8Array(
        encoder,
        awarenessProtocol.encodeAwarenessUpdate(awareness, changed)
      );
      sendRaw(encoding.toUint8Array(encoder));
    };
    awareness.on('update', onAwarenessUpdate);

    const connect = () => {
      if (destroyed) return;
      if (!navigator.onLine) {
        setStatus('offline');
        return;
      }

      const token = getStoredToken();
      const params = new URLSearchParams();
      if (token) params.set('token', token);
      if (shareToken) params.set('share', shareToken);

      const url = `${getWsBaseUrl()}/boards/${encodeURIComponent(boardId)}?${params.toString()}`;
      setStatus((prev) => (prev === 'connected' ? 'syncing' : 'connecting'));

      if (wsRef.current) {
        const old = wsRef.current;
        wsRef.current = null;
        old.onclose = null;
        old.onerror = null;
        old.close();
      }
      const ws = new WebSocket(url);
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      ws.onopen = () => {
        retryDelay = 800;
        consecutiveFailures = 0;
        setErrorMsg(null);
        setStatus('syncing');

        // Send sync step 1 & push local pending offline edits
        const step1 = encoding.createEncoder();
        encoding.writeVarUint(step1, MSG_SYNC);
        syncProtocol.writeSyncStep1(step1, doc);
        ws.send(encoding.toUint8Array(step1));

        // Send local awareness
        const awEncoder = encoding.createEncoder();
        encoding.writeVarUint(awEncoder, MSG_AWARENESS);
        encoding.writeVarUint8Array(
          awEncoder,
          awarenessProtocol.encodeAwarenessUpdate(awareness, [doc.clientID])
        );
        ws.send(encoding.toUint8Array(awEncoder));

        setStatus('connected');
      };

      ws.onmessage = (event) => {
        try {
          const data = new Uint8Array(event.data as ArrayBuffer);
          const decoder = decoding.createDecoder(data);
          const messageType = decoding.readVarUint(decoder);

          if (messageType === MSG_SYNC) {
            const encoder = encoding.createEncoder();
            encoding.writeVarUint(encoder, MSG_SYNC);
            const syncType = decoding.readVarUint(decoder);

            if (syncType === syncProtocol.messageYjsSyncStep1) {
              syncProtocol.readSyncStep1(decoder, encoder, doc);
              if (encoding.length(encoder) > 1) {
                ws.send(encoding.toUint8Array(encoder));
              }
            } else if (
              syncType === syncProtocol.messageYjsSyncStep2 ||
              syncType === syncProtocol.messageYjsUpdate
            ) {
              const update = decoding.readVarUint8Array(decoder);
              Y.applyUpdate(doc, update, 'ws-remote');
            }
          } else if (messageType === MSG_AI_UPDATE) {
            const origin = decoding.readVarString(decoder);
            const update = decoding.readVarUint8Array(decoder);
            trackAiOrigin(origin);
            Y.applyUpdate(doc, update, origin);
          } else if (messageType === MSG_AWARENESS) {
            const update = decoding.readVarUint8Array(decoder);
            awarenessProtocol.applyAwarenessUpdate(awareness, update, 'ws-remote');
          } else if (messageType === MSG_META) {
            const raw = decoding.readVarString(decoder);
            const parsed = JSON.parse(raw) as Record<string, unknown>;
            if (parsed.type === 'error' && typeof parsed.message === 'string') {
              setErrorMsg(parsed.message);
            }
            onMetaRef.current?.(parsed);
          }
        } catch (err) {
          console.warn('[collab] Failed to process WS message:', err);
        }
      };

      ws.onclose = (ev) => {
        if (destroyed) return;
        consecutiveFailures += 1;
        setStatus(navigator.onLine ? 'reconnecting' : 'offline');
        const shouldRefresh =
          !shareToken &&
          (ev.code === 4401 ||
            ev.code === 4001 ||
            ev.code === 1008 ||
            consecutiveFailures === 1 ||
            consecutiveFailures % 3 === 0);

        reconnectTimer = window.setTimeout(() => {
          void (async () => {
            if (shouldRefresh && navigator.onLine) {
              await refreshAccessToken();
            }
            if (destroyed) return;
            retryDelay = Math.min(retryDelay * 1.4, 5_000);
            connect();
          })();
        }, retryDelay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    const handleOnline = () => {
      retryDelay = 800;
      setStatus('reconnecting');
      void refreshAccessToken().finally(() => {
        if (!destroyed) connect();
      });
    };
    const handleOffline = () => {
      setStatus('offline');
      wsRef.current?.close();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        const ws = wsRef.current;
        if (!ws || ws.readyState === WebSocket.CLOSED) {
          retryDelay = 800;
          connect();
        }
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    connect();

    return () => {
      destroyed = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      doc.off('update', onDocUpdate);
      awareness.off('update', onAwarenessUpdate);
      awareness.off('change', updateParticipants);
      wsRef.current?.close();
      wsRef.current = null;
      undoManager.destroy();
      awareness.destroy();
      void idbProvider.destroy();
      doc.destroy();
      docRef.current = null;
      awarenessRef.current = null;
    };
  }, [boardId, user?.id, user?.name, role, shareToken]);

  const createObject = useCallback((obj: BoardObject) => {
    const doc = docRef.current;
    if (!doc) return;
    writeObjectToDoc(doc, { ...obj, createdAt: Date.now(), updatedAt: Date.now() }, 'local');
  }, []);

  const updateObject = useCallback((id: string, patch: Partial<BoardObject>) => {
    const doc = docRef.current;
    if (!doc) return;
    updateObjectInDoc(doc, id, patch, 'local');
  }, []);

  const deleteObjects = useCallback((ids: string[]) => {
    const doc = docRef.current;
    if (!doc || ids.length === 0) return;
    doc.transact(() => {
      for (const id of ids) {
        deleteObjectFromDoc(doc, id, 'local');
      }
    }, 'local');
  }, []);

  const updateCursor = useCallback((cursor: { x: number; y: number } | null) => {
    const aw = awarenessRef.current;
    if (!aw) return;
    const current = (aw.getLocalState()?.user as PresenceState | undefined) ?? undefined;
    if (!current) return;
    aw.setLocalStateField('user', { ...current, cursor });
  }, []);

  const updateSelection = useCallback((selection: string[]) => {
    const aw = awarenessRef.current;
    if (!aw) return;
    const current = (aw.getLocalState()?.user as PresenceState | undefined) ?? undefined;
    if (!current) return;
    aw.setLocalStateField('user', { ...current, selection });
  }, []);

  const updateViewport = useCallback((viewport: Omit<RemoteViewport, 'timestamp'>) => {
    const aw = awarenessRef.current;
    if (!aw) return;
    if (!Number.isFinite(viewport.x) || !Number.isFinite(viewport.y) || !Number.isFinite(viewport.scale)) {
      return;
    }
    const clampedScale = Math.min(4, Math.max(0.15, viewport.scale));
    aw.setLocalStateField('viewport', {
      x: viewport.x,
      y: viewport.y,
      scale: clampedScale,
      timestamp: Date.now(),
    } satisfies RemoteViewport);
  }, []);

  const sendReaction = useCallback((emoji: string) => {
    const aw = awarenessRef.current;
    if (!aw) return;
    const current = aw.getLocalState()?.user as PresenceState | undefined;
    const rx: LiveReaction = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      emoji,
      name: current?.name ?? user?.name ?? 'Teammate',
      color: current?.color ?? '#5557D9',
      ts: Date.now(),
    };
    aw.setLocalStateField('reaction', rx);
  }, [user?.name]);

  const undo = useCallback(() => {
    undoManagerRef.current?.undo();
  }, []);

  const redo = useCallback(() => {
    undoManagerRef.current?.redo();
  }, []);

  const forceReconnect = useCallback(() => {
    wsRef.current?.close();
  }, []);

  return {
    objects,
    status,
    participants,
    canUndo,
    canRedo,
    errorMsg,
    liveReactions,
    remoteViewports,
    createObject,
    updateObject,
    deleteObjects,
    updateCursor,
    updateSelection,
    updateViewport,
    sendReaction,
    undo,
    redo,
    forceReconnect,
    clearError: () => setErrorMsg(null),
    localClientId: docRef.current?.clientID ?? null,
  };
}
