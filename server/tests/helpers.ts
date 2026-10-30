import request from 'supertest';
import type { Application } from 'express';
import dataBase from '../Db';
import config from '../config';

export const ORIGIN = config.clientOrigin;
export const PASSWORD = 'password123';

// Wipe every table between tests
export async function resetDatabase() {
  if (config.db.database !== 'web_chat_test') {
    throw new Error('Refusing to wipe a database that is not web_chat_test.');
  }

  await dataBase.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const table of ['message_reads', 'messages', 'conversation_members', 'conversations', 'refresh_tokens', 'users']) {
    await dataBase.query(`TRUNCATE TABLE ${table}`);
  }
  await dataBase.query('SET FOREIGN_KEY_CHECKS = 1');
}

// A browser-like client: keeps cookies and sends our Origin on every request
export function client(app: Application) {
  return request.agent(app).set('Origin', ORIGIN);
}

export async function registerUser(app: Application, username: string) {
  const res = await client(app)
    .post('/api/auth/register')
    .send({ username, email: `${username}@test.local`, password: PASSWORD, confirmPassword: PASSWORD });

  if (res.status !== 201) {
    throw new Error(`Register failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
}

// Registers and logs in. Returns the logged-in agent, the user and the raw cookies.
export async function loginUser(app: Application, username: string) {
  await registerUser(app, username);

  const agent = client(app);
  const res = await agent
    .post('/api/auth/login')
    .send({ email: `${username}@test.local`, password: PASSWORD });

  if (res.status !== 200) {
    throw new Error(`Login failed: ${res.status} ${JSON.stringify(res.body)}`);
  }

  return {
    agent,
    user: res.body.user as { id: number; username: string },
    cookies: getCookies(res),
  };
}

// name -> { value, attributes } from a response's Set-Cookie headers
export function getCookies(res: request.Response) {
  const header = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookies: Record<string, { value: string; attributes: string }> = {};

  for (const line of header ?? []) {
    const [pair, ...rest] = line.split(';');
    const index = pair.indexOf('=');
    cookies[pair.slice(0, index)] = { value: pair.slice(index + 1), attributes: rest.join(';') };
  }

  return cookies;
}
