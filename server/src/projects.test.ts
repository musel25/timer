import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'timer-projects-'));
process.env.TIMER_DB = join(dir, 'test.db');

type Row = { id: string; [key: string]: unknown };

describe('project notes and organization', () => {
  let sqlite: import('better-sqlite3').Database;
  let api: typeof import('./api').api;
  const send = (method: string, account: string, path: string, value?: unknown) => api.request(path, {
    method, headers: { cookie: `sid=${account}`, 'content-type': 'application/json' },
    ...(value === undefined ? {} : { body: JSON.stringify(value) }),
  });
  const make = async (account: string, path: string, value: unknown) => {
    const response = await send('POST', account, path, value);
    expect(response.status).toBe(201);
    return await response.json() as Row;
  };
  const list = async (account: string, path: string) => await (await send('GET', account, path)).json() as Row[];

  beforeAll(async () => {
    const mod = await import('./db');
    sqlite = mod.sqlite;
    mod.migrate();
    ({ api } = await import('./api'));
    for (const id of ['a', 'b']) {
      sqlite.prepare('INSERT INTO users VALUES (?, ?, ?, ?)').run(id, `${id}@example.test`, 'x', 0);
      sqlite.prepare('INSERT INTO auth_sessions (id,user_id,created_at,expires_at) VALUES (?, ?, ?, ?)').run(id, id, 0, Date.now() + 1e9);
    }
  });
  afterAll(() => { sqlite.close(); rmSync(dir, { recursive: true, force: true }); });

  it('creates active projects and saves the brief, status, look and sections', async () => {
    const project = await make('a', '/projects', { name: 'Studio' });
    expect(project).toMatchObject({ brief: null, status: 'active', color: null, emoji: null, sections: [] });
    const patch = { brief: 'Goal\nhttps://example.test', status: 'on_hold', color: 'teal', emoji: '🎙️', sections: [{ id: 's1', name: 'Research' }] };
    const saved = await send('PATCH', 'a', `/projects/${project.id}`, patch);
    expect(await saved.json()).toMatchObject({ name: 'Studio', ...patch });
    expect((await list('a', '/projects')).find((row) => row.id === project.id)).toMatchObject(patch);
  });

  it.each([
    { status: 'paused' }, { color: 'plaid' }, { emoji: 'x'.repeat(17) }, { brief: 'x'.repeat(20_001) },
    { sections: [{ id: 's', name: ' ' }] }, { sections: [{ id: 's', name: 'A' }, { id: 's', name: 'B' }] }, {},
  ])('rejects invalid project changes %#', async (patch) => {
    const project = await make('a', '/projects', { name: 'Valid' });
    expect((await send('PATCH', 'a', `/projects/${project.id}`, patch)).status).toBe(400);
  });

  it('reorders only the signed-in account’s projects', async () => {
    const first = await make('a', '/projects', { name: 'First', sortOrder: 100 });
    const second = await make('a', '/projects', { name: 'Second', sortOrder: 101 });
    const foreign = await make('b', '/projects', { name: 'Foreign', sortOrder: 7 });
    expect((await api.request('/projects/reorder', { method: 'POST' })).status).toBe(401);
    expect((await send('POST', 'a', '/projects/reorder', { ids: 'no' })).status).toBe(400);
    expect((await send('POST', 'a', '/projects/reorder', { ids: [second.id, foreign.id, first.id, 'gone'] })).status).toBe(200);
    const order = (await list('a', '/projects')).map((row) => row.id);
    expect(order.indexOf(second.id)).toBeLessThan(order.indexOf(first.id));
    expect((await list('b', '/projects'))[0]).toMatchObject({ id: foreign.id, sortOrder: 7 });
  });

  it('keeps notes when their project is deleted and rejects foreign projects', async () => {
    const project = await make('a', '/projects', { name: 'Garden' });
    const note = await make('a', '/notes', { text: 'Buy seeds', projectId: project.id });
    expect(note.projectId).toBe(project.id);
    const loose = await make('a', '/notes', { text: 'Loose' });
    expect(loose.projectId).toBeNull();
    expect(await (await send('PATCH', 'a', `/notes/${loose.id}`, { projectId: project.id })).json()).toMatchObject({ projectId: project.id });
    expect((await send('POST', 'b', '/notes', { text: 'No', projectId: project.id })).status).toBe(400);
    const own = await make('b', '/notes', { text: 'Mine' });
    expect((await send('PATCH', 'b', `/notes/${own.id}`, { projectId: project.id })).status).toBe(400);
    expect((await send('DELETE', 'a', `/projects/${project.id}`)).status).toBe(200);
    const notes = await list('a', '/notes');
    for (const { id } of [note, loose]) expect(notes.find((row) => row.id === id)).toMatchObject({ projectId: null });
  });

  it('stores a task section and clears it when the task changes project', async () => {
    const section = { id: 's1', name: 'Build' };
    const one = await make('a', '/projects', { name: 'One', sections: [section] });
    const two = await make('a', '/projects', { name: 'Two', sections: [section] });
    const task = await make('a', '/tasks', { title: 'T', projectId: one.id, sectionId: 's1' });
    expect(task.sectionId).toBe('s1');
    const patch = async (value: unknown) => await (await send('PATCH', 'a', `/tasks/${task.id}`, value)).json();
    expect(await patch({ title: 'Renamed', projectId: one.id })).toMatchObject({ sectionId: 's1' });
    expect(await patch({ projectId: two.id })).toMatchObject({ projectId: two.id, sectionId: null });
    expect(await patch({ projectId: one.id, sectionId: 's1' })).toMatchObject({ sectionId: 's1' });
    await send('DELETE', 'a', `/projects/${one.id}`);
    expect((await list('a', '/tasks')).find((row) => row.id === task.id)).toMatchObject({ projectId: null, sectionId: null });
  });

  it('round-trips project details in backups, accepts old ones and drops foreign note links', async () => {
    const project = await make('b', '/projects', { name: 'Backup', brief: 'Why', status: 'done', color: 'rose', emoji: '🌱', sections: [{ id: 's', name: 'Later' }] });
    const note = await make('b', '/notes', { text: 'Linked', projectId: project.id });
    const task = await make('b', '/tasks', { title: 'Sectioned', projectId: project.id, sectionId: 's' });
    const dump = await (await send('GET', 'b', '/export')).json();
    for (const [table, id] of [['projects', project.id], ['notes', note.id], ['tasks', task.id]]) sqlite.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
    expect((await send('POST', 'b', '/import', dump)).status).toBe(200);
    expect((await list('b', '/projects')).find((row) => row.id === project.id)).toEqual(project);
    expect((await list('b', '/notes')).find((row) => row.id === note.id)).toEqual(note);
    expect((await list('b', '/tasks')).find((row) => row.id === task.id)).toMatchObject({ sectionId: 's' });
    expect((await send('POST', 'a', '/import', {
      projects: [{ id: 'old-project', name: 'Old', sortOrder: 1 }],
      notes: [{ id: 'old-note', text: 'Old', createdAt: 0, updatedAt: 0 }, { id: 'foreign-note', text: 'F', projectId: project.id, createdAt: 0, updatedAt: 0 }],
    })).status).toBe(200);
    expect((await list('a', '/projects')).find((row) => row.id === 'old-project')).toMatchObject({ status: 'active', sections: [], brief: null });
    const notes = await list('a', '/notes');
    for (const id of ['old-note', 'foreign-note']) expect(notes.find((row) => row.id === id)).toMatchObject({ projectId: null });
  });
});
