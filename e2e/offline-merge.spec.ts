import { test, expect } from '@playwright/test';
import {
  createWorkspaceAndBoard,
  listBoardObjects,
  loginInBrowser,
  registerViaApi,
  uniqueUser,
} from './helpers';

test.describe('Offline editing & reconnect merge', () => {
  test('saves edits locally while offline and merges them when back online', async ({
    page,
    context,
    request,
  }) => {
    const user = uniqueUser('offline');
    const { token } = await registerViaApi(request, user);
    const { boardId } = await createWorkspaceAndBoard(request, token, 'Offline WS', 'Merge Board');

    await loginInBrowser(page, user);
    await page.goto(`/board/${boardId}`);
    await expect(page.getByText('Connected')).toBeVisible({ timeout: 15_000 });

    const beforeCount = (await listBoardObjects(request, token, boardId)).length;

    // Simulate network drop
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));

    // Add a sticky note while offline (persisted in IndexedDB via y-indexeddb)
    await page.getByLabel('Sticky note (N)').click();
    const box = await page.locator('canvas').first().boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.click(box!.x + box!.width * 0.5, box!.y + box!.height * 0.5);

    // Server should not yet have the offline edit
    const offlineCount = (await listBoardObjects(request, token, boardId)).length;
    expect(offlineCount).toBe(beforeCount);

    // Restore connectivity and wait for CRDT merge
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.getByText('Connected')).toBeVisible({ timeout: 20_000 });

    await expect
      .poll(async () => (await listBoardObjects(request, token, boardId)).length, {
        timeout: 15_000,
      })
      .toBeGreaterThanOrEqual(beforeCount + 1);
  });
});
