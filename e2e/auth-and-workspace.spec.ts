import { test, expect } from '@playwright/test';
import { uniqueUser } from './helpers';

test.describe('Authentication, workspaces, and board creation', () => {
  test('registers a user, lands on dashboard, and signs out', async ({ page }) => {
    const user = uniqueUser('auth');

    await page.goto('/auth');
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();

    await page.getByRole('button', { name: 'Create one' }).click();
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();

    await page.getByLabel('Full name').fill(user.name);
    await page.getByLabel('Email address').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Create account' }).click();

    await page.waitForURL('**/dashboard');
    await expect(page.getByText('Mirro').first()).toBeVisible();

    // Verify sign-out redirects back to /auth
    const logoutBtn = page.getByRole('button', { name: /log out|sign out/i });
    await expect(logoutBtn).toBeVisible();
    await logoutBtn.click();
    await page.waitForURL('**/auth');
  });

  test('creates a workspace and a board via API and opens it in browser', async ({
    page,
    request,
  }) => {
    const user = uniqueUser('ws');
    const regRes = await request.post(`${process.env.E2E_API_URL ?? 'http://localhost:4000'}/api/auth/register`, {
      data: user,
    });
    expect(regRes.ok()).toBeTruthy();
    const { token } = (await regRes.json()) as { token: string };

    const wsRes = await request.post(`${process.env.E2E_API_URL ?? 'http://localhost:4000'}/api/workspaces`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { name: 'Design Team' },
    });
    expect(wsRes.ok()).toBeTruthy();
    const { workspace } = (await wsRes.json()) as { workspace: { id: string } };

    const boardRes = await request.post(
      `${process.env.E2E_API_URL ?? 'http://localhost:4000'}/api/workspaces/${workspace.id}/boards`,
      {
        headers: { Authorization: `Bearer ${token}` },
        data: { title: 'Sprint Retro', templateId: 'blank' },
      }
    );
    expect(boardRes.ok()).toBeTruthy();
    const { board } = (await boardRes.json()) as { board: { id: string; title: string } };

    await page.goto('/auth');
    await page.getByLabel('Email address').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/dashboard');

    await page.goto(`/board/${board.id}`);
    await expect(page.getByLabel('Board title')).toHaveValue('Sprint Retro');
    await expect(page.getByText('Connected')).toBeVisible({ timeout: 15_000 });
  });
});
