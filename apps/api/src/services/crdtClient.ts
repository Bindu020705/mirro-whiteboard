import type { BoardObject, BoardVersionDTO } from '@mirro/shared';
import { config } from '../config.js';
import { HttpError } from '../utils/errors.js';

function getHeaders() {
  return {
    'Content-Type': 'application/json',
    'x-internal-secret': config.internalSecret,
  };
}

function getBaseUrl() {
  return config.realtimeInternalUrl.replace(/\/$/, '');
}

async function requestRealtime<T>(path: string, init: RequestInit = {}): Promise<T> {
  const url = `${getBaseUrl()}${path}`;
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        ...getHeaders(),
        ...(init.headers ?? {}),
      },
    });
  } catch (err) {
    throw new HttpError(
      503,
      `Realtime CRDT service is unavailable: ${(err as Error).message}`,
      'REALTIME_UNAVAILABLE'
    );
  }

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new HttpError(
      res.status,
      typeof data.error === 'string' ? data.error : 'Realtime CRDT operation failed',
      'CRDT_ERROR'
    );
  }
  return data as T;
}

export const crdtClient = {
  async getObjects(boardId: string): Promise<BoardObject[]> {
    const data = await requestRealtime<{ objects: BoardObject[] }>(
      `/internal/boards/${encodeURIComponent(boardId)}/objects`
    );
    return data.objects;
  },

  async createObject(
    boardId: string,
    payload: Partial<BoardObject> & { origin?: string }
  ): Promise<{ id: string; object: BoardObject }> {
    return requestRealtime<{ id: string; object: BoardObject }>(
      `/internal/boards/${encodeURIComponent(boardId)}/objects`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async updateObject(
    boardId: string,
    objectId: string,
    patch: Partial<BoardObject> & { origin?: string }
  ): Promise<{ object: BoardObject }> {
    return requestRealtime<{ object: BoardObject }>(
      `/internal/boards/${encodeURIComponent(boardId)}/objects/${encodeURIComponent(objectId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
  },

  async deleteObject(boardId: string, objectId: string): Promise<{ deleted: boolean; id: string }> {
    return requestRealtime<{ deleted: boolean; id: string }>(
      `/internal/boards/${encodeURIComponent(boardId)}/objects/${encodeURIComponent(objectId)}`,
      { method: 'DELETE' }
    );
  },

  async batchMutate(
    boardId: string,
    ops: {
      creates?: BoardObject[];
      updates?: Array<{ id: string; patch: Partial<BoardObject> }>;
      deletes?: string[];
      origin?: string;
    }
  ): Promise<{ ok: boolean; objectCount: number }> {
    return requestRealtime<{ ok: boolean; objectCount: number }>(
      `/internal/boards/${encodeURIComponent(boardId)}/batch-mutate`,
      {
        method: 'POST',
        body: JSON.stringify(ops),
      }
    );
  },

  async createVersion(
    boardId: string,
    opts: { label?: string; createdBy?: string; createdByName?: string; isNamed?: boolean }
  ): Promise<BoardVersionDTO> {
    const data = await requestRealtime<{ version: BoardVersionDTO }>(
      `/internal/boards/${encodeURIComponent(boardId)}/versions`,
      {
        method: 'POST',
        body: JSON.stringify(opts),
      }
    );
    return data.version;
  },

  async restoreVersion(
    boardId: string,
    versionId: string,
    restoredBy?: string,
    restoredByName?: string
  ): Promise<{ ok: boolean; objectCount: number; objects: BoardObject[] }> {
    return requestRealtime<{ ok: boolean; objectCount: number; objects: BoardObject[] }>(
      `/internal/boards/${encodeURIComponent(boardId)}/restore`,
      {
        method: 'POST',
        body: JSON.stringify({ versionId, restoredBy, restoredByName }),
      }
    );
  },

  async broadcastMeta(boardId: string, payload: Record<string, unknown>): Promise<void> {
    await requestRealtime(`/internal/boards/${encodeURIComponent(boardId)}/broadcast`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }).catch(() => {});
  },

  async deleteBoardData(boardId: string): Promise<void> {
    await requestRealtime(`/internal/boards/${encodeURIComponent(boardId)}`, {
      method: 'DELETE',
    }).catch(() => {});
  },

  async health(): Promise<{ ok: boolean; details?: Record<string, unknown> }> {
    try {
      const res = await fetch(`${getBaseUrl()}/health`, {
        signal: AbortSignal.timeout(2000),
      });
      const details = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      return { ok: res.ok, details };
    } catch (err) {
      return { ok: false, details: { error: (err as Error).message } };
    }
  },
};
