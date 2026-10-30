
import { Router } from 'express';
import { register, login, refresh, logout, registerValidation, loginValidation, getMe } from '../controllers/authController';
import authMiddleware from '../middleware/authMiddleware';
import type { RequestHandler } from 'express';

// Rate limiters are passed in by createApp, so tests can turn them off
export interface AuthLimiters {
  login: RequestHandler;
  register: RequestHandler;
  refresh: RequestHandler;
}

export default function authRoutes(limiters: AuthLimiters) {
  const router = Router();

  router.post('/register', limiters.register, registerValidation, register);

  router.post('/login', limiters.login, loginValidation, login);

  router.post('/refresh', limiters.refresh, refresh);

  router.post('/logout', logout);

  router.get('/me', authMiddleware, getMe);

  return router;
}
