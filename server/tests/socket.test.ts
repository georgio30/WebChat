import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'http';
import type { AddressInfo } from 'net';
import { io as connect, type Socket } from 'socket.io-client';
import jwt from 'jsonwebtoken';
import config from '../config';
import { createApp } from '../app';
import dataBase from '../Db';
import { initializeSocket } from '../socket';
import { loginUser, resetDatabase, ORIGIN } from './helpers';

const app = createApp();
let server: Server;
let url: string;
const openSockets: Socket[] = [];

beforeAll(async () => {
  server = createServer(app);
  initializeSocket(server);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  url = `http://localhost:${(server.address() as AddressInfo).port}`;
});

beforeEach(async () => {
  openSockets.splice(0).forEach((s) => s.close());
  await resetDatabase();
});

afterAll(async () => {
  openSockets.forEach((s) => s.close());
  await new Promise((resolve) => server.close(resolve));
  await dataBase.end();
});

function open(headers: Record<string, string>) {
  const socket = connect(url, { transports: ['websocket'], extraHeaders: headers, reconnection: false });
  openSockets.push(socket);
  return socket;
}

// Resolves on connect, rejects with the error message on connect_error
function connected(socket: Socket) {
  return new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', (error) => reject(new Error(error.message)));
  });
}

async function connectAs(username: string) {
  const { user, cookies, agent } = await loginUser(app, username);
  const socket = open({ Origin: ORIGIN, Cookie: `wc_access=${cookies.wc_access.value}` });
  await connected(socket);
  return { user, agent, socket };
}

describe('connecting', () => {
  it('rejects a socket without the auth cookie', async () => {
    await expect(connected(open({ Origin: ORIGIN }))).rejects.toThrow('unauthorized');
  });

  it('rejects a forged token', async () => {
    const socket = open({ Origin: ORIGIN, Cookie: 'wc_access=forged.jwt.value' });
    await expect(connected(socket)).rejects.toThrow('unauthorized');
  });

  it('closes the socket when the access token expires', async () => {
    const { user } = await loginUser(app, 'alice');
    // An access token that runs out in one second
    const shortLived = jwt.sign({ userId: user.id, type: 'access' }, config.jwtSecret, {
      expiresIn: 1,
      algorithm: 'HS256',
    });

    const socket = open({ Origin: ORIGIN, Cookie: `wc_access=${shortLived}` });
    await connected(socket);
    const reason = await new Promise((resolve) => socket.once('disconnect', resolve));

    // The client treats this reason as "refresh the token and reconnect"
    expect(reason).toBe('io server disconnect');
  });

  it('rejects connections from another website', async () => {
    const { cookies } = await loginUser(app, 'alice');
    const socket = open({ Origin: 'https://evil.example', Cookie: `wc_access=${cookies.wc_access.value}` });

    await expect(connected(socket)).rejects.toThrow();
  });
});

describe('messaging', () => {
  async function twoPeopleChatting() {
    const alice = await connectAs('alice');
    const bob = await connectAs('bob');
    const created = await alice.agent.post('/api/conversations').send({ userIds: [bob.user.id] });
    const conversationId: number = created.body.conversation.id;
    // Let the server put both sockets in the new room
    await new Promise((resolve) => setTimeout(resolve, 100));
    return { alice, bob, conversationId };
  }

  it('delivers a message to the other person in real time', async () => {
    const { alice, bob, conversationId } = await twoPeopleChatting();
    const received = new Promise((resolve) => bob.socket.once('message:new', resolve));

    const ack = await alice.socket.emitWithAck('message:send', { conversationId, content: '  Hello Bob  ' });

    expect(ack.ok).toBe(true);
    expect(await received).toMatchObject({ conversationId, content: 'Hello Bob', senderUsername: 'alice' });
  });

  it("refuses to post in someone else's conversation", async () => {
    const { conversationId } = await twoPeopleChatting();
    const eve = await connectAs('eve');

    const ack = await eve.socket.emitWithAck('message:send', { conversationId, content: 'sneaky' });

    expect(ack).toEqual({ ok: false, error: 'Conversation not found.' });
  });

  it('rejects empty and oversized messages', async () => {
    const { alice, conversationId } = await twoPeopleChatting();

    const empty = await alice.socket.emitWithAck('message:send', { conversationId, content: '   ' });
    const huge = await alice.socket.emitWithAck('message:send', { conversationId, content: 'x'.repeat(2001) });

    expect(empty.ok).toBe(false);
    expect(huge.ok).toBe(false);
  });

  it('reports the real last-read message, not the number the client sent', async () => {
    const { alice, bob, conversationId } = await twoPeopleChatting();
    const sent = await alice.socket.emitWithAck('message:send', { conversationId, content: 'Hi' });
    const receipt = new Promise((resolve) => alice.socket.once('conversation:read', resolve));

    bob.socket.emit('conversation:read', { conversationId, messageId: 999999 });

    expect(await receipt).toEqual({ conversationId, userId: bob.user.id, messageId: sent.message.id });
  });

  it('slows down someone sending too fast', async () => {
    const { alice, conversationId } = await twoPeopleChatting();

    const acks = [];
    for (let i = 0; i < 21; i++) {
      acks.push(await alice.socket.emitWithAck('message:send', { conversationId, content: `#${i}` }));
    }

    expect(acks.slice(0, 20).every((a) => a.ok)).toBe(true);
    expect(acks[20].ok).toBe(false);
  });
});
