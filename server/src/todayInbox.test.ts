import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'timer-today-inbox-'));
process.env.TIMER_DB = join(dir, 'test.db');

describe('Today inbox persistence', () => {
  let sqlite: import('better-sqlite3').Database;
  let db: typeof import('./db').db;
  let api: typeof import('./api').api;
  const send = (method: string, cookie: string, value: unknown) => ({
    method, headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(value),
  });
  async function user(id: string) {
    const { users, authSessions } = await import('./schema');
    const now = Date.now();
    db.insert(users).values({ id, email: `${id}@example.test`, passwordHash: 'x', createdAt: now }).run();
    db.insert(authSessions).values({ id: `sid_${id}`, userId: id, createdAt: now, expiresAt: now + 1e9 }).run();
    return `sid=sid_${id}`;
  }
  beforeAll(async () => {
    ({ sqlite, db } = await import('./db'));
    ({ api } = await import('./api'));
    sqlite.exec(`CREATE TABLE tasks (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, notes TEXT,
      date TEXT, done INTEGER NOT NULL DEFAULT 0, completed_at INTEGER,
      hidden_on TEXT, archived_at INTEGER, sort_order INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );`);
    sqlite.prepare("INSERT INTO tasks (id, user_id, title, created_at) VALUES ('old', 'legacy', 'Old', 1)").run();
    (await import('./db')).migrate();
  });
  afterAll(() => { sqlite.close(); rmSync(dir, { recursive: true, force: true }); });

  it('migrates existing tasks without changing their values', async () => {
    const columns = (sqlite.prepare('PRAGMA table_info(tasks)').all() as { name: string }[]).map((c) => c.name);
    expect(columns).toEqual(expect.arrayContaining(['project_id', 'status', 'snoozed_until']));
    (await import('./db')).migrate(); // migration is repeatable on an existing database
    expect(sqlite.prepare("SELECT title, project_id, status, snoozed_until FROM tasks WHERE id='old'").get())
      .toEqual({ title: 'Old', project_id: null, status: 'ready', snoozed_until: null });
  });

  it('authenticates project CRUD, isolates users, and clears assignments on deletion', async () => {
    const a = await user('today_a');
    const b = await user('today_b');
    expect((await api.request('/projects')).status).toBe(401);
    const createdResponse = await api.request('/projects', send('POST', a, { name: 'Work', sortOrder: 3 }));
    expect(createdResponse.status).toBe(201);
    const project = await createdResponse.json() as { id: string; name: string; sortOrder: number };
    expect(project).toMatchObject({ name: 'Work', sortOrder: 3 });
    expect((await (await api.request('/projects', { headers: { cookie: b } })).json())).toEqual([]);
    expect((await api.request(`/projects/${project.id}`, send('PATCH', b, { name: 'Stolen' }))).status).toBe(404);
    expect((await api.request(`/projects/${project.id}`, { method: 'DELETE', headers: { cookie: b } })).status).toBe(404);
    const renamed = await api.request(`/projects/${project.id}`, send('PATCH', a, { name: 'Home', sortOrder: 1 }));
    expect(await renamed.json()).toMatchObject({ name: 'Home', sortOrder: 1 });
    const task = await (await api.request('/tasks', send('POST', a, { title: 'T', projectId: project.id }))).json() as { id: string };
    expect((await api.request(`/projects/${project.id}`, { method: 'DELETE', headers: { cookie: a } })).status).toBe(200);
    const tasks = await (await api.request('/tasks', { headers: { cookie: a } })).json() as { id: string; projectId: string | null }[];
    expect(tasks.find((t) => t.id === task.id)?.projectId).toBeNull();
  });

  it('stores status and snooze independently and rejects foreign project assignments', async () => {
    const a = await user('today_c');
    const b = await user('today_d');
    const project = await (await api.request('/projects', send('POST', a, { name: 'A' }))).json() as { id: string };
    const until = Date.now() + 86400000;
    const createdResponse = await api.request('/tasks', send('POST', a, {
      title: 'Ship', projectId: project.id, status: 'in_progress', snoozedUntil: until,
    }));
    expect(createdResponse.status).toBe(201);
    const task = await createdResponse.json() as { id: string; status: string; snoozedUntil: number; projectId: string };
    expect(task).toMatchObject({ projectId: project.id, status: 'in_progress', snoozedUntil: until });
    const patched = await (await api.request(`/tasks/${task.id}`, send('PATCH', a, { done: true, snoozedUntil: null }))).json();
    expect(patched).toMatchObject({ done: true, status: 'in_progress', snoozedUntil: null });
    expect((await api.request('/tasks', send('POST', b, { title: 'No', projectId: project.id }))).status).toBe(400);
    expect((await api.request(`/tasks/${task.id}`, send('PATCH', b, { status: 'ready' }))).status).toBe(404);
    const own = await (await api.request('/tasks', send('POST', b, { title: 'Mine' }))).json() as { id: string };
    expect((await api.request(`/tasks/${own.id}`, send('PATCH', b, { projectId: project.id }))).status).toBe(400);
    expect((await api.request(`/tasks/${own.id}`, send('PATCH', b, { status: 'settled' }))).status).toBe(400);
  });
});
