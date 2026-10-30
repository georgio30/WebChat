import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';
import dataBase from '../Db';
import { client, getCookies, loginUser, registerUser, resetDatabase, ORIGIN, PASSWORD } from './helpers';

const app = createApp();

beforeEach(resetDatabase);
afterAll(() => dataBase.end());

describe('register', () => {
  it('creates an account', async () => {
    const res = await client(app)
      .post('/api/auth/register')
      .send({ username: 'alice', email: 'alice@test.local', password: PASSWORD, confirmPassword: PASSWORD });

    expect(res.status).toBe(201);
  });

  it('rejects invalid input with per-field errors', async () => {
    const res = await client(app)
      .post('/api/auth/register')
      .send({ username: '', email: 'not-an-email', password: 'short', confirmPassword: 'other' });

    expect(res.status).toBe(400);
    const fields = res.body.errors.map((e: { path: string }) => e.path);
    expect(fields).toEqual(expect.arrayContaining(['username', 'email', 'password', 'confirmPassword']));
  });

  it('reports a taken username and email, ignoring letter case', async () => {
    await registerUser(app, 'alice');

    const res = await client(app)
      .post('/api/auth/register')
      .send({ username: 'ALICE', email: 'alice@test.local', password: PASSWORD, confirmPassword: PASSWORD });

    expect(res.status).toBe(409);
    expect(res.body.errors).toEqual([
      { path: 'username', msg: 'Username is already taken.' },
      { path: 'email', msg: 'Email is already registered.' },
    ]);
  });
});

describe('login', () => {
  it('sets httpOnly cookies and never returns a token in the body', async () => {
    await registerUser(app, 'alice');

    const res = await client(app)
      .post('/api/auth/login')
      .send({ email: 'alice@test.local', password: PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ username: 'alice' });
    expect(res.body.accessExpiresAt).toBeDefined();
    expect(JSON.stringify(res.body)).not.toMatch(/token"/);

    const cookies = getCookies(res);
    expect(cookies.wc_access.attributes).toMatch(/HttpOnly/);
    expect(cookies.wc_access.attributes).toMatch(/SameSite=Lax/);
    expect(cookies.wc_refresh.attributes).toMatch(/HttpOnly/);
    expect(cookies.wc_refresh.attributes).toMatch(/Path=\/api\/auth/);
  });

  it('rejects a wrong password', async () => {
    await registerUser(app, 'alice');

    const res = await client(app)
      .post('/api/auth/login')
      .send({ email: 'alice@test.local', password: 'wrong-password' });

    expect(res.status).toBe(401);
    expect(res.headers['set-cookie']).toBeUndefined();
  });
});

describe('CSRF origin check', () => {
  it('blocks state-changing requests without our Origin', async () => {
    await registerUser(app, 'alice');

    const noOrigin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'alice@test.local', password: PASSWORD });
    const otherSite = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ email: 'alice@test.local', password: PASSWORD });

    expect(noOrigin.status).toBe(403);
    expect(otherSite.status).toBe(403);
  });

  it('accepts a matching Referer when Origin is missing', async () => {
    await registerUser(app, 'alice');

    const res = await request(app)
      .post('/api/auth/login')
      .set('Referer', `${ORIGIN}/login`)
      .send({ email: 'alice@test.local', password: PASSWORD });

    expect(res.status).toBe(200);
  });
});

describe('/me', () => {
  it('returns the user for a logged-in client', async () => {
    const { agent } = await loginUser(app, 'alice');

    const res = await agent.get('/api/auth/me');

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ username: 'alice' });
    expect(res.body.user.password_hash).toBeUndefined();
  });

  it('rejects requests without a cookie, or with a forged one', async () => {
    const none = await request(app).get('/api/auth/me');
    const forged = await request(app).get('/api/auth/me').set('Cookie', 'wc_access=forged.jwt.value');

    expect(none.status).toBe(401);
    expect(forged.status).toBe(401);
  });
});

describe('refresh tokens', () => {
  it('rotates the refresh token and issues a new access token', async () => {
    const { agent, cookies } = await loginUser(app, 'alice');

    const res = await agent.post('/api/auth/refresh');

    expect(res.status).toBe(200);
    const next = getCookies(res);
    expect(next.wc_access).toBeDefined();
    expect(next.wc_refresh.value).not.toBe(cookies.wc_refresh.value);
  });

  it('lets a just-rotated token through once more (two tabs refreshing together)', async () => {
    const { agent, cookies } = await loginUser(app, 'alice');
    await agent.post('/api/auth/refresh');

    // The second tab still sends the old cookie
    const res = await client(app)
      .post('/api/auth/refresh')
      .set('Cookie', `wc_refresh=${cookies.wc_refresh.value}`);

    expect(res.status).toBe(200);
    // No new refresh cookie: the browser already has the newer one
    expect(getCookies(res).wc_refresh).toBeUndefined();
  });

  it('treats an old token reused after the grace period as theft and ends the session', async () => {
    const { agent, cookies } = await loginUser(app, 'alice');
    const rotated = await agent.post('/api/auth/refresh');
    const current = getCookies(rotated).wc_refresh.value;

    // Pretend the rotation happened two minutes ago
    await dataBase.query('UPDATE refresh_tokens SET rotated_at = NOW() - INTERVAL 2 MINUTE WHERE rotated_at IS NOT NULL');

    const stolen = await client(app)
      .post('/api/auth/refresh')
      .set('Cookie', `wc_refresh=${cookies.wc_refresh.value}`);
    expect(stolen.status).toBe(401);

    // The legitimate, newest token is revoked too
    const legit = await client(app)
      .post('/api/auth/refresh')
      .set('Cookie', `wc_refresh=${current}`);
    expect(legit.status).toBe(401);
  });

  it('rejects a missing or unknown refresh token', async () => {
    const none = await client(app).post('/api/auth/refresh');
    const unknown = await client(app).post('/api/auth/refresh').set('Cookie', 'wc_refresh=nope');

    expect(none.status).toBe(401);
    expect(unknown.status).toBe(401);
  });
});

describe('logout', () => {
  it('clears the cookies and revokes the session', async () => {
    const { agent, cookies } = await loginUser(app, 'alice');

    const res = await agent.post('/api/auth/logout');
    expect(res.status).toBe(200);

    expect((await agent.get('/api/auth/me')).status).toBe(401);

    const reuse = await client(app)
      .post('/api/auth/refresh')
      .set('Cookie', `wc_refresh=${cookies.wc_refresh.value}`);
    expect(reuse.status).toBe(401);
  });
});

describe('rate limiting', () => {
  it('blocks repeated failed logins', async () => {
    const limitedApp = createApp({ rateLimits: true });
    await registerUser(limitedApp, 'alice');

    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const res = await client(limitedApp)
        .post('/api/auth/login')
        .send({ email: 'alice@test.local', password: 'wrong-password' });
      statuses.push(res.status);
    }

    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});

describe('security headers', () => {
  it('sends helmet headers', async () => {
    const res = await request(app).get('/api/health');

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
