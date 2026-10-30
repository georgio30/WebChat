
import dataBase from '../Db';
import type { Response } from 'express';
import { validationResult, query } from 'express-validator';
import type { RowDataPacket } from 'mysql2';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';

// Search validation
export const searchValidation = [
    query('q')
        .trim()
        .isLength({ min: 1, max: 50 })
        .withMessage('Search must be 1 to 50 characters.')
];

// SEARCH USERS BY USERNAME
export async function searchUsers(req: AuthenticatedRequest, res: Response) {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
        return res.status(400).json({
            status: 'error',
            errors: errors.array()
        });
    }

    // Escape LIKE wildcards so "%" and "_" match literally
    const search = String(req.query.q).replace(/[\\%_]/g, '\\$&');

    try {
        const [users] = await dataBase.execute<RowDataPacket[]>(
            `SELECT id, username, avatar_url
             FROM users
             WHERE username LIKE ? AND id <> ?
             ORDER BY username
             LIMIT 10`,
            [`%${search}%`, req.userId!]
        );

        return res.status(200).json({
            status: 'success',
            users: users.map((user) => ({
                id: user.id,
                username: user.username,
                avatarUrl: user.avatar_url
            }))
        });

    } catch (error) {
        console.error('Search users error:', error);

        return res.status(500).json({
            status: 'error',
            message: 'Internal server error.'
        });
    }
}
