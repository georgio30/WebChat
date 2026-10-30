
import dataBase from '../Db';
import type { Request, Response } from 'express';
import { validationResult, body } from 'express-validator';
import bcrypt from 'bcrypt';
import config from '../config';
import {
    REFRESH_COOKIE,
    signAccessToken,
    createRefreshToken,
    rotateRefreshToken,
    revokeRefreshToken,
    setAccessCookie,
    setRefreshCookie,
    clearAuthCookies
} from '../auth/tokens';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';

// Registration validation
export const registerValidation = [
    body('username')
        .trim()
        .notEmpty()
        .withMessage('Username is required.')
        .bail()
        // users.username is VARCHAR(50)
        .isLength({ max: 50 })
        .withMessage('Username must be at most 50 characters.'),

    body('email')
        .trim()
        .isEmail()
        .withMessage('Invalid email address.'),

    body('password')
        .isLength({ min: 8 })
        .withMessage('Password must be at least 8 characters.'),

    body('confirmPassword')
        .custom((value, { req }) => {
            if (value !== req.body.password) {
                throw new Error('Passwords do not match.');
            }
            return true;
        })
];

// Login validation
export const loginValidation = [
    body('email')
        .trim()
        .isEmail()
        .withMessage('Invalid email address.'),

    body('password')
        .notEmpty()
        .withMessage('Password is required.')
];

// Field errors in the same shape express-validator uses, so the form shows them per field
function takenFieldErrors(emailTaken: boolean, usernameTaken: boolean) {
    const errors: { path: string; msg: string }[] = [];

    if (usernameTaken) {
        errors.push({ path: 'username', msg: 'Username is already taken.' });
    }

    if (emailTaken) {
        errors.push({ path: 'email', msg: 'Email is already registered.' });
    }

    return errors;
}

// REGISTER
export async function register(req: Request, res: Response) {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
        return res.status(400).json({
            status: 'error',
            errors: errors.array()
        });
    }

    const { username, email, password } = req.body;

    try {
        // Both columns are UNIQUE. The comparison follows the column collation,
        // so "Georgio" and "georgio" count as the same username.
        const [existingUsers] = await dataBase.execute<RowDataPacket[]>(
            'SELECT email = ? AS email_taken, username = ? AS username_taken FROM users WHERE email = ? OR username = ?',
            [email, username, email, username]
        );

        const takenErrors = takenFieldErrors(
            existingUsers.some((user) => user.email_taken),
            existingUsers.some((user) => user.username_taken)
        );

        if (takenErrors.length > 0) {
            return res.status(409).json({
                status: 'error',
                errors: takenErrors
            });
        }

        const hashedPassword = await bcrypt.hash(password, config.bcryptRounds);

        try {
            await dataBase.execute<ResultSetHeader>(
                'INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)',
                [username, email, hashedPassword]
            );
        } catch (error) {
            // Someone took it between our check and the insert
            if ((error as { code?: string }).code === 'ER_DUP_ENTRY') {
                // e.g. "Duplicate entry 'x' for key 'users.username'"
                const key = /for key '(?:\w+\.)?(\w+)'/.exec((error as Error).message)?.[1];

                return res.status(409).json({
                    status: 'error',
                    errors: takenFieldErrors(key === 'email', key === 'username')
                });
            }
            throw error;
        }

        return res.status(201).json({
            status: 'success',
            message: 'Registration successful.'
        });

    } catch (error) {
        console.error('Registration error:', error);

        return res.status(500).json({
            status: 'error',
            message: 'Internal server error.'
        });
    }
}

// LOGIN
export async function login(req: Request, res: Response) {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
        return res.status(400).json({
            status: 'error',
            errors: errors.array()
        });
    }

    const { email, password } = req.body;

    try {
        const [users] = await dataBase.execute<RowDataPacket[]>(
            'SELECT id, username, email, password_hash FROM users WHERE email = ? LIMIT 1',
            [email]
        );

        if (users.length === 0) {
            return res.status(401).json({
                status: 'error',
                message: 'Invalid email or password.'
            });
        }

        const user = users[0];

        const passwordMatches = await bcrypt.compare(
            password,
            user.password_hash
        );

        if (!passwordMatches) {
            return res.status(401).json({
                status: 'error',
                message: 'Invalid email or password.'
            });
        }

        // Both tokens go into httpOnly cookies; the body never contains them
        const access = signAccessToken(user.id);
        setAccessCookie(res, access);
        setRefreshCookie(res, await createRefreshToken(user.id));

        return res.status(200).json({
            status: 'success',
            message: 'Login successful.',
            accessExpiresAt: access.expiresAt,
            user: {
                id: user.id,
                username: user.username,
                email: user.email
            }
        });

    } catch (error) {
        console.error('Login error:', error);

        return res.status(500).json({
            status: 'error',
            message: 'Internal server error.'
        });
    }
}

// GET CURRENT USER
export async function getMe(req: AuthenticatedRequest, res: Response) {
    if (req.userId === undefined) {
        return res.status(401).json({
            status: 'error',
            message: 'Authentication token is required.'
        });
    }

    try {
        // Look up the user attached by authMiddleware
        const [users] = await dataBase.execute<RowDataPacket[]>(
            'SELECT id, username, email FROM users WHERE id = ? LIMIT 1',
            [req.userId]
        );

        if (users.length === 0) {
            return res.status(404).json({
                status: 'error',
                message: 'User not found.'
            });
        }

        const user = users[0];

        return res.status(200).json({
            status: 'success',
            // Lets the client refresh shortly before the access token runs out
            accessExpiresAt: new Date(req.tokenExp! * 1000),
            user: {
                id: user.id,
                username: user.username,
                email: user.email
            }
        });

    } catch (error) {
        console.error('Get current user error:', error);

        return res.status(500).json({
            status: 'error',
            message: 'Internal server error.'
        });
    }
}

// REFRESH: trade the refresh cookie for a new access token (and a new refresh token)
export async function refresh(req: Request, res: Response) {
    const token: unknown = req.cookies?.[REFRESH_COOKIE];

    if (typeof token !== 'string' || !token) {
        return res.status(401).json({
            status: 'error',
            message: 'Session has ended. Please log in again.'
        });
    }

    try {
        const result = await rotateRefreshToken(token);

        const [users] = result
            ? await dataBase.execute<RowDataPacket[]>(
                'SELECT id, username, email FROM users WHERE id = ? LIMIT 1',
                [result.userId]
            )
            : [[]];

        if (!result || users.length === 0) {
            clearAuthCookies(res);

            return res.status(401).json({
                status: 'error',
                message: 'Session has ended. Please log in again.'
            });
        }

        const access = signAccessToken(result.userId);
        setAccessCookie(res, access);

        if (result.newToken) {
            setRefreshCookie(res, result.newToken);
        }

        const user = users[0];

        return res.status(200).json({
            status: 'success',
            accessExpiresAt: access.expiresAt,
            user: {
                id: user.id,
                username: user.username,
                email: user.email
            }
        });

    } catch (error) {
        console.error('Refresh error:', error);

        return res.status(500).json({
            status: 'error',
            message: 'Internal server error.'
        });
    }
}

// LOGOUT: revoke this login session and clear the cookies
export async function logout(req: Request, res: Response) {
    const token: unknown = req.cookies?.[REFRESH_COOKIE];

    try {
        if (typeof token === 'string' && token) {
            await revokeRefreshToken(token);
        }
    } catch (error) {
        // Still clear the cookies below; the token expires on its own
        console.error('Logout error:', error);
    }

    clearAuthCookies(res);

    return res.status(200).json({
        status: 'success',
        message: 'Logged out.'
    });
}
