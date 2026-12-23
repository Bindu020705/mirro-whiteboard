import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:4000';

export interface TestUser {
  name: string;
  email: string;
  password: string;
}

export function uniqueUser(prefix = 'e2e'): TestUser {
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return {
    name: `${prefix} User ${stamp}`,
    email: `${prefix}.${stamp}@mirro.test`,
    password: 'Password123!',
  };
}

export async function registerViaApi(
  request: APIRequestContext,
  user: TestUser
): Promise<{ token: string; userId: string }> {
  const res = await request.post(`${API_URL}/api/auth/register`, {
    data: user,
  });
  expect(res.ok(), `Register failed: ${res.status()} ${await res.text()}`).toBeTruthy();
  const body = (await res.json()) as { token: string; user: { id: string } };
  return { token: body.token, userId: body.user.id };
}

export async function createWorkspaceAndBoard(
  request: APIRequestContext,
  token: string,
  workspaceName = 'E2E Workspace',
  boardTitle = 'E2E Board'
): Promise<{ workspaceId: string; boardId: string }> {
  const wsRes = await request.post(`${API_URL}/api/workspaces`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { name: workspaceName },
  });
  expect(wsRes.ok(), `Create workspace failed: ${wsRes.status()}`).toBeTruthy();
  const wsBody = (await wsRes.json()) as { workspace: { id: string } };
  const workspaceId = wsBody.workspace.id;

  const boardRes = await request.post(`${API_URL}/api/workspaces/${workspaceId}/boards`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { title: boardTitle, templateId: 'blank' },
  });
  expect(boardRes.ok(), `Create board failed: ${boardRes.status()}`).toBeTruthy();
  const boardBody = (await boardRes.json()) as { board: { id: string } };
  return { workspaceId, boardId: boardBody.board.id };
}

export async function loginInBrowser(page: Page, user: TestUser): Promise<void> {
  await page.goto('/auth');
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password').fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/dashboard');
}

export async function listBoardObjects(
  request: APIRequestContext,
  token: string,
  boardId: string
): Promise<Array<{ id: string; type: string; x: number; y: number; w: number; h: number; text?: string }>> {
  const res = await request.get(`${API_URL}/api/boards/${boardId}/objects`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(res.ok(), `List objects failed: ${res.status()}`).toBeTruthy();
  const body = (await res.json()) as {
    objects: Array<{ id: string; type: string; x: number; y: number; w: number; h: number; text?: string }>;
  };
  return body.objects;
}
