import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api, requestAccountGeneration } from './api';
import { buildManualSession } from './sessionLog';
import { periodKey } from './cadence';
import { applyReorder } from './order';
import type { Cadence, CalendarEvent, Desktop, EntryData, Habit, HabitGroup, Note, Project, RestDay, Session, Settings, Task, TaskAttachment, TimerPreset, VacationDay } from './types';

export interface Me {
  user: { id: string; email: string } | null;
}

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => api.get<Me>('/auth/me'), staleTime: Infinity });
export const useHabits = () => useQuery({ queryKey: ['habits'], queryFn: () => api.get<Habit[]>('/habits') });
export const useGroups = () => useQuery({ queryKey: ['groups'], queryFn: () => api.get<HabitGroup[]>('/habit-groups') });
export const useTimers = () => useQuery({ queryKey: ['timers'], queryFn: () => api.get<TimerPreset[]>('/timers') });
export const useSettings = () => useQuery({ queryKey: ['settings'], queryFn: () => api.get<Settings>('/settings') });
export const useSessions = () =>
  useQuery({ queryKey: ['sessions'], queryFn: () => api.get<Session[]>('/sessions') });

/** Apply a confirmed write without downloading the entire list again. Cancel
 * older reads first so they cannot overwrite the saved row. An absent cache
 * still needs a full read; never seed it with an incomplete one-row list. */
async function updateList<T>(qc: QueryClient, key: string, update: (rows: T[]) => T[]) {
  const generation = requestAccountGeneration();
  const needsReconcile = qc.getQueryState([key])?.isInvalidated;
  await qc.cancelQueries({ queryKey: [key] });
  if (generation !== requestAccountGeneration()) return;
  if (qc.getQueryData([key]) === undefined) {
    void qc.invalidateQueries({ queryKey: [key] });
    return;
  }
  qc.setQueryData<T[]>([key], (rows) => rows === undefined ? undefined : update(rows));
  // Other writes (attachments, deletion, timer logs) still rely on a full read.
  // Restart their canceled reconciliation, but do not make this save wait for it.
  if (needsReconcile) void qc.invalidateQueries({ queryKey: [key] });
}

/**
 * Log a habit by hand (no timer): POST a completed session, refresh today's
 * stats. `note` records what was done; `endedAt` back-dates the log (defaults to
 * now) so a forgotten day can be filled in. `cadence` decides which period the
 * completion is stamped with — resolved here, in the browser, because the server
 * has no idea what timezone the user is in. `entry` holds template answers.
 */
export function useLogSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ habitId, minutes, note, endedAt, cadence = 'daily', entry }: {
      habitId: string; minutes: number; note?: string | null; endedAt?: number;
      cadence?: Cadence; entry?: EntryData | null;
    }) => {
      const at = endedAt ?? Date.now();
      const session = buildManualSession(habitId, minutes, at, note ?? null, {
        periodKey: periodKey(cadence, at), entry: entry ?? null,
      });
      const result = await api.post<{ ids: string[] }>('/sessions', session);
      return { ...session, id: result.ids[0], category: 'habit', createdAt: Date.now() } as Session;
    },
    onSuccess: (session) => updateList<Session>(qc, 'sessions', (rows) =>
      [session, ...rows.filter((row) => row.id !== session.id)].sort((a, b) => b.startedAt - a.startedAt)),
  });
}

/** Delete one session by id (used to un-mark an abstinence day). */
export function useDeleteSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/sessions/${id}`),
    onSuccess: (_data, id) => updateList<Session>(qc, 'sessions', (rows) => rows.filter((row) => row.id !== id)),
  });
}

/* ---- rest days (whole-day streak skips) ---- */
export const useRestDays = () => useQuery({ queryKey: ['rest-days'], queryFn: () => api.get<RestDay[]>('/rest-days') });

/** Toggle a date's rest-day status: POST to skip it, DELETE to un-skip it. */
export function useToggleRestDay() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ date, on }: { date: string; on: boolean }) =>
      on ? api.post('/rest-days', { date }) : api.del(`/rest-days/${date}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rest-days'] }),
  });
}

/** Mark or clear an inclusive date range as rest days (bulk). */
export function useSetRestRange() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ start, end, on }: { start: string; end: string; on: boolean }) =>
      on ? api.post('/rest-days/range', { start, end }) : api.del('/rest-days/range', { start, end }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rest-days'] }),
  });
}

/* ---- vacation days (whole-day lighter goal) ---- */
export const useVacationDays = () => useQuery({ queryKey: ['vacation-days'], queryFn: () => api.get<VacationDay[]>('/vacation-days') });

/** Toggle a date's vacation status: POST to mark it, DELETE to clear it. */
export function useToggleVacationDay() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ date, on }: { date: string; on: boolean }) =>
      on ? api.post('/vacation-days', { date }) : api.del(`/vacation-days/${date}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vacation-days'] }),
  });
}

/** Mark or clear an inclusive date range as vacation (bulk). */
export function useSetVacationRange() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ start, end, on }: { start: string; end: string; on: boolean }) =>
      on ? api.post('/vacation-days/range', { start, end }) : api.del('/vacation-days/range', { start, end }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vacation-days'] }),
  });
}

export function useInvalidate(key: string) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: [key] });
}

/* ---- habits ---- */
export function useSaveHabit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (h: Partial<Habit> & { id?: string }) =>
      h.id ? api.patch<Habit>(`/habits/${h.id}`, h) : api.post<Habit>('/habits', h),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['habits'] }),
  });
}
export function useDeleteHabit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/habits/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['habits'] }),
  });
}

/* ---- groups ---- */
export function useSaveGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (g: Partial<HabitGroup> & { id?: string }) =>
      g.id ? api.patch<HabitGroup>(`/habit-groups/${g.id}`, g) : api.post<HabitGroup>('/habit-groups', g),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['groups'] }),
  });
}
export function useDeleteGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/habit-groups/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['groups'] });
      qc.invalidateQueries({ queryKey: ['habits'] });
    },
  });
}

/* ---- timers ---- */
export function useSaveTimer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (t: Partial<TimerPreset> & { id?: string }) =>
      t.id ? api.patch<TimerPreset>(`/timers/${t.id}`, t) : api.post<TimerPreset>('/timers', t),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['timers'] }),
  });
}
export function useDeleteTimer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/timers/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['timers'] }),
  });
}

/* ---- settings ---- */
export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (s: Partial<Settings>) => api.patch<Settings>('/settings', s),
    onSuccess: (data) => qc.setQueryData(['settings'], data),
  });
}

/* ---- tasks ---- */
export const useProjects = () => useQuery({ queryKey: ['projects'], queryFn: () => api.get<Project[]>('/projects') });
export function useSaveProject() {
  const qc = useQueryClient();
  return useMutation({
    // One write at a time, so a slow brief autosave cannot land after a newer one.
    scope: { id: 'save-project' },
    mutationFn: ({ id, ...project }: Partial<Project>) =>
      id ? api.patch<Project>(`/projects/${id}`, project) : api.post<Project>('/projects', project),
    onSuccess: (saved) => updateList<Project>(qc, 'projects', (rows) => rows.some((row) => row.id === saved.id)
      ? rows.map((row) => row.id === saved.id ? { ...row, ...saved } : row) : [...rows, saved]),
  });
}
/** `ids` is the full project order. Optimistic, like the task board. */
export function useReorderProjects() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => api.post<{ ok: true }>('/projects/reorder', { ids }),
    onMutate: async (ids) => {
      const generation = requestAccountGeneration();
      await qc.cancelQueries({ queryKey: ['projects'] });
      if (generation !== requestAccountGeneration()) throw new DOMException('Account changed', 'AbortError');
      const prev = qc.getQueryData<Project[]>(['projects']);
      qc.setQueryData<Project[]>(['projects'], (rows) => rows?.map((row) => {
        const index = ids.indexOf(row.id);
        return index < 0 ? row : { ...row, sortOrder: index };
      }).sort((a, b) => a.sortOrder - b.sortOrder));
      return { prev, generation };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.generation === requestAccountGeneration() && ctx.prev) qc.setQueryData(['projects'], ctx.prev);
    },
    onSettled: (_data, _error, _variables, ctx) => {
      if (ctx?.generation === requestAccountGeneration()) return qc.invalidateQueries({ queryKey: ['projects'] });
    },
  });
}
export function useDeleteProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/projects/${id}`),
    onSuccess: () => Promise.all([
      qc.invalidateQueries({ queryKey: ['projects'] }),
      qc.invalidateQueries({ queryKey: ['tasks'] }),
      qc.invalidateQueries({ queryKey: ['notes'] }),
    ]),
  });
}
export const useTasks = () => useQuery({ queryKey: ['tasks'], queryFn: () => api.get<Task[]>('/tasks') });

export function useSaveTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (t: Partial<Task> & { id?: string }) =>
      t.id ? api.patch<Task>(`/tasks/${t.id}`, t) : api.post<Task>('/tasks', t),
    onSuccess: (saved) => updateList<Task>(qc, 'tasks', (rows) => {
      const exists = rows.some((row) => row.id === saved.id);
      // PATCH returns the task row without GET's derived attachment count.
      return (exists
        ? rows.map((row) => row.id === saved.id ? { ...row, ...saved } : row)
        : [...rows, { ...saved, hiddenOn: saved.hiddenOn ?? null, attachmentCount: saved.attachmentCount ?? 0 }])
        .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt);
    }),
  });
}

/** Whole-column reorder. Optimistic: the board must not flicker back to the
 *  old order while the request is in flight. */
export function useReorderTasks() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ date, ids }: { date: string | null; ids: string[] }) =>
      api.post<{ ok: true }>('/tasks/reorder', { date, ids }),
    onMutate: async ({ date, ids }) => {
      const generation = requestAccountGeneration();
      await qc.cancelQueries({ queryKey: ['tasks'] });
      if (generation !== requestAccountGeneration()) throw new DOMException('Account changed', 'AbortError');
      const prev = qc.getQueryData<Task[]>(['tasks']);
      qc.setQueryData<Task[]>(['tasks'], (old) => applyReorder(old ?? [], date, ids));
      return { prev, generation };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.generation === requestAccountGeneration() && ctx.prev) qc.setQueryData(['tasks'], ctx.prev);
    },
    onSettled: (_data, _error, _variables, ctx) => {
      if (ctx?.generation === requestAccountGeneration()) return qc.invalidateQueries({ queryKey: ['tasks'] });
    },
  });
}

export function useDeleteTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/tasks/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  });
}

/* ---- notes (quick capture) ---- */
export const useNotes = () => useQuery({ queryKey: ['notes'], queryFn: () => api.get<Note[]>('/notes') });

export function useSaveNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (n: Partial<Note> & { id?: string }) =>
      n.id ? api.patch<Note>(`/notes/${n.id}`, n) : api.post<Note>('/notes', n),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notes'] }),
  });
}

export function useDeleteNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/notes/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notes'] }),
  });
}

/* ---- desktops (one card per Ubuntu workspace) ---- */
export const useDesktops = () => useQuery({ queryKey: ['desktops'], queryFn: () => api.get<Desktop[]>('/desktops') });

export function useSaveDesktop() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: Partial<Desktop> & { id?: string }) =>
      d.id ? api.patch<Desktop>(`/desktops/${d.id}`, d) : api.post<Desktop>('/desktops', d),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['desktops'] }),
  });
}

export function useDeleteDesktop() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/desktops/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['desktops'] }),
  });
}

/* ---- task attachments (pasted images) ---- */
export const useTaskAttachments = (taskId: string) =>
  useQuery({
    queryKey: ['task-attachments', taskId],
    queryFn: () => api.get<TaskAttachment[]>(`/tasks/${taskId}/attachments`),
  });

export function useUploadAttachment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { taskId: string; dataUrl: string; width: number; height: number }) =>
      api.post<TaskAttachment>(`/tasks/${v.taskId}/attachments`, { dataUrl: v.dataUrl, width: v.width, height: v.height }),
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ['task-attachments', v.taskId] });
      qc.invalidateQueries({ queryKey: ['tasks'] });
    },
  });
}

export function useDeleteAttachment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; taskId: string }) => api.del(`/attachments/${v.id}`),
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ['task-attachments', v.taskId] });
      qc.invalidateQueries({ queryKey: ['tasks'] });
    },
  });
}

/* ---- calendar (read-only Google events) ---- */
export function useCalendarEvents(from: string, to: string) {
  return useQuery({
    queryKey: ['calendar-events', from, to],
    queryFn: () => api.get<{ configured: boolean; events: CalendarEvent[] }>(`/calendar/events?from=${from}&to=${to}`),
    select: (d) => d.events,
    staleTime: 5 * 60 * 1000,
    retry: false, // unconfigured/unreachable calendar should fail quietly, not retry-spam
  });
}

/** Optimistic done-toggle: flips the row immediately, rolls back on error. */
export function useToggleTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, done }: { id: string; done: boolean }) => api.patch<Task>(`/tasks/${id}`, { done }),
    onMutate: async ({ id, done }) => {
      const generation = requestAccountGeneration();
      await qc.cancelQueries({ queryKey: ['tasks'] });
      if (generation !== requestAccountGeneration()) throw new DOMException('Account changed', 'AbortError');
      const prev = qc.getQueryData<Task[]>(['tasks']);
      qc.setQueryData<Task[]>(['tasks'], (old) =>
        (old ?? []).map((t) => (t.id === id ? { ...t, done, completedAt: done ? Date.now() : null } : t)));
      return { prev, generation };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.generation === requestAccountGeneration() && ctx.prev) qc.setQueryData(['tasks'], ctx.prev);
    },
    onSettled: (_data, _error, _variables, ctx) => {
      if (ctx?.generation === requestAccountGeneration()) return qc.invalidateQueries({ queryKey: ['tasks'] });
    },
  });
}
