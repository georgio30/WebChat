
import type { Request, Response, NextFunction, RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import config from '../config';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// CSRF protection. Cookies are sent automatically, so a request that changes
// something must prove it comes from our web app: its Origin (or Referer) must
// be CLIENT_ORIGIN. SameSite=Lax cookies are the first line; this is the second.
export function originCheck(req: Request, res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  const origin = req.get('origin') ?? originOf(req.get('referer'));

  if (origin !== config.clientOrigin) {
    res.status(403).json({
      status: 'error',
      message: 'Request origin not allowed.',
    });
    return;
  }

  next();
}

function originOf(url: string | undefined) {
  try {
    return url ? new URL(url).origin : undefined;
  } catch {
    return undefined;
  }
}

function limiter(windowMinutes: number, limit: number, message: string, onlyFailures = false) {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    // Count only failed attempts (e.g. wrong passwords), so normal use isn't throttled
    skipSuccessfulRequests: onlyFailures,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { status: 'error', message },
  });
}

const allowAll: RequestHandler = (_req, _res, next) => next();

// Per-IP limits. Pass enabled=false to switch them off (used by most tests).
export function createLimiters(enabled: boolean) {
  if (!enabled) {
    return { api: allowAll, login: allowAll, register: allowAll, refresh: allowAll };
  }

  return {
    // Every API route
    api: limiter(1, 300, 'Too many requests. Please slow down.'),
    // 10 failed logins per 15 minutes slows down password guessing
    login: limiter(15, 10, 'Too many failed login attempts. Try again in 15 minutes.', true),
    register: limiter(60, 10, 'Too many accounts created. Try again later.'),
    refresh: limiter(15, 60, 'Too many requests. Please slow down.'),
  };
}
