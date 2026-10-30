
import express, { type Application, type Request, type Response, type NextFunction } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import corsMiddleware from './middleware/corsMiddleware';
import { originCheck, createLimiters } from './middleware/securityMiddleware';
import config from './config';

import authRoutes from './routes/auth';
import users from './routes/users';
import conversations from './routes/conversations';

interface AppOptions {
  // Per-IP rate limits. Off by default in tests so they don't interfere.
  rateLimits?: boolean;
}

export function createApp({ rateLimits = !config.isTest }: AppOptions = {}): Application {
  const app = express();
  const limiters = createLimiters(rateLimits);

  // Behind a reverse proxy in production, so rate limits see the real client IP
  if (config.isProduction) {
    app.set('trust proxy', 1);
  }

  // Security headers. This is a JSON API, so it's the web app (another origin) that reads it.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(corsMiddleware);
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use('/api', limiters.api, originCheck);

  app.use('/api/auth', authRoutes(limiters));
  app.use('/api/users', users);
  app.use('/api/conversations', conversations);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'success', message: 'WebChat server is running.' });
  });

  // Unknown API routes get JSON, not Express's HTML page
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ status: 'error', message: 'Not found.' });
  });

  // Malformed JSON and anything unexpected: never leak stack traces
  app.use((error: { status?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large') {
      res.status(error.status ?? 400).json({ status: 'error', message: 'Invalid request body.' });
      return;
    }

    console.error('Unhandled error:', error);
    res.status(500).json({ status: 'error', message: 'Internal server error.' });
  });

  return app;
}
