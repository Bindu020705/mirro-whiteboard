import * as Y from 'yjs';
import type { BoardObject } from './types.js';

export const BOARD_ROOT_KEY = 'board';
export const OBJECTS_MAP_KEY = 'objects';
export const METADATA_MAP_KEY = 'metadata';

export interface BoardDocMaps {
  root: Y.Map<unknown>;
  objects: Y.Map<Y.Map<unknown>>;
  metadata: Y.Map<unknown>;
}

export function getBoardDocMaps(doc: Y.Doc): BoardDocMaps {
  // Use top-level shared Y.Maps so concurrent initialization across offline peers
  // ALWAYS merges into the exact same CRDT map without LWW key overwrite.
  const objects = doc.getMap<Y.Map<unknown>>(OBJECTS_MAP_KEY);
  const metadata = doc.getMap<unknown>(METADATA_MAP_KEY);
  const root = doc.getMap<unknown>(BOARD_ROOT_KEY);
  if (!metadata.has('schemaVersion')) {
    metadata.set('schemaVersion', 1);
  }
  return { root, objects, metadata };
}

export function readBoardObject(yObj: Y.Map<unknown>): BoardObject {
  const obj: Record<string, unknown> = {};
  yObj.forEach((value, key) => {
    if (value instanceof Y.Text) {
      obj[key] = value.toString();
    } else if (value instanceof Y.Map) {
      const nested: Record<string, unknown> = {};
      value.forEach((nv, nk) => {
        nested[nk] = nv;
      });
      obj[key] = nested;
    } else if (value instanceof Y.Array) {
      obj[key] = value.toArray();
    } else {
      obj[key] = value;
    }
  });
  return obj as unknown as BoardObject;
}

export function getAllBoardObjects(doc: Y.Doc): BoardObject[] {
  const { objects } = getBoardDocMaps(doc);
  const result: BoardObject[] = [];
  objects.forEach((yObj, id) => {
    if (yObj instanceof Y.Map) {
      const parsed = readBoardObject(yObj);
      if (!parsed.id) parsed.id = id;
      result.push(parsed);
    }
  });
  return result.sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
}

export function getBoardObjectById(doc: Y.Doc, id: string): BoardObject | null {
  const { objects } = getBoardDocMaps(doc);
  const yObj = objects.get(id);
  if (!(yObj instanceof Y.Map)) return null;
  const parsed = readBoardObject(yObj);
  if (!parsed.id) parsed.id = id;
  return parsed;
}

export function writeObjectToDoc(
  doc: Y.Doc,
  obj: BoardObject,
  origin: string = 'local'
): void {
  doc.transact(() => {
    const { objects } = getBoardDocMaps(doc);
    const yObj = new Y.Map<unknown>();
    for (const [key, value] of Object.entries(obj)) {
      if (value !== undefined) {
        yObj.set(key, value);
      }
    }
    objects.set(obj.id, yObj);
  }, origin);
}

export function updateObjectInDoc(
  doc: Y.Doc,
  id: string,
  patch: Partial<BoardObject>,
  origin: string = 'local'
): BoardObject | null {
  let updated: BoardObject | null = null;
  doc.transact(() => {
    const { objects } = getBoardDocMaps(doc);
    const yObj = objects.get(id);
    if (!(yObj instanceof Y.Map)) {
      return;
    }
    for (const [key, value] of Object.entries(patch)) {
      if (key === 'id') continue;
      if (value === undefined) continue;
      if (key === 'style' && value && typeof value === 'object') {
        const existingStyle = (yObj.get('style') as Record<string, unknown> | undefined) ?? {};
        yObj.set('style', { ...existingStyle, ...value });
      } else {
        yObj.set(key, value);
      }
    }
    yObj.set('updatedAt', Date.now());
    updated = readBoardObject(yObj);
    if (!updated.id) updated.id = id;
  }, origin);
  return updated;
}

export function deleteObjectFromDoc(
  doc: Y.Doc,
  id: string,
  origin: string = 'local'
): boolean {
  let deleted = false;
  doc.transact(() => {
    const { objects } = getBoardDocMaps(doc);
    if (objects.has(id)) {
      objects.delete(id);
      deleted = true;
    }
  }, origin);
  return deleted;
}

export function applyBatchMutations(
  doc: Y.Doc,
  ops: {
    creates?: BoardObject[];
    updates?: Array<{ id: string; patch: Partial<BoardObject> }>;
    deletes?: string[];
  },
  origin: string = 'ai'
): void {
  doc.transact(() => {
    const { objects } = getBoardDocMaps(doc);
    if (ops.deletes) {
      for (const id of ops.deletes) {
        objects.delete(id);
      }
    }
    if (ops.updates) {
      for (const { id, patch } of ops.updates) {
        const yObj = objects.get(id);
        if (!(yObj instanceof Y.Map)) continue;
        for (const [key, value] of Object.entries(patch)) {
          if (key === 'id' || value === undefined) continue;
          if (key === 'style' && value && typeof value === 'object') {
            const existingStyle = (yObj.get('style') as Record<string, unknown> | undefined) ?? {};
            yObj.set('style', { ...existingStyle, ...value });
          } else {
            yObj.set(key, value);
          }
        }
        yObj.set('updatedAt', Date.now());
      }
    }
    if (ops.creates) {
      for (const obj of ops.creates) {
        const yObj = new Y.Map<unknown>();
        for (const [key, value] of Object.entries(obj)) {
          if (value !== undefined) {
            yObj.set(key, value);
          }
        }
        objects.set(obj.id, yObj);
      }
    }
  }, origin);
}

export function replaceAllBoardObjects(
  doc: Y.Doc,
  nextObjects: BoardObject[],
  origin: string = 'restore'
): void {
  doc.transact(() => {
    const { objects } = getBoardDocMaps(doc);
    const existingKeys: string[] = [];
    objects.forEach((_v, k) => existingKeys.push(k));
    for (const k of existingKeys) {
      objects.delete(k);
    }
    for (const obj of nextObjects) {
      const yObj = new Y.Map<unknown>();
      for (const [key, value] of Object.entries(obj)) {
        if (value !== undefined) {
          yObj.set(key, value);
        }
      }
      objects.set(obj.id, yObj);
    }
  }, origin);
}

export function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function base64ToUint8(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Safely converts a MongoDB Buffer, Uint8Array, or BSON Binary object (returned by Mongoose .lean())
 * into a Uint8Array suitable for Y.applyUpdate().
 */
export function bsonBinaryToUint8(raw: unknown): Uint8Array {
  if (!raw) return new Uint8Array();
  if (typeof Buffer !== 'undefined' && Buffer.isBuffer(raw)) return new Uint8Array(raw);
  if (raw instanceof Uint8Array) return raw;
  const bin = raw as { buffer?: Uint8Array; position?: number; value?: () => Uint8Array | Buffer };
  if (typeof bin.value === 'function') {
    return new Uint8Array(bin.value());
  }
  if (bin.buffer instanceof Uint8Array) {
    return bin.position != null ? bin.buffer.subarray(0, bin.position) : bin.buffer;
  }
  return new Uint8Array(raw as ArrayBufferLike);
}

export function toEvaluatorObject(obj: BoardObject) {
  return {
    id: obj.id,
    type: obj.type,
    x: obj.x,
    y: obj.y,
    w: obj.w,
    h: obj.h,
    text: obj.text ?? obj.title ?? '',
    style: obj.style,
    from: obj.from,
    to: obj.to,
    points: obj.points,
    zIndex: obj.zIndex,
    rotation: obj.rotation,
    parentId: obj.parentId,
    title: obj.title,
    updatedBy: obj.updatedBy,
    updatedAt: obj.updatedAt,
  };
}
