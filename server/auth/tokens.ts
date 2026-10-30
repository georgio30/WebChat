
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import type { Response, CookieOptions } from 'express';
import type { RowDataPacket } from 'mysql2';
import dataBase from '../Db';
import config from '../config';

// Cookie names. Both are httpOnly, so page scripts can never read them.
export const ACCESS_COOKIE = 'wc_access';
export const REFRESH_COOKIE = 'wc_refresh';

// The refresh cookie is only sent to the auth routes, not with every request
const REFRESH_COOKIE_PATH = '/api/auth';

// A rotated token still works this long, so two tabs refreshing at the same
// moment don't look like token theft
const ROTATION_GRACE_SECONDS = 60;

export interface AccessPayload {
  userId: number;
  // Expiry time in seconds since the epoch
  exp: number;
}

function baseCookie(): CookieOptions {
  return {
    httpOnly: true,
    // Not sent on cross-site requests, which blocks CSRF from other sites
    sameSite: 'lax',
    secure: config.isProduction,
  };
}

function hashToken(token: string) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// ---- Access tokens (short-lived JWT) ----

export function signAccessToken(userId: number) {
  const token = jwt.sign(
    { userId, type: 'access' },
    config.jwtSecret,
    { expiresIn: config.accessTokenTtlSeconds, algorithm: 'HS256' }
  );

  return {
    token,
    expiresAt: new Date(Date.now() + config.accessTokenTtlSeconds * 1000),
  };
}

// Returns the payload, or null if the token is invalid, expired or not an access token
export function verifyAccessToken(token: string): AccessPayload | null {
  try {
    const decoded = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });

    if (
      typeof decoded === 'string' ||
      decoded.type !== 'access' ||
      typeof decoded.exp !== 'number'
    ) {
      return null;
    }

    const userId = Number(decoded.userId);

    if (!Number.isInteger(userId) || userId <= 0) {
      return null;
    }

    return { userId, exp: decoded.exp };
  } catch {
    return null;
  }
}

// ---- Refresh tokens (opaque, stored hashed, rotated on every use) ----

async function storeRefreshToken(userId: number, familyId: string) {
  const token = crypto.randomBytes(32).toString('base64url');

  await dataBase.execute(
    `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at)
     VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? DAY))`,
    [userId, familyId, hashToken(token), config.refreshTokenTtlDays]
  );

  return token;
}

// Start a new login session
export async function createRefreshToken(userId: number) {
  // Housekeeping: drop tokens that expired over a day ago
  await dataBase.execute('DELETE FROM refresh_tokens WHERE expires_at < NOW() - INTERVAL 1 DAY');

  return storeRefreshToken(userId, crypto.randomUUID());
}

// Exchange a refresh token for a new one.
// Returns null if the token is unknown, expired, revoked or reused.
// newToken is null when the token was just rotated by another tab: the browser
// already holds the newer cookie, so only a fresh access token is needed.
export async function rotateRefreshToken(token: string) {
  const connection = await dataBase.getConnection();

  try {
    await connection.beginTransaction();

    // FOR UPDATE: two refreshes with the same token run one after the other
    const [rows] = await connection.execute<RowDataPacket[]>(
      `SELECT id, user_id, family_id,
              revoked_at IS NOT NULL AS revoked,
              expires_at <= NOW() AS expired,
              rotated_at IS NOT NULL AS rotated,
              rotated_at > NOW() - INTERVAL ? SECOND AS in_grace
       FROM refresh_tokens
       WHERE token_hash = ?
       FOR UPDATE`,
      [ROTATION_GRACE_SECONDS, hashToken(token)]
    );

    const row = rows[0];

    if (!row || row.revoked || row.expired) {
      await connection.commit();
      return null;
    }

    if (row.rotated) {
      if (row.in_grace) {
        await connection.commit();
        return { userId: row.user_id as number, newToken: null };
      }

      // An old token came back long after it was replaced: someone may have
      // copied it. End that whole login session.
      await connection.execute(
        'UPDATE refresh_tokens SET revoked_at = NOW() WHERE family_id = ? AND revoked_at IS NULL',
        [row.family_id]
      );
      await connection.commit();
      return null;
    }

    await connection.execute(
      'UPDATE refresh_tokens SET rotated_at = NOW() WHERE id = ?',
      [row.id]
    );

    const newToken = crypto.randomBytes(32).toString('base64url');

    await connection.execute(
      `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at)
       VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? DAY))`,
      [row.user_id, row.family_id, hashToken(newToken), config.refreshTokenTtlDays]
    );

    await connection.commit();
    return { userId: row.user_id as number, newToken };

  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// Log out: revoke every token from the same login session
export async function revokeRefreshToken(token: string) {
  await dataBase.execute(
    `UPDATE refresh_tokens SET revoked_at = NOW()
     WHERE revoked_at IS NULL
       AND family_id = (SELECT family_id FROM (
             SELECT family_id FROM refresh_tokens WHERE token_hash = ?
           ) AS t)`,
    [hashToken(token)]
  );
}

// ---- Cookies ----

export function setAccessCookie(res: Response, access: { token: string; expiresAt: Date }) {
  res.cookie(ACCESS_COOKIE, access.token, {
    ...baseCookie(),
    path: '/',
    expires: access.expiresAt,
  });
}

export function setRefreshCookie(res: Response, token: string) {
  res.cookie(REFRESH_COOKIE, token, {
    ...baseCookie(),
    path: REFRESH_COOKIE_PATH,
    maxAge: config.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
  });
}

export function clearAuthCookies(res: Response) {
  res.clearCookie(ACCESS_COOKIE, { ...baseCookie(), path: '/' });
  res.clearCookie(REFRESH_COOKIE, { ...baseCookie(), path: REFRESH_COOKIE_PATH });
}

// Read one cookie from a raw Cookie header (Socket.IO has no cookie-parser)
export function readCookie(header: string | undefined, name: string) {
  for (const part of header?.split(';') ?? []) {
    const index = part.indexOf('=');

    if (index !== -1 && part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        return undefined;
      }
    }
  }

  return undefined;
}
