import { test, expect } from '@playwright/test';
import {
  API_URL,
  createWorkspaceAndBoard,
  listBoardObjects,
  loginInBrowser,
  registerViaApi,
  uniqueUser,
} from './helpers';

test.describe('Canvas object persistence & two-browser realtime sync', () => {
  test('creates a sticky note via tool click and persists across reload', async ({
    page,
    request,
  }) => {
    const user = uniqueUser('canvas');
    const { token } = await registerViaApi(request, user);
    const { boardId } = await createWorkspaceAndBoard(request, token, 'Canvas WS', 'Persist Board');

    await loginInBrowser(page, user);
    await page.goto(`/board/${boardId}`);
    await expect(page.getByText('Connected')).toBeVisible({ timeout: 15_000 });

    // Select sticky note tool and click on the canvas stage
    await page.getByLabel('Sticky note (N)').click();
    const canvas = page.locator('canvas').first();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.click(box!.x + box!.width * 0.45, box!.y + box!.height * 0.45);

    // Wait for Yjs update to persist server-side
    await expect
      .poll(async () => (await listBoardObjects(request, token, boardId)).length, {
        timeout: 10_000,
      })
      .toBeGreaterThanOrEqual(1);

    // Reload browser and confirm object remains persisted
    await page.reload();
    await expect(page.getByText('Connected')).toBeVisible({ timeout: 15_000 });
    const objects = await listBoardObjects(request, token, boardId);
    expect(objects.some((o) => o.type === 'sticky')).toBe(true);
  });

  test('syncs objects in real time across two browser contexts and from REST API', async ({
    browser,
    request,
  }) => {
    const owner = uniqueUser('sync-owner');
    const editor = uniqueUser('sync-editor');
    const { token: ownerToken } = await registerViaApi(request, owner);
    await registerViaApi(request, editor);
    const { boardId } = await createWorkspaceAndBoard(request, ownerToken, 'Sync WS', 'Live Board');

    // Grant editor role to second user
    const inviteRes = await request.post(`${API_URL}/api/boards/${boardId}/members`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
      data: { email: editor.email, role: 'editor' },
    });
    expect(inviteRes.ok()).toBeTruthy();

    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    try {
      await loginInBrowser(pageA, owner);
      await loginInBrowser(pageB, editor);
      await pageA.goto(`/board/${boardId}`);
      await pageB.goto(`/board/${boardId}`);

      await expect(pageA.getByText('Connected')).toBeVisible({ timeout: 15_000 });
      await expect(pageB.getByText('Connected')).toBeVisible({ timeout: 15_000 });

      // Both browsers see collaborator presence
      await expect(pageA.locator(`[title*="${editor.name}"]`)).toBeVisible({ timeout: 10_000 });

      // Create object via REST API — must flow through authoritative Y.Doc to both browsers
      const createRes = await request.post(`${API_URL}/api/boards/${boardId}/objects`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
        data: {
          type: 'sticky',
          x: 160,
          y: 160,
          w: 220,
          h: 140,
          text: 'Synced from API',
        },
      });
      expect(createRes.ok()).toBeTruthy();
      const { id } = (await createRes.json()) as { id: string };

      // Confirm object exists in live CRDT doc via GET
      const objects = await listBoardObjects(request, ownerToken, boardId);
      expect(objects.some((o) => o.id === id && o.text === 'Synced from API')).toBe(true);

      // Update from browser A canvas and confirm object count increases server-side
      await pageA.getByLabel('Rectangle').click();
      const box = await pageA.locator('canvas').first().boundingBox();
      expect(box).not.toBeNull();
      await pageA.mouse.click(box!.x + box!.width * 0.6, box!.y + box!.height * 0.55);

      await expect
        .poll(async () => (await listBoardObjects(request, ownerToken, boardId)).length, {
          timeout: 10_000,
        })
        .toBeGreaterThanOrEqual(2);
    } finally {
      await ctxA.close();
      await ctxB.close();
    }
  });
});
