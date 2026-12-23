import { describe, it, expect } from 'vitest';
import * as Y from 'yjs';
import {
  applyBatchMutations,
  getAllBoardObjects,
  writeObjectToDoc,
  type BoardObject,
} from '@mirro/shared';
import {
  buildClusterMutations,
  buildDiagramMutations,
  buildSummaryCardMutation,
} from './processors.js';
import { callLLMForJSON } from './llm.js';

describe('@mirro/worker AI processors', () => {
  it('builds editable cluster frames and repositions stickies into an undoable Yjs transaction', () => {
    const stickies: BoardObject[] = [
      { id: 's1', type: 'sticky', x: 50, y: 50, w: 200, h: 140, text: 'Fast login' },
      { id: 's2', type: 'sticky', x: 300, y: 50, w: 200, h: 140, text: 'SSO support' },
      { id: 's3', type: 'sticky', x: 50, y: 250, w: 200, h: 140, text: 'Dark mode' },
    ];

    const { creates, updates } = buildClusterMutations(
      {
        clusters: [
          { label: 'Authentication', noteIds: ['s1', 's2'] },
          { label: 'UI Polish', noteIds: ['s3'] },
        ],
      },
      stickies,
      'job123',
      'user1'
    );

    expect(creates).toHaveLength(2);
    expect(creates.every((c) => c.type === 'frame')).toBe(true);
    expect(updates).toHaveLength(3);

    const doc = new Y.Doc();
    for (const s of stickies) writeObjectToDoc(doc, s, 'user');
    const um = new Y.UndoManager(doc.getMap('objects'), { trackedOrigins: new Set(['ai:job123']) });

    applyBatchMutations(doc, { creates, updates }, 'ai:job123');
    expect(getAllBoardObjects(doc)).toHaveLength(5);

    um.undo();
    expect(getAllBoardObjects(doc)).toHaveLength(3);
  });

  it('builds editable diagram nodes and attached connectors', () => {
    const objects = buildDiagramMutations(
      {
        title: 'URL Shortener',
        nodes: [
          { tempId: 'gw', type: 'rect', label: 'API Gateway', x: 0, y: 0, w: 180, h: 80 },
          { tempId: 'app', type: 'rect', label: 'App Server', x: 260, y: 0, w: 180, h: 80 },
          { tempId: 'db', type: 'ellipse', label: 'Database', x: 520, y: 0, w: 160, h: 80 },
        ],
        edges: [
          { fromTempId: 'gw', toTempId: 'app', label: 'HTTP' },
          { fromTempId: 'app', toTempId: 'db', label: 'SQL' },
        ],
      },
      100,
      100,
      'job456',
      'user1'
    );

    expect(objects).toHaveLength(5);
    const connectors = objects.filter((o) => o.type === 'connector');
    expect(connectors).toHaveLength(2);
    expect(connectors[0].from?.objectId).toBeTruthy();
    expect(connectors[0].to?.objectId).toBeTruthy();
  });

  it('builds summary card object from structured summary', () => {
    const creates = buildSummaryCardMutation(
      {
        overview: 'Team agreed on caching strategy.',
        themes: ['Performance'],
        decisions: ['Use Redis'],
        actionItems: [{ task: 'Deploy Redis cluster', owner: 'Alex', priority: 'high' }],
        openQuestions: ['TTL duration?'],
      },
      500,
      100,
      'job789',
      'user1'
    );
    expect(creates).toHaveLength(1);
    expect(creates[0].text).toContain('Use Redis');
    expect(creates[0].text).toContain('Deploy Redis cluster');
  });

  it('refuses to fake AI responses when AI_API_KEY is missing', async () => {
    await expect(
      callLLMForJSON({ systemPrompt: 'test', userPrompt: 'test' })
    ).rejects.toThrow(/AI_API_KEY is not configured/);
  });
});
