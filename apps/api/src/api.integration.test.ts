import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createRealtimeServer } from '@mirro/realtime/src/server.js';
import { config } from './config.js';
import { createApp } from './app.js';

describe('@mirro/api full integration & evaluator contract', () => {
  let mongod: MongoMemoryServer;
  let rtServer: import('node:http').Server;
  let rtRoomManager: import('@mirro/realtime/src/roomManager.js').RoomManager;
  let app: import('express').Express;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();
    await mongoose.connect(uri);

    const rt = createRealtimeServer();
    rtServer = rt.server;
    rtRoomManager = rt.roomManager;
    await new Promise<void>((resolve) => rtServer.listen(0, resolve));
    const rtPort = (rtServer.address() as { port: number }).port;

    config.realtimeInternalUrl = `http://127.0.0.1:${rtPort}`;
    config.enableEvalEndpoints = true;
    config.aiApiKey = '';
    config.env = 'test';

    app = createApp();
  }, 60_000);

  afterAll(async () => {
    await rtRoomManager?.close();
    rtServer?.close();
    await mongoose.disconnect();
    await mongod?.stop();
  });

  it('handles auth lifecycle: register, duplicate email, login, invalid password, me, logout revocation', async () => {
    const reg = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Alice Tester', email: 'alice@example.com', password: 'password123' });
    expect(reg.status).toBe(201);
    expect(reg.body.token).toBeTruthy();
    expect(reg.body.user.passwordHash).toBeUndefined();

    const dup = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Alice Two', email: 'alice@example.com', password: 'password123' });
    expect(dup.status).toBe(409);

    const badLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: 'wrongpassword' });
    expect(badLogin.status).toBe(401);

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: 'password123' });
    expect(login.status).toBe(200);
    const token = login.body.token as string;

    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('alice@example.com');

    // Logout revokes token
    const logout = await request(app).post('/api/auth/logout').set('Authorization', `Bearer ${token}`);
    expect(logout.status).toBe(200);

    const afterLogout = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(afterLogout.status).toBe(401);
  });

  it('enforces exact evaluator API contract and all four role permissions', async () => {
    const sessionRes = await request(app).post('/api/eval/session').send();
    expect(sessionRes.status).toBe(201);

    const { board_id, owner_token, editor_token, commenter_token, viewer_token } = sessionRes.body;
    expect(board_id).toBeTruthy();
    expect(owner_token).toBeTruthy();
    expect(editor_token).toBeTruthy();
    expect(commenter_token).toBeTruthy();
    expect(viewer_token).toBeTruthy();

    // Unauthenticated rejected
    expect((await request(app).get(`/api/boards/${board_id}/objects`)).status).toBe(401);

    // Owner creates sticky note
    const createRes = await request(app)
      .post(`/api/boards/${board_id}/objects`)
      .set('Authorization', `Bearer ${owner_token}`)
      .send({ type: 'sticky', x: 100, y: 150, w: 200, h: 100, text: 'Improve login' });
    expect(createRes.status).toBe(201);
    const objectId = createRes.body.id as string;
    expect(objectId).toBeTruthy();

    // Editor can update object
    const patchRes = await request(app)
      .patch(`/api/boards/${board_id}/objects/${objectId}`)
      .set('Authorization', `Bearer ${editor_token}`)
      .send({ text: 'Improve login flow', x: 250 });
    expect(patchRes.status).toBe(200);

    // Commenter CANNOT create/update/delete objects
    expect(
      (
        await request(app)
          .post(`/api/boards/${board_id}/objects`)
          .set('Authorization', `Bearer ${commenter_token}`)
          .send({ type: 'rect', x: 0, y: 0, w: 100, h: 100 })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/boards/${board_id}/objects/${objectId}`)
          .set('Authorization', `Bearer ${commenter_token}`)
          .send({ text: 'hacked' })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/boards/${board_id}/objects/${objectId}`)
          .set('Authorization', `Bearer ${commenter_token}`)
      ).status
    ).toBe(403);

    // Commenter CAN comment
    const commentRes = await request(app)
      .post(`/api/boards/${board_id}/comments`)
      .set('Authorization', `Bearer ${commenter_token}`)
      .send({ objectId, body: 'Looks great!' });
    expect(commentRes.status).toBe(201);

    // Viewer CANNOT comment or edit, CAN view
    expect(
      (
        await request(app)
          .post(`/api/boards/${board_id}/comments`)
          .set('Authorization', `Bearer ${viewer_token}`)
          .send({ objectId, body: 'nope' })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/boards/${board_id}/objects`)
          .set('Authorization', `Bearer ${viewer_token}`)
          .send({ type: 'text', x: 0, y: 0, w: 100, h: 40, text: 'nope' })
      ).status
    ).toBe(403);

    const listRes = await request(app)
      .get(`/api/boards/${board_id}/objects`)
      .set('Authorization', `Bearer ${viewer_token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.objects).toHaveLength(1);
    expect(listRes.body.objects[0]).toMatchObject({
      id: objectId,
      type: 'sticky',
      x: 250,
      y: 150,
      text: 'Improve login flow',
    });

    // Version save & restore via CRDT
    const verRes = await request(app)
      .post(`/api/boards/${board_id}/versions`)
      .set('Authorization', `Bearer ${owner_token}`)
      .send({ label: 'Initial state' });
    expect(verRes.status).toBe(201);
    const versionId = verRes.body.version.id as string;

    // Preview version against real MongoDB BSON Binary (regression test)
    const previewRes = await request(app)
      .get(`/api/boards/${board_id}/versions/${versionId}/preview`)
      .set('Authorization', `Bearer ${viewer_token}`);
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.objects).toHaveLength(1);
    expect(previewRes.body.objects[0]).toMatchObject({
      id: objectId,
      text: 'Improve login flow',
    });

    // Invalid versionId / commentId return 400 (not 500)
    expect(
      (
        await request(app)
          .get(`/api/boards/${board_id}/versions/not-an-id/preview`)
          .set('Authorization', `Bearer ${viewer_token}`)
      ).status
    ).toBe(400);
    expect(
      (
        await request(app)
          .delete(`/api/boards/${board_id}/comments/not-an-id`)
          .set('Authorization', `Bearer ${owner_token}`)
      ).status
    ).toBe(400);

    // Reply comment notifies parent comment author
    const replyRes = await request(app)
      .post(`/api/boards/${board_id}/comments`)
      .set('Authorization', `Bearer ${owner_token}`)
      .send({ objectId, parentId: commentRes.body.comment.id, body: 'Thanks for reviewing!' });
    expect(replyRes.status).toBe(201);
    const commenterNotifs = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${commenter_token}`);
    expect(commenterNotifs.status).toBe(200);
    expect(
      commenterNotifs.body.notifications.some(
        (n: { type: string; commentId?: string }) =>
          n.type === 'comment' && n.commentId === replyRes.body.comment.id
      )
    ).toBe(true);

    // Delete object then restore version
    const delRes = await request(app)
      .delete(`/api/boards/${board_id}/objects/${objectId}`)
      .set('Authorization', `Bearer ${owner_token}`);
    expect(delRes.status).toBe(200);

    const emptyList = await request(app)
      .get(`/api/boards/${board_id}/objects`)
      .set('Authorization', `Bearer ${viewer_token}`);
    expect(emptyList.body.objects).toHaveLength(0);

    const restoreRes = await request(app)
      .post(`/api/boards/${board_id}/versions/${versionId}/restore`)
      .set('Authorization', `Bearer ${owner_token}`);
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.objectCount).toBe(1);

    // AI endpoint fails honestly when AI_API_KEY is missing
    const aiRes = await request(app)
      .post(`/api/boards/${board_id}/ai-jobs`)
      .set('Authorization', `Bearer ${owner_token}`)
      .send({ type: 'board_summary' });
    expect(aiRes.status).toBe(503);
    expect(aiRes.body.code).toBe('AI_NOT_CONFIGURED');
  });

  it('isolates private workspaces and supports share link lifecycle', async () => {
    const userA = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Owner A', email: 'ownera@example.com', password: 'password123' });
    const userB = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Outsider B', email: 'outsiderb@example.com', password: 'password123' });

    const wsA = userA.body.defaultWorkspaceId as string;
    const boardRes = await request(app)
      .post(`/api/workspaces/${wsA}/boards`)
      .set('Authorization', `Bearer ${userA.body.token}`)
      .send({ title: 'Secret Strategy', templateId: 'brainstorming' });
    expect(boardRes.status).toBe(201);
    const boardId = boardRes.body.board.id as string;

    // Outsider cannot read private board
    expect(
      (
        await request(app)
          .get(`/api/boards/${boardId}`)
          .set('Authorization', `Bearer ${userB.body.token}`)
      ).status
    ).toBe(403);

    // Share link create, validate, revoke
    const linkRes = await request(app)
      .post(`/api/boards/${boardId}/share-links`)
      .set('Authorization', `Bearer ${userA.body.token}`)
      .send({ role: 'viewer', expiresInHours: 24 });
    expect(linkRes.status).toBe(201);
    const { id: linkId, token: shareToken } = linkRes.body.shareLink;

    const validRes = await request(app).get(`/api/boards/share/${shareToken}`);
    expect(validRes.status).toBe(200);
    expect(validRes.body.role).toBe('viewer');

    await request(app)
      .delete(`/api/boards/${boardId}/share-links/${linkId}`)
      .set('Authorization', `Bearer ${userA.body.token}`);

    const revokedRes = await request(app).get(`/api/boards/share/${shareToken}`);
    expect(revokedRes.status).toBe(404);
  });

  it('rotates refresh tokens and rejects reuse of superseded refresh tokens', async () => {
    const agent = request.agent(app);
    const reg = await agent
      .post('/api/auth/register')
      .send({ name: 'Rotate User', email: 'rotate@example.com', password: 'password123' });
    expect(reg.status).toBe(201);

    const setCookies = (reg.headers['set-cookie'] as unknown as string[]) ?? [];
    const initialRefreshCookie = setCookies.find((c) => c.startsWith('mirro_refresh='));
    expect(initialRefreshCookie).toBeTruthy();

    // First refresh succeeds and rotates refresh cookie
    const firstRefresh = await agent.post('/api/auth/refresh').send();
    expect(firstRefresh.status).toBe(200);
    expect(firstRefresh.body.token).toBeTruthy();

    // Reusing the old refresh cookie MUST be rejected
    const reuseRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', initialRefreshCookie!);
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.code).toBe('REFRESH_REVOKED');
  });

  it('removes board members and purges CRDT data on board deletion', async () => {
    const owner = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Owner Del', email: 'ownerdel@example.com', password: 'password123' });
    const member = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Member Del', email: 'memberdel@example.com', password: 'password123' });

    const wsId = owner.body.defaultWorkspaceId as string;
    const boardRes = await request(app)
      .post(`/api/workspaces/${wsId}/boards`)
      .set('Authorization', `Bearer ${owner.body.token}`)
      .send({ title: 'Disposable Board' });
    const boardId = boardRes.body.board.id as string;

    // Add member as editor
    const addRes = await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${owner.body.token}`)
      .send({ email: 'memberdel@example.com', role: 'editor' });
    expect(addRes.status).toBe(201);

    // Member can view
    expect(
      (
        await request(app)
          .get(`/api/boards/${boardId}`)
          .set('Authorization', `Bearer ${member.body.token}`)
      ).status
    ).toBe(200);

    // Remove member
    const rmRes = await request(app)
      .delete(`/api/boards/${boardId}/members/${member.body.user.id}`)
      .set('Authorization', `Bearer ${owner.body.token}`);
    expect(rmRes.status).toBe(200);

    // Member can no longer view
    expect(
      (
        await request(app)
          .get(`/api/boards/${boardId}`)
          .set('Authorization', `Bearer ${member.body.token}`)
      ).status
    ).toBe(403);

    // Create an object then delete board
    await request(app)
      .post(`/api/boards/${boardId}/objects`)
      .set('Authorization', `Bearer ${owner.body.token}`)
      .send({ type: 'sticky', x: 10, y: 10, w: 120, h: 120, text: 'Temp' });

    const delBoardRes = await request(app)
      .delete(`/api/boards/${boardId}`)
      .set('Authorization', `Bearer ${owner.body.token}`);
    expect(delBoardRes.status).toBe(200);

    const remainingSnapshots = await mongoose.connection
      .collection('board_snapshots')
      .countDocuments({ boardId });
    const remainingUpdates = await mongoose.connection
      .collection('board_updates')
      .countDocuments({ boardId });
    expect(remainingSnapshots).toBe(0);
    expect(remainingUpdates).toBe(0);
  });
});
