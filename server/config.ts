
import 'dotenv/config';

// All server settings come from the environment (server/.env in development).
// Missing required values stop the server at startup instead of failing later.

function required(name: string) {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable ${name}. See server/.env.example.`);
  }

  return value;
}

const nodeEnv = process.env.NODE_ENV ?? 'development';

const config = {
  nodeEnv,
  isProduction: nodeEnv === 'production',
  isTest: nodeEnv === 'test',

  port: Number(process.env.PORT ?? 3000),

  // The web app's address. Used for CORS, Socket.IO and the CSRF origin check.
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',

  db: {
    host: required('DB_HOST'),
    user: required('DB_USER'),
    password: process.env.DB_PASSWORD ?? '',
    database: required('DB_NAME'),
  },

  jwtSecret: required('JWT_SECRET'),

  // Password hashing cost. Deliberately slow; lowered only so tests run fast.
  bcryptRounds: nodeEnv === 'test' ? 4 : 12,

  // Short-lived access token (JWT cookie) and long-lived refresh token (opaque cookie)
  accessTokenTtlSeconds: 15 * 60,
  refreshTokenTtlDays: 30,
};

if (!Number.isInteger(config.port) || config.port <= 0) {
  throw new Error(`PORT must be a positive number, got "${process.env.PORT}".`);
}

if (config.isProduction && config.jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters in production.');
}

export default config;
