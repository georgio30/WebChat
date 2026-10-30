
// Import the Socket.IO Server class
import { Server, type Socket } from 'socket.io';

// Import the HTTP server type from Node.js
import type { Server as HttpServer } from 'http';

import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import dataBase from './Db';
import config from './config';
import { ACCESS_COOKIE, readCookie, verifyAccessToken } from './auth/tokens';
import { toMessage } from './controllers/conversationController';

const MAX_MESSAGE_LENGTH = 2000;

// Per-socket limits: at most this many events in each window
const MESSAGE_LIMIT = { count: 20, windowMs: 10_000 };
const TYPING_LIMIT = { count: 10, windowMs: 5_000 };

// Wait this long after someone's last tab closes before showing them offline,
// so a page reload or a token refresh reconnect doesn't flicker
const OFFLINE_GRACE_MS = 5_000;

// What we store on each authenticated socket (socket.data)
interface SocketData {
  userId: number;
  username: string;
  // Token expiry, in seconds since the epoch
  exp: number;
  // Conversations to join on connect
  conversationIds: number[];
}

type ChatSocket = Socket<any, any, any, SocketData>;

// Client payloads are untrusted: every field is checked before use
type Payload = Record<string, unknown> | undefined;

// Shape of an acknowledgement callback the client passes with emit
type Ack = (response: { ok: true; message?: unknown } | { ok: false; error: string }) => void;

let io: Server | undefined;

// How many sockets (tabs/devices) each user has open. Online = at least one.
const openSockets = new Map<number, number>();

// Connection logs, kept out of test output
function log(message: string) {
  if (!config.isTest) {
    console.log(message);
  }
}

// Users whose last socket just closed, waiting out OFFLINE_GRACE_MS
const goingOffline = new Map<number, ReturnType<typeof setTimeout>>();

// Fixed-window counter: returns false once a socket has used up its allowance
function createRateLimiter({ count, windowMs }: { count: number; windowMs: number }) {
  let windowStart = Date.now();
  let used = 0;

  return () => {
    const now = Date.now();
    if (now - windowStart >= windowMs) {
      windowStart = now;
      used = 0;
    }
    used += 1;
    return used <= count;
  };
}

// Lets the REST controllers reach the Socket.IO server
export function getIO() {
  if (!io) {
    throw new Error('Socket.IO has not been initialized.');
  }
  return io;
}

export function isOnline(userId: number) {
  return (openSockets.get(userId) ?? 0) > 0 || goingOffline.has(userId);
}

// Rooms are named "conversation:<id>". Joined only after a membership check,
// so socket.rooms is a trustworthy list of the conversations this socket may use.
function conversationRoom(conversationId: number) {
  return `conversation:${conversationId}`;
}

function inConversation(socket: ChatSocket, conversationId: unknown): conversationId is number {
  return (
    Number.isInteger(conversationId) &&
    socket.rooms.has(conversationRoom(conversationId as number))
  );
}

// A function that initializes Socket.IO using our existing HTTP server
export function initializeSocket(server: HttpServer) {

  // Create a Socket.IO server attached to the HTTP server
  io = new Server(server, {
    // Configure which frontend origin is allowed to connect
    cors: {
      origin: config.clientOrigin,
      methods: ['GET', 'POST'],
      // The handshake carries the httpOnly auth cookie
      credentials: true,
    },
    // CORS doesn't cover WebSockets, so check the origin for every connection.
    // Stops other websites from opening a socket with the user's cookie.
    allowRequest: (req, callback) => {
      callback(null, req.headers.origin === config.clientOrigin);
    },
  });

  // Runs once per connection attempt, before 'connection'.
  // Rejects anyone without a valid access token cookie.
  io.use(async (socket, next) => {
    const token = readCookie(socket.handshake.headers.cookie, ACCESS_COOKIE);

    if (!token) {
      return next(new Error('unauthorized'));
    }

    try {
      const payload = verifyAccessToken(token);

      if (!payload) {
        return next(new Error('unauthorized'));
      }

      const [users] = await dataBase.execute<RowDataPacket[]>(
        'SELECT username FROM users WHERE id = ? LIMIT 1',
        [payload.userId]
      );

      if (users.length === 0) {
        return next(new Error('unauthorized'));
      }

      // Looked up here rather than in 'connection', so the rooms are joined
      // before any event handler can run
      const [rows] = await dataBase.execute<RowDataPacket[]>(
        'SELECT conversation_id FROM conversation_members WHERE user_id = ?',
        [payload.userId]
      );

      socket.data.userId = payload.userId;
      socket.data.username = users[0].username;
      socket.data.exp = payload.exp;
      socket.data.conversationIds = rows.map((row) => row.conversation_id);

      next();
    } catch (error) {
      console.error('Socket auth error:', error);
      next(new Error('server error'));
    }
  });

  // Listen for a new client connection
  // This callback runs separately for every client that connects
  io.on('connection', (socket: ChatSocket) => {
    const { userId, username, exp, conversationIds } = socket.data;

    log(`User connected: ${username} (${socket.id})`);

    // Close the socket when the token expires, so an old login can't keep listening
    const expiryTimer = setTimeout(
      () => socket.disconnect(true),
      Math.max(0, exp * 1000 - Date.now())
    );

    // A personal room, so the server can reach all of this user's tabs
    socket.join(`user:${userId}`);

    // Join a room for every conversation this user belongs to
    socket.join(conversationIds.map(conversationRoom));

    // First tab for this user: tell the people they chat with that they're online
    const count = (openSockets.get(userId) ?? 0) + 1;
    openSockets.set(userId, count);

    const pendingOffline = goingOffline.get(userId);

    if (pendingOffline) {
      // Back within the grace period: they never looked offline, so say nothing
      clearTimeout(pendingOffline);
      goingOffline.delete(userId);
    } else if (count === 1) {
      socket.to([...socket.rooms]).emit('presence:update', { userId, online: true });
    }

    const allowMessage = createRateLimiter(MESSAGE_LIMIT);
    const allowTyping = createRateLimiter(TYPING_LIMIT);

    // SEND A MESSAGE: { conversationId, content }, answered through the ack callback
    socket.on('message:send', async (payload: Payload, ack: Ack) => {
      const reply: Ack = typeof ack === 'function' ? ack : () => {};
      const conversationId = payload?.conversationId;
      const content = typeof payload?.content === 'string' ? payload.content.trim() : '';

      if (!inConversation(socket, conversationId)) {
        return reply({ ok: false, error: 'Conversation not found.' });
      }

      if (!content || content.length > MAX_MESSAGE_LENGTH) {
        return reply({ ok: false, error: `Messages must be 1 to ${MAX_MESSAGE_LENGTH} characters.` });
      }

      if (!allowMessage()) {
        return reply({ ok: false, error: "You're sending messages too fast. Wait a few seconds." });
      }

      try {
        const [result] = await dataBase.execute<ResultSetHeader>(
          'INSERT INTO messages (conversation_id, sender_id, content) VALUES (?, ?, ?)',
          [conversationId, userId, content]
        );

        const [rows] = await dataBase.execute<RowDataPacket[]>(
          `SELECT m.id, m.conversation_id, m.sender_id, u.username AS sender_username,
                  m.content, m.created_at
           FROM messages m
           JOIN users u ON u.id = m.sender_id
           WHERE m.id = ?`,
          [result.insertId]
        );

        const message = toMessage(rows[0]);

        // Everyone in the conversation gets it, including the sender's other tabs
        io!.to(conversationRoom(conversationId)).emit('message:new', message);

        reply({ ok: true, message });
      } catch (error) {
        console.error('Send message error:', error);
        reply({ ok: false, error: 'Message could not be sent.' });
      }
    });

    // MARK AS READ: { conversationId, messageId } marks everything up to that message
    socket.on('conversation:read', async (payload: Payload) => {
      const conversationId = payload?.conversationId;
      const messageId = Number(payload?.messageId);

      if (!inConversation(socket, conversationId) || !Number.isInteger(messageId)) {
        return;
      }

      try {
        // INSERT IGNORE skips messages that were already marked as read
        const [result] = await dataBase.execute<ResultSetHeader>(
          `INSERT IGNORE INTO message_reads (message_id, user_id)
           SELECT id, ? FROM messages
           WHERE conversation_id = ? AND id <= ? AND sender_id <> ? AND deleted_at IS NULL`,
          [userId, conversationId, messageId, userId]
        );

        if (result.affectedRows === 0) {
          return;
        }

        // Report the newest message actually read, not the client's number
        const [rows] = await dataBase.execute<RowDataPacket[]>(
          `SELECT MAX(r.message_id) AS last_read
           FROM message_reads r
           JOIN messages m ON m.id = r.message_id
           WHERE r.user_id = ? AND m.conversation_id = ?`,
          [userId, conversationId]
        );

        io!.to(conversationRoom(conversationId)).emit('conversation:read', {
          conversationId,
          userId,
          messageId: Number(rows[0].last_read),
        });
      } catch (error) {
        console.error('Mark read error:', error);
      }
    });

    // TYPING INDICATOR: { conversationId, isTyping }, relayed to everyone else
    socket.on('typing', (payload: Payload) => {
      const conversationId = payload?.conversationId;

      if (!inConversation(socket, conversationId) || !allowTyping()) {
        return;
      }

      socket.to(conversationRoom(conversationId)).emit('typing', {
        conversationId,
        userId,
        username,
        isTyping: Boolean(payload?.isTyping),
      });
    });

    // Runs while socket.rooms is still filled in, unlike 'disconnect'
    socket.on('disconnecting', () => {
      clearTimeout(expiryTimer);

      const remaining = (openSockets.get(userId) ?? 1) - 1;

      if (remaining > 0) {
        openSockets.set(userId, remaining);
        return;
      }

      // Last tab closed: if they don't come back soon, tell the people they
      // chat with that they're offline
      openSockets.delete(userId);
      const rooms = [...socket.rooms];

      goingOffline.set(userId, setTimeout(() => {
        goingOffline.delete(userId);
        io!.to(rooms).emit('presence:update', { userId, online: false });
      }, OFFLINE_GRACE_MS));
    });

    // Listen for this specific client to disconnect
    socket.on('disconnect', () => {

      // Log the ID of the client that disconnected
      log(`User disconnected: ${username} (${socket.id})`);
    });
  });

  // Return the Socket.IO server instance
  // so other parts of the application can use it later
  return io;
}
