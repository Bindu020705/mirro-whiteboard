import { describe, it, expect } from 'vitest';
import * as Y from 'yjs';
import {
  hasPermission,
  canEditBoard,
  canCommentOnBoard,
  canManageBoard,
  highestRole,
  createObjectSchema,
  aiClusterOutputSchema,
  aiDiagramOutputSchema,
  aiSummaryOutputSchema,
  writeObjectToDoc,
  updateObjectInDoc,
  deleteObjectFromDoc,
  getAllBoardObjects,
  applyBatchMutations,
  replaceAllBoardObjects,
  BOARD_TEMPLATES,
} from './index.js';

describe('@mirro/shared permissions', () => {
  it('enforces exact role matrix', () => {
    expect(canManageBoard('owner')).toBe(true);
    expect(canManageBoard('editor')).toBe(false);
    expect(canManageBoard('commenter')).toBe(false);
    expect(canManageBoard('viewer')).toBe(false);

    expect(canEditBoard('owner')).toBe(true);
    expect(canEditBoard('editor')).toBe(true);
    expect(canEditBoard('commenter')).toBe(false);
    expect(canEditBoard('viewer')).toBe(false);

    expect(canCommentOnBoard('owner')).toBe(true);
    expect(canCommentOnBoard('editor')).toBe(true);
    expect(canCommentOnBoard('commenter')).toBe(true);
    expect(canCommentOnBoard('viewer')).toBe(false);

    expect(hasPermission('viewer', 'board:view')).toBe(true);
    expect(hasPermission('viewer', 'board:edit')).toBe(false);
    expect(hasPermission('editor', 'board:delete')).toBe(false);
    expect(hasPermission('owner', 'board:delete')).toBe(true);
  });

  it('picks highest role accurately', () => {
    expect(highestRole('viewer', 'commenter')).toBe('commenter');
    expect(highestRole('editor', 'owner', 'viewer')).toBe('owner');
    expect(highestRole(null, undefined)).toBeNull();
  });
});

describe('@mirro/shared schemas', () => {
  it('validates all 6 required object types', () => {
    for (const type of ['sticky', 'rect', 'ellipse', 'text', 'connector', 'frame']) {
      const parsed = createObjectSchema.safeParse({ type, x: 10, y: 20, w: 100, h: 80, text: 'hi' });
      expect(parsed.success).toBe(true);
    }
    const invalid = createObjectSchema.safeParse({ type: 'triangle', x: 0, y: 0 });
    expect(invalid.success).toBe(false);
  });

  it('validates AI structured outputs', () => {
    expect(
      aiClusterOutputSchema.safeParse({
        clusters: [{ label: 'Onboarding', noteIds: ['n1', 'n2'] }],
      }).success
    ).toBe(true);
    expect(aiClusterOutputSchema.safeParse({ clusters: [] }).success).toBe(false);

    expect(
      aiDiagramOutputSchema.safeParse({
        nodes: [{ tempId: 'a', type: 'rect', label: 'API', x: 0, y: 0, w: 150, h: 80 }],
        edges: [],
      }).success
    ).toBe(true);

    expect(
      aiSummaryOutputSchema.safeParse({
        overview: 'Summary text',
        themes: ['Performance'],
        decisions: ['Use Redis'],
        actionItems: [{ task: 'Add cache', priority: 'high' }],
        openQuestions: ['Which region?'],
      }).success
    ).toBe(true);
  });
});

describe('@mirro/shared Yjs CRDT helpers', () => {
  it('creates, updates, deletes, and merges concurrent edits without data loss', () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();

    writeObjectToDoc(docA, { id: 'o1', type: 'sticky', x: 10, y: 20, w: 200, h: 100, text: 'Alpha' });
    writeObjectToDoc(docB, { id: 'o2', type: 'rect', x: 50, y: 60, w: 150, h: 90, text: 'Beta' });

    const updateA = Y.encodeStateAsUpdate(docA);
    const updateB = Y.encodeStateAsUpdate(docB);
    Y.applyUpdate(docA, updateB);
    Y.applyUpdate(docB, updateA);

    expect(getAllBoardObjects(docA).map((o) => o.id).sort()).toEqual(['o1', 'o2']);
    expect(getAllBoardObjects(docB).map((o) => o.id).sort()).toEqual(['o1', 'o2']);

    updateObjectInDoc(docA, 'o1', { text: 'Alpha Updated', x: 100 });
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));
    const o1InB = getAllBoardObjects(docB).find((o) => o.id === 'o1');
    expect(o1InB?.text).toBe('Alpha Updated');
    expect(o1InB?.x).toBe(100);

    // Undoable AI batch mutation
    const docC = new Y.Doc();
    const um = new Y.UndoManager(docC.getMap('objects'), { trackedOrigins: new Set(['ai:job1']) });
    writeObjectToDoc(docC, { id: 's1', type: 'sticky', x: 0, y: 0, w: 100, h: 100, text: 'Keep' }, 'user');
    applyBatchMutations(
      docC,
      {
        creates: [
          { id: 'ai-1', type: 'frame', x: 0, y: 0, w: 400, h: 300, title: 'Cluster 1' },
          { id: 'ai-2', type: 'rect', x: 20, y: 20, w: 120, h: 80, text: 'Node A' },
        ],
      },
      'ai:job1'
    );
    expect(getAllBoardObjects(docC).length).toBe(3);
    um.undo();
    expect(getAllBoardObjects(docC).map((o) => o.id)).toEqual(['s1']);

    // Delete & replace
    expect(deleteObjectFromDoc(docC, 's1')).toBe(true);
    expect(getAllBoardObjects(docC).length).toBe(0);
    replaceAllBoardObjects(docC, [{ id: 'r1', type: 'ellipse', x: 1, y: 2, w: 30, h: 40 }]);
    expect(getAllBoardObjects(docC).map((o) => o.id)).toEqual(['r1']);
  });

  it('includes all required starter templates', () => {
    const ids = BOARD_TEMPLATES.map((t) => t.id);
    expect(ids).toContain('blank');
    expect(ids).toContain('brainstorming');
    expect(ids).toContain('retrospective');
    expect(ids).toContain('user_journey');
    expect(ids).toContain('system_design');
  });
});
