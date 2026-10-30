# WebChat

A real-time messaging app with private and group chats, typing indicators, read receipts and online status.

- **Client:** React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query, Socket.IO client
- **Server:** Node.js, Express 5, Socket.IO, MySQL 8 (`mysql2`)
- **Auth:** httpOnly cookies. A 15-minute JWT access token plus a 30-day refresh token that is rotated on every use.

## Project layout

```
client/   React web app (Vite dev server on :5173)
server/   Express API + Socket.IO (on :3000)
  schema.sql   database tables
  tests/       API and socket tests (run against a separate test database)
```

The design tokens and accessibility rules are in [client/DESIGN.md](client/DESIGN.md).

## Getting started

You need **Node.js 22+** and **MySQL 8+**.

### 1. Database

Create the database, then run the schema. It's safe to run again; it only creates missing tables.

```bash
mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS web_chat"
mysql -u root -p web_chat < server/schema.sql
```

### 2. Server

```bash
cd server
cp .env.example .env     # then fill in DB_PASSWORD and JWT_SECRET
npm install
npm run dev              # http://localhost:3000, restarts on file changes
```

To generate a `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

### 3. Client

```bash
cd client
cp .env.example .env
npm install
npm run dev              # http://localhost:5173
```

## Scripts

| Folder | Command | What it does |
|---|---|---|
| server | `npm run dev` | Start with auto-restart |
| server | `npm start` | Start without watching |
| server | `npm run typecheck` | Type-check |
| server | `npm test` | Run the tests (creates and wipes the `web_chat_test` database) |
| client | `npm run dev` | Start the Vite dev server |
| client | `npm run build` | Type-check and build for production into `dist/` |
| client | `npm run lint` | Lint with oxlint |
| client | `npm test` | Run the tests |

## Environment variables

**server/.env**

| Variable | Example | Notes |
|---|---|---|
| `PORT` | `3000` | |
| `CLIENT_ORIGIN` | `http://localhost:5173` | The web app's address. Used for CORS, Socket.IO and the CSRF check |
| `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | | MySQL connection |
| `JWT_SECRET` | | Required. At least 32 characters in production |
| `NODE_ENV` | `production` | Turns on `Secure` cookies and trusts one reverse proxy |

**client/.env**

| Variable | Example |
|---|---|
| `VITE_API_URL` | `http://localhost:3000` |

Never commit `.env` files. Only the `.env.example` templates belong in git.

## Security

- Tokens are only in httpOnly, `SameSite=Lax` cookies. Page scripts can't read them.
- Requests that change something must come from `CLIENT_ORIGIN` (CSRF protection). Socket.IO checks the origin too.
- Refresh tokens are stored hashed. Reusing an old one ends that login session.
- Rate limits:
  - 10 failed logins per 15 minutes
  - 10 sign-ups per hour
  - 300 API requests per minute
  - 20 chat messages per 10 seconds for each connection
- `helmet` security headers, a 100kb request body limit, and no stack traces in responses.

## Before deploying

- Set `NODE_ENV=production`, a strong `JWT_SECRET`, and the real `CLIENT_ORIGIN` and `VITE_API_URL`.
- Serve both over HTTPS. Keep the app and the API on the same site (e.g. `app.example.com` and
  `api.example.com`) so the `SameSite=Lax` cookies are sent.
- Run the API behind a reverse proxy. It trusts one proxy hop for client IPs.
