
import type { Request, Response, NextFunction } from 'express';
import { ACCESS_COOKIE, verifyAccessToken } from '../auth/tokens';

export interface AuthenticatedRequest extends Request {
  userId?: number;
  // When the current access token expires (seconds since the epoch)
  tokenExp?: number;
}

// Requires a valid access token in the httpOnly cookie
const authMiddleware = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void => {
  const token: unknown = req.cookies?.[ACCESS_COOKIE];

  if (typeof token !== 'string' || !token) {
    res.status(401).json({
      status: 'error',
      message: 'Authentication is required.',
    });
    return;
  }

  // Verify the token's signature and expiration
  const payload = verifyAccessToken(token);

  if (!payload) {
    res.status(401).json({
      status: 'error',
      message: 'Invalid or expired authentication token.',
    });
    return;
  }

  // Attach the authenticated user's ID to the request
  req.userId = payload.userId;
  req.tokenExp = payload.exp;

  // Continue to the next middleware or route
  next();
};

export default authMiddleware;
