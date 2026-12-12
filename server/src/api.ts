import { grind } from './grind';
import { Hono } from 'hono';
import { z } from 'zod';
import { and, asc, desc, eq, gte, isNull, lte, ne, sql } from 'drizzle-orm';
import { db } from './db';
import { desktops, habitGroups, habits, notes, projects, restDays, sessions, taskAttachments, tasks, timers, userSettings, users, vacationDays } from './schema';
import {
  createSession, currentUserId, destroySession, hashPassword, newId, requireAuth, verifyPassword,
} from './auth';
import { DEFAULT_SETTINGS } from './seed';
import { calendar } from './calendar';
import { queueTaskDelete, queueTaskSync } from './gcalSync';
import { datesInclusive } from './range';

type Env = { Variables: { userId: string } };

export const api = new Hono<Env>();
api.route('/grind', grind);

/* ---------- helpers ---------- */
const uid = (c: any) => c.get('userId') as string;
async function body(c: any) {
  try { return await c.req.json(); } catch { return {}; }
}

/* ---------- health ---------- */
api.get('/health', (c) => c.json({ ok: true }));

/* ---------- auth ---------- */
api.post('/auth/login', async (c) => {
  // Note: login email is just an identifier we look up — avoid zod's .email()
  // validator (its regex rejects some valid addresses, e.g. gmail.com).
  const parsed = z.object({ email: z.string().min(1), password: z.string().min(1) }).safeParse(await body(c));
  if (!parsed.success) return c.json({ error: 'invalid_input' }, 400);
  const email = parsed.data.email.toLowerCase();
  const user = db.select().from(users).where(eq(users.email, email)).get();
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    return c.json({ error: 'invalid_credentials' }, 401);
  }
  createSession(c, user.id);
  return c.json({ user: { id: user.id, email: user.email } });
});

api.post('/auth/logout', (c) => {
  destroySession(c);
  return c.json({ ok: true });
});

api.get('/auth/me', (c) => {
  const userId = currentUserId(c);
  if (!userId) return c.json({ user: null });
  const user = db.select().from(users).where(eq(users.id, userId)).get();
  return c.json({ user: user ? { id: user.id, email: user.email } : null });
});

api.use('/auth/change-password', requireAuth);
api.post('/auth/change-password', async (c) => {
  const p = z.object({ current: z.string().min(1), next: z.string().min(6) }).safeParse(await body(c));
  if (!p.success) return c.json({ error: 'invalid_input' }, 400);
  const user = db.select().from(users).where(eq(users.id, uid(c))).get();
  if (!user || !verifyPassword(p.data.current, user.passwordHash)) return c.json({ error: 'invalid_credentials' }, 401);
  db.update(users).set({ passwordHash: hashPassword(p.data.next) }).where(eq(users.id, user.id)).run();
  return c.json({ ok: true });
});

/* ---------- everything below requires auth ---------- */
api.use('/timers', requireAuth); api.use('/timers/*', requireAuth);
api.use('/habits', requireAuth); api.use('/habits/*', requireAuth);
api.use('/habit-groups', requireAuth); api.use('/habit-groups/*', requireAuth);
api.use('/sessions', requireAuth); api.use('/sessions/*', requireAuth);
api.use('/rest-days', requireAuth); api.use('/rest-days/*', requireAuth);
api.use('/vacation-days', requireAuth); api.use('/vacation-days/*', requireAuth);
api.use('/settings', requireAuth);
api.use('/export', requireAuth); api.use('/import', requireAuth);
api.use('/tasks', requireAuth); api.use('/tasks/*', requireAuth);
api.use('/projects', requireAuth); api.use('/projects/*', requireAuth);
api.use('/notes', requireAuth); api.use('/notes/*', requireAuth);
api.use('/desktops', requireAuth); api.use('/desktops/*', requireAuth);
api.use('/attachments', requireAuth); api.use('/attachments/*', requireAuth);
api.use('/calendar', requireAuth); api.use('/calendar/*', requireAuth);

/* ---------- timers ---------- */
const timerInput = z.object({
  name: z.string().min(1),
  type: z.enum(['simple', 'interval', 'pomodoro']),
  config: z.any(),
  sortOrder: z.number().int().optional(),
  archived: z.boolean().optional(),
});

api.get('/timers', (c) =>
  c.json(db.select().from(timers).where(eq(timers.userId, uid(c))).orderBy(asc(timers.sortOrder), asc(timers.createdAt)).all()));

api.post('/timers', async (c) => {
  const p = timerInput.safeParse(await body(c));
  if (!p.success) return c.json({ error: 'invalid_input' }, 400);
  const now = Date.now();
  const row = {
    id: newId(), userId: uid(c), name: p.data.name, type: p.data.type, config: p.data.config,
    sortOrder: p.data.sortOrder ?? now, archived: p.data.archived ?? false, createdAt: now, updatedAt: now,
  };
  db.insert(timers).values(row).run();
  return c.json(row, 201);
});

api.patch('/timers/:id', async (c) => {
  const id = c.req.param('id');
  const p = timerInput.partial().safeParse(await body(c));
  if (!p.success) return c.json({ error: 'invalid_input' }, 400);
  const res = db.update(timers).set({ ...p.data, updatedAt: Date.now() })
    .where(and(eq(timers.id, id), eq(timers.userId, uid(c)))).run();
  if (res.changes === 0) return c.json({ error: 'not_found' }, 404);
  return c.json(db.select().from(timers).where(eq(timers.id, id)).get());
});

api.delete('/timers/:id', (c) => {
  db.delete(timers).where(and(eq(timers.id, c.req.param('id')), eq(timers.userId, uid(c)))).run();
  return c.json({ ok: true });
});

/* ---------- habit groups ---------- */
const groupInput = z.object({
  name: z.string().min(1),
  emoji: z.string().nullable().optional(),
  weekdaysOnly: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

api.get('/habit-groups', (c) =>
  c.json(db.select().from(habitGroups).where(eq(habitGroups.userId, uid(c))).orderBy(asc(habitGroups.sortOrder)).all()));

api.post('/habit-groups', async (c) => {
  const p = groupInput.safeParse(await body(c));
  if (!p.success) return c.json({ error: 'invalid_input' }, 400);
  const row = { id: newId(), userId: uid(c), name: p.data.name, emoji: p.data.emoji ?? null, weekdaysOnly: p.data.weekdaysOnly ?? false, sortOrder: p.data.sortOrder ?? 0 };
  db.insert(habitGroups).values(row).run();
  return c.json(row, 201);
});

api.patch('/habit-groups/:id', async (c) => {
  const id = c.req.param('id');
  const p = groupInput.partial().safeParse(await body(c));
  if (!p.success) return c.json({ error: 'invalid_input' }, 400);
  const res = db.update(habitGroups).set(p.data).where(and(eq(habitGroups.id, id), eq(habitGroups.userId, uid(c)))).run();
  if (res.changes === 0) return c.json({ error: 'not_found' }, 404);
  return c.json(db.select().from(habitGroups).where(eq(habitGroups.id, id)).get());
});

api.delete('/habit-groups/:id', (c) => {
  const id = c.req.param('id');
  // Detach habits from the deleted group rather than deleting them.
  db.update(habits).set({ groupId: null }).where(and(eq(habits.groupId, id), eq(habits.userId, uid(c)))).run();
  db.delete(habitGroups).where(and(eq(habitGroups.id, id), eq(habitGroups.userId, uid(c)))).run();
  return c.json({ ok: true });
});

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/* ---------- habits ---------- */
export const habitInput = z.object({
  groupId: z.string().nullable().optional(),
  name: z.string().min(1),
  emoji: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  kind: z.enum(['time', 'abstain', 'check']).optional(),
  cadence: z.enum(['daily', 'weekly', 'monthly']).optional(),
  anchor: z.number().int().min(0).max(31).nullable().optional(),
  anchorWeek: z.number().int().min(1).max(5).nullable().optional(),
  targetCount: z.number().int().min(1).max(31).optional(),
  template: z.string().max(40).nullable().optional(),
  durations: z.array(z.number().int().positive()).min(1),
  defaultDurationMin: z.number().int().positive().nullable().optional(),
  dailyGoalMin: z.number().int().positive().nullable().optional(),
  weekendGoalMin: z.number().int().positive().nullable().optional(),
  // 0 is a real answer here — "this habit takes vacation days off" — so it
  // must survive validation, unlike the other goals where 0 means "unset".
  vacationGoalMin: z.number().int().nonnegative().nullable().optional(),
  sortOrder: z.number().int().optional(),
  archived: z.boolean().optional(),
  hiddenOn: z.string().regex(DATE_RE).nullable().optional(),
});

api.get('/habits', (c) =>
  c.json(db.select().from(habits).where(eq(habits.userId, uid(c))).orderBy(asc(habits.sortOrder), asc(habits.createdAt)).all()));

api.post('/habits', async (c) => {
  const p = habitInput.safeParse(await body(c));
  if (!p.success) return c.json({ error: 'invalid_input' }, 400);
  const row = {
    id: newId(), userId: uid(c), groupId: p.data.groupId ?? null, name: p.data.name,
    emoji: p.data.emoji ?? null, note: p.data.note ?? null, kind: p.data.kind ?? 'time', durations: p.data.durations,
    defaultDurationMin: p.data.defaultDurationMin ?? null, dailyGoalMin: p.data.dailyGoalMin ?? null,
    weekendGoalMin: p.data.weekendGoalMin ?? null, vacationGoalMin: p.data.vacationGoalMin ?? null,
    cadence: p.data.cadence ?? 'daily', anchor: p.data.anchor ?? null,
    anchorWeek: p.data.anchorWeek ?? null,
    targetCount: p.data.targetCount ?? 1, template: p.data.template ?? null,
    sortOrder: p.data.sortOrder ?? Date.now(), archived: p.data.archived ?? false, createdAt: Date.now(),
  };
  db.insert(habits).values(row).run();
  return c.json(row, 201);
});

api.patch('/habits/:id', async (c) => {
  const id = c.req.param('id');
  const p = habitInput.partial().safeParse(await body(c));
  if (!p.success) return c.json({ error: 'invalid_input' }, 400);
  const res = db.update(habits).set(p.data).where(and(eq(habits.id, id), eq(habits.userId, uid(c)))).run();
  if (res.changes === 0) return c.json({ error: 'not_found' }, 404);
  return c.json(db.select().from(habits).where(eq(habits.id, id)).get());
});

api.delete('/habits/:id', (c) => {
  db.delete(habits).where(and(eq(habits.id, c.req.param('id')), eq(habits.userId, uid(c)))).run();
  return c.json({ ok: true });
});

/* ---------- sessions (the tracking core) ---------- */
const sessionInput = z.object({
  id: z.string().optional(),
  habitId: z.string().nullable().optional(),
  timerId: z.string().nullable().optional(),
  label: z.string().nullable().optional(),
  type: z.enum(['simple', 'interval']),
  plannedSeconds: z.number().int().nonnegative(),
  actualSeconds: z.number().int().nonnegative(),
  completed: z.boolean().optional(),
  startedAt: z.number().int(),
  endedAt: z.number().int(),
  note: z.string().nullable().optional(),
  category: z.enum(['habit', 'focus']).optional(), // 'focus' accepted only for legacy/import data
  // Client-computed: only the browser knows the user's timezone, so only it can
  // say which day/week/month a completion belongs to.
  periodKey: z.string().max(20).nullable().optional(),
  entry: z.record(z.union([z.string(), z.number()])).nullable().optional(),
});

api.get('/sessions', (c) => {
  const now = Date.now();
  const from = Number(c.req.query('from') ?? now - 400 * 24 * 60 * 60 * 1000);
  const to = Number(c.req.query('to') ?? now);
  return c.json(
    db.select().from(sessions)
      .where(and(eq(sessions.userId, uid(c)), gte(sessions.startedAt, from), lte(sessions.startedAt, to)))
      .orderBy(desc(sessions.startedAt)).all(),
  );
});

api.post('/sessions', async (c) => {
  const raw = await body(c);
  const parsed = z.union([sessionInput, z.array(sessionInput)]).safeParse(raw);
  if (!parsed.success) return c.json({ error: 'invalid_input' }, 400);
  const list = Array.isArray(parsed.data) ? parsed.data : [parsed.data];
  const now = Date.now();
  const rows = list.map((s) => ({
    id: s.id ?? newId(), userId: uid(c), habitId: s.habitId ?? null, timerId: s.timerId ?? null,
    label: s.label ?? null, type: s.type, plannedSeconds: s.plannedSeconds, actualSeconds: s.actualSeconds,
    completed: s.completed ?? true, startedAt: s.startedAt, endedAt: s.endedAt, note: s.note ?? null,
    category: s.category ?? 'habit', periodKey: s.periodKey ?? null, entry: s.entry ?? null, createdAt: now,
  }));
  if (rows.length) db.insert(sessions).values(rows).onConflictDoNothing().run();
  return c.json({ inserted: rows.length, ids: rows.map((r) => r.id) }, 201);
});

api.delete('/sessions/:id', (c) => {
  db.delete(sessions).where(and(eq(sessions.id, c.req.param('id')), eq(sessions.userId, uid(c)))).run();
  return c.json({ ok: true });
});

/* ---------- vacation / rest day ranges (bulk) ---------- */
// Exported so the insert/delete logic is unit-testable without the HTTP layer.
export function applyVacationRange(userId: string, start: string, end: string, on: boolean) {
  const days = datesInclusive(start, end);
  if (on) {
    const now = Date.now();
    for (const date of days)
      db.insert(vacationDays).values({ id: newId(), userId, date, createdAt: now }).onConflictDoNothing().run();
  } else {
    for (const date of days)
      db.delete(vacationDays).where(and(eq(vacationDays.userId, userId), eq(vacationDays.date, date))).run();
  }
  return days;
}
export function applyRestRange(userId: string, start: string, end: string, on: boolean) {
  const days = datesInclusive(start, end);
  if (on) {
    const now = Date.now();
    for (const date of days)
      db.insert(restDays).values({ id: newId(), userId, date, createdAt: now }).onConflictDoNothing().run();
  } else {
    for (const date of days)
      db.delete(restDays).where(and(eq(restDays.userId, userId), eq(restDays.date, date))).run();
  }
  return days;
}

const rangeBody = z.object({ start: z.string().regex(DATE_RE), end: z.string().regex(DATE_RE) });
function rangeRoute(apply: (userId: string, s: string, e: string, on: boolean) => string[], on: boolean) {
  return async (c: any) => {
    const p = rangeBody.safeParse(await body(c));
    if (!p.success) return c.json({ error: 'invalid_input' }, 400);
    try {
      const days = apply(uid(c), p.data.start, p.data.end, on);
      return c.json({ ok: true, count: days.length });
    } catch {
      return c.json({ error: 'invalid_range' }, 400);
    }
  };
}

/* ---------- rest days (whole-day streak skips) ---------- */
// `/range` routes are registered before `/:date` so 'range' is not captured as a date param.
api.post('/rest-days/range', rangeRoute(applyRestRange, true));
api.delete('/rest-days/range', rangeRoute(applyRestRange, false));
api.post('/vacation-days/range', rangeRoute(applyVacationRange, true));
api.delete('/vacation-days/range', rangeRoute(applyVacationRange, false));

api.get('/rest-days', (c) =>
  c.json(db.select().from(restDays).where(eq(restDays.userId, uid(c))).orderBy(desc(restDays.date)).all()));

api.post('/rest-days', async (c) => {
  const p = z.object({ date: z.string().regex(DATE_RE) }).safeParse(await body(c));
  if (!p.success) return c.json({ error: 'invalid_input' }, 400);
  const existing = db.select().from(restDays).where(and(eq(restDays.userId, uid(c)), eq(restDays.date, p.data.date))).get();
  if (existing) return c.json(existing); // idempotent: marking an already-rest day is a no-op
  const row = { id: newId(), userId: uid(c), date: p.data.date, createdAt: Date.now() };
  db.insert(restDays).values(row).onConflictDoNothing().run();
  return c.json(row, 201);
});

api.delete('/rest-days/:date', (c) => {
  db.delete(restDays).where(and(eq(restDays.userId, uid(c)), eq(restDays.date, c.req.param('date')))).run();
  return c.json({ ok: true });
});

/* ---------- vacation days (whole-day lighter goal, still streak-keeping) ---------- */
api.get('/vacation-days', (c) =>
  c.json(db.select().from(vacationDays).where(eq(vacationDays.userId, uid(c))).orderBy(desc(vacationDays.date)).all()));

api.post('/vacation-days', async (c) => {
  const p = z.object({ date: z.string().regex(DATE_RE) }).safeParse(await body(c));
  if (!p.success) return c.json({ error: 'invalid_input' }, 400);
  const existing = db.select().from(vacationDays).where(and(eq(vacationDays.userId, uid(c)), eq(vacationDays.date, p.data.date))).get();
  if (existing) return c.json(existing); // idempotent
  const row = { id: newId(), userId: uid(c), date: p.data.date, createdAt: Date.now() };
  db.insert(vacationDays).values(row).onConflictDoNothing().run();
  return c.json(row, 201);
});

api.delete('/vacation-days/:date', (c) => {
  db.delete(vacationDays).where(and(eq(vacationDays.userId, uid(c)), eq(vacationDays.date, c.req.param('date')))).run();
  return c.json({ ok: true });
});

/* ---------- tasks ---------- */
const projectInput = z.object({ name: z.string().trim().min(1), sortOrder: z.number().int().optional() });

api.get('/projects', (c) => c.json(db.select().from(projects).where(eq(projects.userId, uid(c)))
  .orderBy(asc(projects.sortOrder), asc(projects.name)).all()));

api.post('/projects', async (c) => {
  const p = projectInput.safeParse(await body(c));
  if (!p.success) return c.json({ error: 'invalid_input' }, 400);
  const row = { id: newId(), userId: uid(c), name: p.data.name, sortOrder: p.data.sortOrder ?? Date.now() };
  db.insert(projects).values(row).run();
  return c.json(row, 201);
});

api.patch('/projects/:id', async (c) => {
  const p = projectInput.partial().safeParse(await body(c));
  if (!p.success || Object.keys(p.data).length === 0) return c.json({ error: 'invalid_input' }, 400);
  const id = c.req.param('id');
  const u = uid(c);
  const res = db.update(projects).set(p.data).where(and(eq(projects.id, id), eq(projects.userId, u))).run();
  if (res.changes === 0) return c.json({ error: 'not_found' }, 404);
  return c.json(db.select().from(projects).where(and(eq(projects.id, id), eq(projects.userId, u))).get());
});

api.delete('/projects/:id', (c) => {
  const id = c.req.param('id');
  const u = uid(c);
  const result = db.transaction((tx) => {
    const deleted = tx.delete(projects).where(and(eq(projects.id, id), eq(projects.userId, u))).run();
    if (deleted.changes) tx.update(tasks).set({ projectId: null })
      .where(and(eq(tasks.userId, u), eq(tasks.projectId, id))).run();
    return deleted.changes;
  });
  return result ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404);
});

const taskInput = z.object({
  title: z.string().min(1),
  notes: z.string().nullable().optional(),
  date: z.string().regex(DATE_RE).nullable().optional(),
  projectId: z.string().min(1).nullable().optional(),
  status: z.enum(['ready', 'in_progress']).optional(),
  snoozedUntil: z.number().int().nonnegative().nullable().optional(),
  done: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
  hiddenOn: z.string().regex(DATE_RE).nullable().optional(),
  archivedAt: z.number().nullable().optional(),
});

api.get('/tasks', (c) => {
  const u = uid(c);
  const rows = db.select().from(tasks).where(eq(tasks.userId, u))
    .orderBy(asc(tasks.sortOrder), asc(tasks.createdAt)).all();
  const counts = db
    .select({ taskId: taskAttachments.taskId, n: sql<number>`count(*)` })
    .from(taskAttachments).where(eq(taskAttachments.userId, u))
    .groupBy(taskAttachments.taskId).all();
  const byTask = new Map(counts.map((r) => [r.taskId, Number(r.n)]));
  return c.json(rows.map((r) => ({ ...r, attachmentCount: byTask.get(r.id) ?? 0 })));
});

api.post('/tasks', async (c) => {
  const p = taskInput.safeParse(await body(c));
  if (!p.success) return c.json({ error: 'invalid_input' }, 400);
  if (p.data.projectId && !db.select({ id: projects.id }).from(projects)
    .where(and(eq(projects.id, p.data.projectId), eq(projects.userId, uid(c)))).get())
    return c.json({ error: 'invalid_project' }, 400);
  const now = Date.now();
  const row = {
    id: newId(), userId: uid(c), title: p.data.title, notes: p.data.notes ?? null,
    date: p.data.date ?? null, done: p.data.done ?? false,
    projectId: p.data.projectId ?? null, status: p.data.status ?? 'ready',
    snoozedUntil: p.data.snoozedUntil ?? null,
    completedAt: p.data.done ? now : null, archivedAt: p.data.archivedAt ?? null,
    sortOrder: p.data.sortOrder ?? now, createdAt: now,
  };
  db.insert(tasks).values(row).run();
  queueTaskSync(uid(c), row.id);
  return c.json(row, 201);
});

/** Whole-column reorder: `ids` is the column's full order, top to bottom.
 *  One call rather than N task PATCHes because every PATCH fires a gcal sync,
 *  and Calendar cannot see sortOrder — only a real date change is worth a push. */
const reorderInput = z.object({
  date: z.string().regex(DATE_RE).nullable(),
  ids: z.array(z.string()),
});

api.post('/tasks/reorder', async (c) => {
  const p = reorderInput.safeParse(await body(c));
  if (!p.success) return c.json({ error: 'invalid_input' }, 400);
  const u = uid(c);
  const { date, ids } = p.data;

  // Ids the client no longer owns (deleted elsewhere, or another user's) are
  // skipped, not rejected: a stale board must not 500, and must not reach
  // across users. They still consume their index, so the rest keep their gaps.
  const owned = new Map(
    db.select().from(tasks).where(eq(tasks.userId, u)).all().map((t) => [t.id, t]),
  );
  const moved: string[] = [];
  db.transaction((tx) => {
    ids.forEach((id, i) => {
      const row = owned.get(id);
      if (!row) return;
      tx.update(tasks).set({ date, sortOrder: i })
        .where(and(eq(tasks.id, id), eq(tasks.userId, u))).run();
      if (row.date !== date) moved.push(id);
    });
  });
  for (const id of moved) queueTaskSync(u, id);
  return c.json({ ok: true });
});

api.patch('/tasks/:id', async (c) => {
  const id = c.req.param('id');
  const p = taskInput.partial().safeParse(await body(c));
  if (!p.success) return c.json({ error: 'invalid_input' }, 400);
  if (!db.select({ id: tasks.id }).from(tasks)
    .where(and(eq(tasks.id, id), eq(tasks.userId, uid(c)))).get())
    return c.json({ error: 'not_found' }, 404);
  if (p.data.projectId && !db.select({ id: projects.id }).from(projects)
    .where(and(eq(projects.id, p.data.projectId), eq(projects.userId, uid(c)))).get())
    return c.json({ error: 'invalid_project' }, 400);
  const patch: Record<string, unknown> = { ...p.data };
  // Keep completedAt in sync when `done` is toggled.
  if (typeof p.data.done === 'boolean') patch.completedAt = p.data.done ? Date.now() : null;
  const res = db.update(tasks).set(patch)
    .where(and(eq(tasks.id, id), eq(tasks.userId, uid(c)))).run();
  if (res.changes === 0) return c.json({ error: 'not_found' }, 404);
  queueTaskSync(uid(c), id);
  return c.json(db.select().from(tasks).where(and(eq(tasks.id, id), eq(tasks.userId, uid(c)))).get());
});

api.delete('/tasks/:id', (c) => {
  const id = c.req.param('id');
  const u = uid(c);
  const row = db.select().from(tasks).where(and(eq(tasks.id, id), eq(tasks.userId, u))).get();
  db.delete(taskAttachments).where(and(eq(taskAttachments.taskId, id), eq(taskAttachments.userId, u))).run();
  db.delete(tasks).where(and(eq(tasks.id, id), eq(tasks.userId, u))).run();
  queueTaskDelete(u, row?.gcalEventId ?? null);
  return c.json({ ok: true });
});

/* ---------- notes (quick capture) ---------- */
const noteInput = z.object({
  text: z.string().min(1),
  tags: z.array(z.string()).optional(),
  pinned: z.boolean().optional(),
  archivedAt: z.number().nullable().optional(),
});

api.get('/notes', (c) => {
  const rows = db.select().from(notes).where(eq(notes.userId, uid(c)))
    .orderBy(desc(notes.pinned), desc(notes.createdAt)).all();
  return c.json(rows);
});

api.post('/notes', async (c) => {
  const p = noteInput.safeParse(await body(c));
  if (!p.success) return c.json({ error: 'invalid_input' }, 400);
  const now = Date.now();
  const row = {
    id: newId(), userId: uid(c), text: p.data.text,
    tags: p.data.tags ?? [], pinned: p.data.pinned ?? false,
    archivedAt: p.data.archivedAt ?? null,
    createdAt: now, updatedAt: now,
  };
  db.insert(notes).values(row).run();
  return c.json(row, 201);
});

api.patch('/notes/:id', async (c) => {
  const id = c.req.param('id');
  const p = noteInput.partial().safeParse(await body(c));
  if (!p.success) return c.json({ error: 'invalid_input' }, 400);
  const res = db.update(notes).set({ ...p.data, updatedAt: Date.now() })
    .where(and(eq(notes.id, id), eq(notes.userId, uid(c)))).run();
  if (res.changes === 0) return c.json({ error: 'not_found' }, 404);
  return c.json(db.select().from(notes).where(and(eq(notes.id, id), eq(notes.userId, uid(c)))).get());
});

api.delete('/notes/:id', (c) => {
  const res = db.delete(notes)
    .where(and(eq(notes.id, c.req.param('id')), eq(notes.userId, uid(c)))).run();
  if (res.changes === 0) return c.json({ error: 'not_found' }, 404);
  return c.json({ ok: true });
});

/* ---------- desktops (one card per Ubuntu workspace) ---------- */
const desktopSubtask = z.object({ id: z.string(), text: z.string().min(1), done: z.boolean() });
const desktopTask = desktopSubtask.extend({ subtasks: z.array(desktopSubtask).optional() });
const desktopComment = z.object({ id: z.string(), text: z.string().min(1), at: z.number() });
const desktopInput = z.object({
  title: z.string().min(1),
  lane: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  tasks: z.array(desktopTask).optional(),
  comments: z.array(desktopComment).optional(),
  focused: z.boolean().optional(),
  sortOrder: z.number().optional(),
  archivedAt: z.number().nullable().optional(),
});

/** Keep 'at most one focused per user' true even when two tabs race. */
function demoteOtherFocused(userId: string, keepId: string, now: number): void {
  db.update(desktops).set({ focused: false, updatedAt: now })
    .where(and(eq(desktops.userId, userId), ne(desktops.id, keepId), eq(desktops.focused, true)))
    .run();
}

api.get('/desktops', (c) =>
  c.json(db.select().from(desktops)
    .where(and(eq(desktops.userId, uid(c)), isNull(desktops.archivedAt)))
    .orderBy(asc(desktops.sortOrder), asc(desktops.createdAt)).all()));

api.post('/desktops', async (c) => {
  const p = desktopInput.safeParse(await body(c));
  if (!p.success) return c.json({ error: 'invalid_input' }, 400);
  const now = Date.now();
  const row = {
    id: newId(), userId: uid(c), title: p.data.title,
    lane: p.data.lane ?? null, description: p.data.description ?? null,
    tasks: p.data.tasks ?? [], comments: p.data.comments ?? [],
    focused: p.data.focused ?? false, sortOrder: p.data.sortOrder ?? now,
    archivedAt: p.data.archivedAt ?? null, createdAt: now, updatedAt: now,
  };
  db.insert(desktops).values(row).run();
  if (row.focused) demoteOtherFocused(row.userId, row.id, now);
  return c.json(row, 201);
});

api.patch('/desktops/:id', async (c) => {
  const id = c.req.param('id');
  const p = desktopInput.partial().safeParse(await body(c));
  if (!p.success) return c.json({ error: 'invalid_input' }, 400);
  const now = Date.now();
  const res = db.update(desktops).set({ ...p.data, updatedAt: now })
    .where(and(eq(desktops.id, id), eq(desktops.userId, uid(c)))).run();
  if (res.changes === 0) return c.json({ error: 'not_found' }, 404);
  if (p.data.focused === true) demoteOtherFocused(uid(c), id, now);
  return c.json(db.select().from(desktops).where(and(eq(desktops.id, id), eq(desktops.userId, uid(c)))).get());
});

api.delete('/desktops/:id', (c) => {
  const res = db.delete(desktops)
    .where(and(eq(desktops.id, c.req.param('id')), eq(desktops.userId, uid(c)))).run();
  if (res.changes === 0) return c.json({ error: 'not_found' }, 404);
  return c.json({ ok: true });
});

/* ---------- task attachments (pasted images) ---------- */
const ATTACH_DATA_URL_RE = /^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/;
const MAX_ATTACH_BYTES = 3 * 1024 * 1024;
const attachInput = z.object({
  dataUrl: z.string().min(1),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});

api.post('/tasks/:id/attachments', async (c) => {
  const taskId = c.req.param('id');
  const u = uid(c);
  const task = db.select().from(tasks).where(and(eq(tasks.id, taskId), eq(tasks.userId, u))).get();
  if (!task) return c.json({ error: 'not_found' }, 404);

  const p = attachInput.safeParse(await body(c));
  if (!p.success) return c.json({ error: 'invalid_input' }, 400);
  const m = ATTACH_DATA_URL_RE.exec(p.data.dataUrl);
  if (!m) return c.json({ error: 'invalid_image' }, 400);
  const mime = m[1];
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length === 0 || buf.length > MAX_ATTACH_BYTES) return c.json({ error: 'too_large' }, 400);

  const meta = {
    id: newId(), taskId, mime,
    width: p.data.width ?? null, height: p.data.height ?? null,
    createdAt: Date.now(),
  };
  db.insert(taskAttachments).values({ ...meta, userId: u, data: buf }).run();
  return c.json(meta, 201);
});

api.get('/tasks/:id/attachments', (c) => {
  const taskId = c.req.param('id');
  const u = uid(c);
  const rows = db
    .select({
      id: taskAttachments.id, taskId: taskAttachments.taskId, mime: taskAttachments.mime,
      width: taskAttachments.width, height: taskAttachments.height, createdAt: taskAttachments.createdAt,
    })
    .from(taskAttachments)
    .where(and(eq(taskAttachments.taskId, taskId), eq(taskAttachments.userId, u)))
    .orderBy(asc(taskAttachments.createdAt))
    .all();
  return c.json(rows);
});

api.get('/attachments/:id', (c) => {
  const id = c.req.param('id');
  const u = uid(c);
  const row = db.select().from(taskAttachments)
    .where(and(eq(taskAttachments.id, id), eq(taskAttachments.userId, u))).get();
  if (!row) return c.json({ error: 'not_found' }, 404);
  return new Response(new Uint8Array(row.data as Buffer), {
    headers: { 'Content-Type': row.mime, 'Cache-Control': 'private, max-age=31536000, immutable' },
  });
});

api.delete('/attachments/:id', (c) => {
  const id = c.req.param('id');
  const u = uid(c);
  const res = db.delete(taskAttachments)
    .where(and(eq(taskAttachments.id, id), eq(taskAttachments.userId, u))).run();
  if (res.changes === 0) return c.json({ error: 'not_found' }, 404);
  return c.json({ ok: true });
});

/* ---------- calendar (Google Calendar integration) ---------- */
api.route('/calendar', calendar);

/* ---------- settings ---------- */
api.get('/settings', (c) => {
  const row = db.select().from(userSettings).where(eq(userSettings.userId, uid(c))).get();
  return c.json({ ...DEFAULT_SETTINGS, ...(row?.data as object | undefined) });
});

api.patch('/settings', async (c) => {
  const incoming = (await body(c)) as Record<string, unknown>;
  const row = db.select().from(userSettings).where(eq(userSettings.userId, uid(c))).get();
  const merged = { ...DEFAULT_SETTINGS, ...(row?.data as object | undefined), ...incoming };
  if (row) db.update(userSettings).set({ data: merged }).where(eq(userSettings.userId, uid(c))).run();
  else db.insert(userSettings).values({ userId: uid(c), data: merged }).run();
  return c.json(merged);
});

/* ---------- export / import ---------- */
api.get('/export', (c) => {
  const u = uid(c);
  return c.json({
    version: 1, exportedAt: Date.now(),
    settings: db.select().from(userSettings).where(eq(userSettings.userId, u)).get()?.data ?? DEFAULT_SETTINGS,
    groups: db.select().from(habitGroups).where(eq(habitGroups.userId, u)).all(),
    habits: db.select().from(habits).where(eq(habits.userId, u)).all(),
    timers: db.select().from(timers).where(eq(timers.userId, u)).all(),
    sessions: db.select().from(sessions).where(eq(sessions.userId, u)).all(),
    tasks: db.select().from(tasks).where(eq(tasks.userId, u)).all(),
    projects: db.select().from(projects).where(eq(projects.userId, u)).all(),
    notes: db.select().from(notes).where(eq(notes.userId, u)).all(),
    desktops: db.select().from(desktops).where(eq(desktops.userId, u)).all(),
    attachments: db.select().from(taskAttachments).where(eq(taskAttachments.userId, u)).all()
      .map((a) => ({
        id: a.id, taskId: a.taskId, mime: a.mime, width: a.width, height: a.height,
        createdAt: a.createdAt, dataBase64: Buffer.from(a.data as Buffer).toString('base64'),
      })),
  });
});

api.post('/import', async (c) => {
  const u = uid(c);
  const data = (await body(c)) as any;
  const reassign = (rows: any[] = []) => rows.map((r) => ({ ...r, userId: u }));
  db.transaction((tx) => {
    if (Array.isArray(data.groups)) for (const g of reassign(data.groups)) tx.insert(habitGroups).values(g).onConflictDoNothing().run();
    if (Array.isArray(data.timers)) for (const t of reassign(data.timers)) tx.insert(timers).values(t).onConflictDoNothing().run();
    if (Array.isArray(data.habits)) for (const h of reassign(data.habits)) tx.insert(habits).values(h).onConflictDoNothing().run();
    if (Array.isArray(data.sessions)) for (const s of reassign(data.sessions)) tx.insert(sessions).values(s).onConflictDoNothing().run();
    if (Array.isArray(data.projects)) for (const p of reassign(data.projects)) tx.insert(projects).values(p).onConflictDoNothing().run();
    if (Array.isArray(data.tasks)) for (const t of reassign(data.tasks)) {
      const projectId = t.projectId && tx.select({ id: projects.id }).from(projects)
        .where(and(eq(projects.id, t.projectId), eq(projects.userId, u))).get() ? t.projectId : null;
      tx.insert(tasks).values({ ...t, projectId }).onConflictDoNothing().run();
    }
    if (Array.isArray(data.notes)) for (const n of reassign(data.notes)) tx.insert(notes).values(n).onConflictDoNothing().run();
    if (Array.isArray(data.desktops)) for (const d of reassign(data.desktops)) tx.insert(desktops).values(d).onConflictDoNothing().run();
    if (Array.isArray(data.attachments)) for (const a of data.attachments) {
      tx.insert(taskAttachments).values({
        id: a.id, userId: u, taskId: a.taskId, mime: a.mime,
        width: a.width ?? null, height: a.height ?? null, createdAt: a.createdAt,
        data: Buffer.from(a.dataBase64 ?? '', 'base64'),
      }).onConflictDoNothing().run();
    }
    if (data.settings) tx.insert(userSettings).values({ userId: u, data: data.settings })
      .onConflictDoUpdate({ target: userSettings.userId, set: { data: data.settings } }).run();
  });
  return c.json({ ok: true });
});
