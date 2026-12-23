import { test, expect } from '@playwright/test';
import {
  API_URL,
  createWorkspaceAndBoard,
  loginInBrowser,
  registerViaApi,
  uniqueUser,
} from './helpers';

test.describe('Comments, @mentions, replies, and role permissions', () => {
  test('creates a comment, replies to it, and delivers notifications', async ({
    page,
    request,
  }) => {
    const owner = uniqueUser('comment-owner');
    const teammate = uniqueUser('comment-mate');
    const { token: ownerToken } = await registerViaApi(request, owner);
    const { token: mateToken, userId: mateId } = await registerViaApi(request, teammate);
    const { boardId } = await createWorkspaceAndBoard(request, ownerToken, 'Comment WS', 'Review');

    // Invite teammate as commenter
    const inviteRes = await request.post(`${API_URL}/api/boards/${boardId}/members`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
      data: { email: teammate.email, role: 'commenter' },
    });
    expect(inviteRes.ok()).toBeTruthy();

    // Owner creates a comment with an @mention of teammate
    const commentRes = await request.post(`${API_URL}/api/boards/${boardId}/comments`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
      data: {
        body: `@${teammate.name} please review this layout`,
        mentions: [mateId],
      },
    });
    expect(commentRes.ok()).toBeTruthy();
    const { comment } = (await commentRes.json()) as { comment: { id: string } };

    // Teammate should have a mention notification
    const mateNotifsRes = await request.get(`${API_URL}/api/notifications`, {
      headers: { Authorization: `Bearer ${mateToken}` },
    });
    expect(mateNotifsRes.ok()).toBeTruthy();
    const mateNotifs = (await mateNotifsRes.json()) as {
      notifications: Array<{ type: string; boardId?: string }>;
    };
    expect(mateNotifs.notifications.some((n) => n.type === 'mention' && n.boardId === boardId)).toBe(
      true
    );

    // Teammate replies to owner's comment — owner should receive a reply notification
    const replyRes = await request.post(`${API_URL}/api/boards/${boardId}/comments`, {
      headers: { Authorization: `Bearer ${mateToken}` },
      data: {
        parentId: comment.id,
        body: 'Looks great to me!',
      },
    });
    expect(replyRes.ok()).toBeTruthy();

    const ownerNotifsRes = await request.get(`${API_URL}/api/notifications`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    expect(ownerNotifsRes.ok()).toBeTruthy();
    const ownerNotifs = (await ownerNotifsRes.json()) as {
      notifications: Array<{ type: string; boardId?: string }>;
    };
    expect(ownerNotifs.notifications.some((n) => n.type === 'comment' && n.boardId === boardId)).toBe(
      true
    );

    // Verify comment renders in the Comments panel UI
    await loginInBrowser(page, owner);
    await page.goto(`/board/${boardId}`);
    await page.getByLabel('Comments').click();
    await expect(page.getByText('Looks great to me!')).toBeVisible();
  });

  test('enforces owner / editor / commenter / viewer permissions server-side', async ({
    request,
  }) => {
    const evalRes = await request.post(`${API_URL}/api/eval/session`);
    test.skip(
      evalRes.status() === 403 || evalRes.status() === 404,
      'ENABLE_EVAL_ENDPOINTS is not enabled on the target API server.'
    );
    expect(evalRes.ok()).toBeTruthy();
    const session = (await evalRes.json()) as {
      board_id: string;
      owner_token: string;
      editor_token: string;
      commenter_token: string;
      viewer_token: string;
    };

    // Owner and editor can create objects
    const ownerCreate = await request.post(`${API_URL}/api/boards/${session.board_id}/objects`, {
      headers: { Authorization: `Bearer ${session.owner_token}` },
      data: { type: 'sticky', x: 50, y: 50, w: 180, h: 120, text: 'Owner sticky' },
    });
    expect(ownerCreate.status()).toBe(201);
    const { id } = (await ownerCreate.json()) as { id: string };

    const editorPatch = await request.patch(
      `${API_URL}/api/boards/${session.board_id}/objects/${id}`,
      {
        headers: { Authorization: `Bearer ${session.editor_token}` },
        data: { text: 'Editor updated' },
      }
    );
    expect(editorPatch.ok()).toBeTruthy();

    // Commenter and viewer CANNOT edit objects (403)
    const commenterCreate = await request.post(`${API_URL}/api/boards/${session.board_id}/objects`, {
      headers: { Authorization: `Bearer ${session.commenter_token}` },
      data: { type: 'sticky', x: 100, y: 100, w: 180, h: 120, text: 'Blocked' },
    });
    expect(commenterCreate.status()).toBe(403);

    const viewerPatch = await request.patch(
      `${API_URL}/api/boards/${session.board_id}/objects/${id}`,
      {
        headers: { Authorization: `Bearer ${session.viewer_token}` },
        data: { text: 'Blocked' },
      }
    );
    expect(viewerPatch.status()).toBe(403);

    // Commenter CAN comment; viewer CANNOT comment (403)
    const commenterComment = await request.post(
      `${API_URL}/api/boards/${session.board_id}/comments`,
      {
        headers: { Authorization: `Bearer ${session.commenter_token}` },
        data: { body: 'Commenter feedback' },
      }
    );
    expect(commenterComment.status()).toBe(201);

    const viewerComment = await request.post(
      `${API_URL}/api/boards/${session.board_id}/comments`,
      {
        headers: { Authorization: `Bearer ${session.viewer_token}` },
        data: { body: 'Blocked comment' },
      }
    );
    expect(viewerComment.status()).toBe(403);
  });

  test('owner can remove a board member via DELETE /api/boards/:boardId/members/:userId', async ({
    request,
  }) => {
    const owner = uniqueUser('remove-owner');
    const member = uniqueUser('remove-member');
    const { token: ownerToken } = await registerViaApi(request, owner);
    const { token: memberToken, userId: memberId } = await registerViaApi(request, member);
    const { boardId } = await createWorkspaceAndBoard(request, ownerToken, 'RBAC WS', 'Removal');

    const inviteRes = await request.post(`${API_URL}/api/boards/${boardId}/members`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
      data: { email: member.email, role: 'editor' },
    });
    expect(inviteRes.ok()).toBeTruthy();

    const delRes = await request.delete(`${API_URL}/api/boards/${boardId}/members/${memberId}`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    expect(delRes.ok()).toBeTruthy();

    const deniedRes = await request.get(`${API_URL}/api/boards/${boardId}/objects`, {
      headers: { Authorization: `Bearer ${memberToken}` },
    });
    expect([403, 404]).toContain(deniedRes.status());
  });
});
