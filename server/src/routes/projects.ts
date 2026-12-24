import { Hono } from 'hono';
import { z } from 'zod';
import { and, asc, eq } from 'drizzle-orm';
import { db } from '../db';
import { notes, projects, tasks } from '../schema';
import { newId } from '../auth';
import { body, uid, type ApiEnv } from './shared';

export const routes = new Hono<ApiEnv>();
const projectInput = z.object({
  name: z.string().trim().min(1),
  brief: z.string().max(20_000).nullable().optional(),
  status: z.enum(['active', 'on_hold', 'done']).optional(),
  color: z.enum(['violet', 'blue', 'cyan', 'teal', 'green', 'amber', 'rose', 'indigo']).nullable().optional(),
  emoji: z.string().trim().min(1).max(16).nullable().optional(),
  sections: z.array(z.object({ id: z.string().min(1), name: z.string().trim().min(1).max(100) })).max(50)
    .refine((rows) => new Set(rows.map((row) => row.id)).size === rows.length).optional(),
  sortOrder: z.number().int().optional(),
});

routes.get('/projects', (c) => c.json(db.select().from(projects).where(eq(projects.userId, uid(c)))
  .orderBy(asc(projects.sortOrder), asc(projects.name)).all()));

routes.post('/projects', async (c) => {
  const p = projectInput.safeParse(await body(c));
  if (!p.success) return c.json({ error: 'invalid_input' }, 400);
  const row = {
    id: newId(), userId: uid(c), name: p.data.name, brief: p.data.brief ?? null,
    status: p.data.status ?? 'active', color: p.data.color ?? null, emoji: p.data.emoji ?? null,
    sections: p.data.sections ?? [], sortOrder: p.data.sortOrder ?? Date.now(),
  };
  db.insert(projects).values(row).run();
  return c.json(row, 201);
});

/** `ids` is the full project order. Unknown or foreign ids are skipped. */
routes.post('/projects/reorder', async (c) => {
  const p = z.object({ ids: z.array(z.string()) }).safeParse(await body(c));
  if (!p.success) return c.json({ error: 'invalid_input' }, 400);
  const u = uid(c);
  db.transaction((tx) => p.data.ids.forEach((id, sortOrder) => {
    tx.update(projects).set({ sortOrder }).where(and(eq(projects.id, id), eq(projects.userId, u))).run();
  }));
  return c.json({ ok: true });
});

routes.patch('/projects/:id', async (c) => {
  const p = projectInput.partial().safeParse(await body(c));
  if (!p.success || Object.keys(p.data).length === 0) return c.json({ error: 'invalid_input' }, 400);
  const id = c.req.param('id');
  const u = uid(c);
  const res = db.update(projects).set(p.data).where(and(eq(projects.id, id), eq(projects.userId, u))).run();
  if (res.changes === 0) return c.json({ error: 'not_found' }, 404);
  return c.json(db.select().from(projects).where(and(eq(projects.id, id), eq(projects.userId, u))).get());
});

routes.delete('/projects/:id', (c) => {
  const id = c.req.param('id');
  const u = uid(c);
  const deleted = db.transaction((tx) => {
    const result = tx.delete(projects).where(and(eq(projects.id, id), eq(projects.userId, u))).run();
    if (result.changes) {
      tx.update(tasks).set({ projectId: null, sectionId: null })
        .where(and(eq(tasks.userId, u), eq(tasks.projectId, id))).run();
      tx.update(notes).set({ projectId: null })
        .where(and(eq(notes.userId, u), eq(notes.projectId, id))).run();
    }
    return result.changes;
  });
  return deleted ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404);
});
