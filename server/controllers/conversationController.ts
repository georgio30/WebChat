
import dataBase from '../Db';
import type { Response } from 'express';
import { validationResult, body, param, query } from 'express-validator';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';
import { getIO, isOnline } from '../socket';

const MAX_GROUP_MEMBERS = 50;
const MESSAGES_PAGE_SIZE = 30;

// Create conversation validation
export const createConversationValidation = [
    body('userIds')
        .isArray({ min: 1, max: MAX_GROUP_MEMBERS - 1 })
        .withMessage(`Pick between 1 and ${MAX_GROUP_MEMBERS - 1} people.`),

    body('userIds.*')
        .isInt({ min: 1 })
        .withMessage('Invalid user id.')
        .toInt(),

    body('name')
        .optional({ values: 'falsy' })
        .trim()
        .isLength({ max: 100 })
        .withMessage('Group name must be at most 100 characters.')
];

// Message history validation
export const getMessagesValidation = [
    param('id')
        .isInt({ min: 1 })
        .withMessage('Invalid conversation id.')
        .toInt(),

    query('before')
        .optional()
        .isInt({ min: 1 })
        .withMessage('Invalid message id.')
        .toInt()
];

// Shape of a message sent to clients (REST and Socket.IO)
export function toMessage(row: RowDataPacket) {
    return {
        id: Number(row.id),
        conversationId: row.conversation_id,
        senderId: row.sender_id,
        senderUsername: row.sender_username,
        content: row.content,
        createdAt: row.created_at
    };
}

// Is this user a member of this conversation?
export async function isMember(conversationId: number, userId: number) {
    const [rows] = await dataBase.execute<RowDataPacket[]>(
        'SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ? LIMIT 1',
        [conversationId, userId]
    );

    return rows.length > 0;
}

// Build the sidebar view of conversations for one user:
// last message, unread count and members (with read position and presence).
// Pass conversationIds to fetch only those.
async function getConversationSummaries(userId: number, conversationIds?: number[]) {
    const onlyIds = conversationIds?.length ? 'AND c.id IN (?)' : '';
    const params: unknown[] = [userId, userId, userId];

    if (conversationIds?.length) {
        params.push(conversationIds);
    }

    // query() instead of execute() so the IN (?) list expands
    const [conversations] = await dataBase.query<RowDataPacket[]>(
        `SELECT c.id, c.name, c.type, c.created_at,
                lm.id AS last_id, lm.content AS last_content,
                lm.sender_id AS last_sender_id, lm.created_at AS last_created_at,
                (SELECT COUNT(*)
                 FROM messages m
                 WHERE m.conversation_id = c.id
                   AND m.sender_id <> ?
                   AND m.deleted_at IS NULL
                   AND NOT EXISTS (
                       SELECT 1 FROM message_reads r
                       WHERE r.message_id = m.id AND r.user_id = ?
                   )) AS unread_count
         FROM conversations c
         JOIN conversation_members me
           ON me.conversation_id = c.id AND me.user_id = ?
         LEFT JOIN messages lm
           ON lm.id = (SELECT MAX(id) FROM messages
                       WHERE conversation_id = c.id AND deleted_at IS NULL)
         WHERE 1 = 1 ${onlyIds}
         ORDER BY COALESCE(lm.created_at, c.created_at) DESC, c.id DESC`,
        params
    );

    if (conversations.length === 0) {
        return [];
    }

    const ids = conversations.map((c) => c.id);

    // Each member's newest read message drives the "Seen" receipts
    const [members] = await dataBase.query<RowDataPacket[]>(
        `SELECT cm.conversation_id, u.id, u.username, u.avatar_url,
                (SELECT MAX(r.message_id)
                 FROM message_reads r
                 JOIN messages m ON m.id = r.message_id
                 WHERE r.user_id = u.id AND m.conversation_id = cm.conversation_id
                ) AS last_read_message_id
         FROM conversation_members cm
         JOIN users u ON u.id = cm.user_id
         WHERE cm.conversation_id IN (?)
         ORDER BY u.username`,
        [ids]
    );

    return conversations.map((c) => ({
        id: c.id,
        type: c.type,
        name: c.name,
        createdAt: c.created_at,
        unreadCount: Number(c.unread_count),
        lastMessage: c.last_id === null ? null : {
            id: Number(c.last_id),
            content: c.last_content,
            senderId: c.last_sender_id,
            createdAt: c.last_created_at
        },
        members: members
            .filter((m) => m.conversation_id === c.id)
            .map((m) => ({
                id: m.id,
                username: m.username,
                avatarUrl: m.avatar_url,
                lastReadMessageId: m.last_read_message_id === null
                    ? null
                    : Number(m.last_read_message_id),
                online: isOnline(m.id)
            }))
    }));
}

// LIST MY CONVERSATIONS
export async function listConversations(req: AuthenticatedRequest, res: Response) {
    try {
        const conversations = await getConversationSummaries(req.userId!);

        return res.status(200).json({
            status: 'success',
            conversations
        });

    } catch (error) {
        console.error('List conversations error:', error);

        return res.status(500).json({
            status: 'error',
            message: 'Internal server error.'
        });
    }
}

// START A PRIVATE CHAT (1 other person) OR A GROUP (2+ people, needs a name)
export async function createConversation(req: AuthenticatedRequest, res: Response) {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
        return res.status(400).json({
            status: 'error',
            errors: errors.array()
        });
    }

    const userId = req.userId!;
    const name: string = req.body.name ?? '';

    // Drop duplicates and the creator themself
    const otherIds = [...new Set<number>(req.body.userIds)]
        .filter((id) => id !== userId);

    if (otherIds.length === 0) {
        return res.status(400).json({
            status: 'error',
            message: 'Pick at least one other person.'
        });
    }

    const type = otherIds.length === 1 ? 'private' : 'group';

    if (type === 'group' && !name) {
        return res.status(400).json({
            status: 'error',
            errors: [{ path: 'name', msg: 'Group name is required.' }]
        });
    }

    const connection = await dataBase.getConnection();

    try {
        const [found] = await connection.query<RowDataPacket[]>(
            'SELECT id FROM users WHERE id IN (?)',
            [otherIds]
        );

        if (found.length !== otherIds.length) {
            return res.status(404).json({
                status: 'error',
                message: 'One or more users were not found.'
            });
        }

        // Reuse an existing private chat between the same two people
        if (type === 'private') {
            const [existing] = await connection.execute<RowDataPacket[]>(
                `SELECT c.id
                 FROM conversations c
                 JOIN conversation_members a ON a.conversation_id = c.id AND a.user_id = ?
                 JOIN conversation_members b ON b.conversation_id = c.id AND b.user_id = ?
                 WHERE c.type = 'private'
                 LIMIT 1`,
                [userId, otherIds[0]]
            );

            if (existing.length > 0) {
                const [conversation] = await getConversationSummaries(userId, [existing[0].id]);

                return res.status(200).json({
                    status: 'success',
                    conversation
                });
            }
        }

        await connection.beginTransaction();

        const [result] = await connection.execute<ResultSetHeader>(
            'INSERT INTO conversations (name, type, created_by) VALUES (?, ?, ?)',
            [type === 'group' ? name : null, type, userId]
        );

        const conversationId = result.insertId;

        // The creator is the group's admin
        const memberRows = [
            [conversationId, userId, type === 'group' ? 'admin' : 'member'],
            ...otherIds.map((id) => [conversationId, id, 'member'])
        ];

        await connection.query(
            'INSERT INTO conversation_members (conversation_id, user_id, role) VALUES ?',
            [memberRows]
        );

        await connection.commit();

        // Put every member's open sockets into the new room and tell them about it
        const io = getIO();
        const room = `conversation:${conversationId}`;

        for (const memberId of [userId, ...otherIds]) {
            io.in(`user:${memberId}`).socketsJoin(room);
            io.to(`user:${memberId}`).emit('conversation:new', { conversationId });
        }

        const [conversation] = await getConversationSummaries(userId, [conversationId]);

        return res.status(201).json({
            status: 'success',
            conversation
        });

    } catch (error) {
        await connection.rollback();
        console.error('Create conversation error:', error);

        return res.status(500).json({
            status: 'error',
            message: 'Internal server error.'
        });

    } finally {
        connection.release();
    }
}

// MESSAGE HISTORY, newest first in pages. Pass ?before=<messageId> for older pages.
export async function getMessages(req: AuthenticatedRequest, res: Response) {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
        return res.status(400).json({
            status: 'error',
            errors: errors.array()
        });
    }

    const conversationId = Number(req.params.id);
    const before = req.query.before === undefined ? null : Number(req.query.before);

    try {
        // Same response for "doesn't exist" and "not yours", so ids can't be probed
        if (!(await isMember(conversationId, req.userId!))) {
            return res.status(404).json({
                status: 'error',
                message: 'Conversation not found.'
            });
        }

        // Fetch one extra row to know whether older messages exist
        const [rows] = await dataBase.query<RowDataPacket[]>(
            `SELECT m.id, m.conversation_id, m.sender_id, u.username AS sender_username,
                    m.content, m.created_at
             FROM messages m
             JOIN users u ON u.id = m.sender_id
             WHERE m.conversation_id = ?
               AND m.deleted_at IS NULL
               ${before === null ? '' : 'AND m.id < ?'}
             ORDER BY m.id DESC
             LIMIT ${MESSAGES_PAGE_SIZE + 1}`,
            before === null ? [conversationId] : [conversationId, before]
        );

        const hasMore = rows.length > MESSAGES_PAGE_SIZE;

        // Oldest first, ready to render top to bottom
        const messages = rows.slice(0, MESSAGES_PAGE_SIZE).reverse().map(toMessage);

        return res.status(200).json({
            status: 'success',
            messages,
            hasMore
        });

    } catch (error) {
        console.error('Get messages error:', error);

        return res.status(500).json({
            status: 'error',
            message: 'Internal server error.'
        });
    }
}
