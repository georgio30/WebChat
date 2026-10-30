import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createServer } from 'http';
import { createApp } from '../app';
import dataBase from '../Db';
import { initializeSocket } from '../socket';
import { loginUser, registerUser, resetDatabase } from './helpers';

const app = createApp();

// Creating a conversation notifies members over Socket.IO, so it must exist
beforeAll(() => {
  initializeSocket(createServer(app));
});
beforeEach(resetDatabase);
afterAll(() => dataBase.end());

describe('user search', () => {
  it('finds people by username, never yourself', async () => {
    const { agent } = await loginUser(app, 'alice');
    await registerUser(app, 'alina');
    await registerUser(app, 'bob');

    const res = await agent.get('/api/users/search?q=ali');

    expect(res.status).toBe(200);
    expect(res.body.users.map((u: { username: string }) => u.username)).toEqual(['alina']);
  });

  it('treats % as a literal character', async () => {
    const { agent } = await loginUser(app, 'alice');
    await registerUser(app, 'bob');

    const res = await agent.get('/api/users/search?q=%25');

    expect(res.body.users).toEqual([]);
  });

  it('requires login', async () => {
    const res = await (await import('supertest')).default(app).get('/api/users/search?q=a');
    expect(res.status).toBe(401);
  });
});

describe('creating conversations', () => {
  it('starts a private chat, and reuses it the second time', async () => {
    const { agent } = await loginUser(app, 'alice');
    const { user: bob } = await loginUser(app, 'bob');

    const first = await agent.post('/api/conversations').send({ userIds: [bob.id] });
    const second = await agent.post('/api/conversations').send({ userIds: [bob.id] });

    expect(first.status).toBe(201);
    expect(first.body.conversation).toMatchObject({ type: 'private', unreadCount: 0, lastMessage: null });
    expect(second.status).toBe(200);
    expect(second.body.conversation.id).toBe(first.body.conversation.id);
  });

  it('needs a name for a group', async () => {
    const { agent } = await loginUser(app, 'alice');
    const { user: bob } = await loginUser(app, 'bob');
    const { user: carol } = await loginUser(app, 'carol');

    const unnamed = await agent.post('/api/conversations').send({ userIds: [bob.id, carol.id] });
    const named = await agent.post('/api/conversations').send({ userIds: [bob.id, carol.id], name: 'Team' });

    expect(unnamed.status).toBe(400);
    expect(unnamed.body.errors[0].path).toBe('name');
    expect(named.status).toBe(201);
    expect(named.body.conversation).toMatchObject({ type: 'group', name: 'Team' });
    expect(named.body.conversation.members).toHaveLength(3);
  });

  it('rejects yourself only, or unknown users', async () => {
    const { agent, user } = await loginUser(app, 'alice');

    expect((await agent.post('/api/conversations').send({ userIds: [user.id] })).status).toBe(400);
    expect((await agent.post('/api/conversations').send({ userIds: [999999] })).status).toBe(404);
  });
});

describe('message history', () => {
  async function chatWithMessages(count: number) {
    const alice = await loginUser(app, 'alice');
    const bob = await loginUser(app, 'bob');
    const created = await alice.agent.post('/api/conversations').send({ userIds: [bob.user.id] });
    const conversationId = created.body.conversation.id;

    for (let i = 1; i <= count; i++) {
      await dataBase.execute(
        'INSERT INTO messages (conversation_id, sender_id, content) VALUES (?, ?, ?)',
        [conversationId, alice.user.id, `Message ${i}`]
      );
    }

    return { alice, bob, conversationId };
  }

  it('pages from newest to oldest, 30 at a time', async () => {
    const { bob, conversationId } = await chatWithMessages(35);

    const page1 = await bob.agent.get(`/api/conversations/${conversationId}/messages`);
    expect(page1.body.messages).toHaveLength(30);
    expect(page1.body.hasMore).toBe(true);
    // Oldest first within a page
    expect(page1.body.messages[0].content).toBe('Message 6');
    expect(page1.body.messages[29].content).toBe('Message 35');

    const before = page1.body.messages[0].id;
    const page2 = await bob.agent.get(`/api/conversations/${conversationId}/messages?before=${before}`);
    expect(page2.body.messages.map((m: { content: string }) => m.content)).toEqual(
      ['Message 1', 'Message 2', 'Message 3', 'Message 4', 'Message 5']
    );
    expect(page2.body.hasMore).toBe(false);
  });

  it('shows unread counts in the conversation list', async () => {
    const { bob } = await chatWithMessages(3);

    const res = await bob.agent.get('/api/conversations');

    expect(res.body.conversations[0]).toMatchObject({ unreadCount: 3, lastMessage: { content: 'Message 3' } });
  });

  it("hides other people's conversations", async () => {
    const { conversationId } = await chatWithMessages(1);
    const { agent: eve } = await loginUser(app, 'eve');

    const res = await eve.get(`/api/conversations/${conversationId}/messages`);

    expect(res.status).toBe(404);
  });
});
