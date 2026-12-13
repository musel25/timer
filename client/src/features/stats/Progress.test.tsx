import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Task } from '../../lib/types';
import { Progress } from './Progress';

const { queries } = vi.hoisted(() => ({
  queries: { tasks: vi.fn(), sessions: vi.fn(), habits: vi.fn() },
}));

vi.mock('../../lib/hooks', () => ({
  useTasks: queries.tasks,
  useSessions: queries.sessions,
  useHabits: queries.habits,
  useSettings: () => ({}),
  useRestDays: () => ({ data: [] }),
  useVacationDays: () => ({ data: [] }),
}));

const today = '2026-03-10';
const now = new Date(2026, 2, 10, 12).getTime();
let nextId = 0;

function task(overrides: Partial<Task> = {}): Task {
  return {
    id: String(++nextId), title: 'Review notes', date: today, projectId: null,
    notes: null, status: 'ready', snoozedUntil: null, done: false, completedAt: null,
    hiddenOn: null, archivedAt: null, sortOrder: 0, createdAt: 0, ...overrides,
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
  queries.tasks.mockReturnValue({ data: [] });
  queries.sessions.mockReturnValue({ data: [] });
  queries.habits.mockReturnValue({ data: [] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Progress', () => {
  it('counts completed days for check habits even with no minutes and multiple logs', () => {
    queries.habits.mockReturnValue({ data: [{ id: 'walk', name: 'Walk', kind: 'check', createdAt: 0 }] });
    queries.sessions.mockReturnValue({ data: [now, now - 60_000].map(startedAt => ({
      habitId: 'walk', actualSeconds: 0, completed: true, startedAt, endedAt: startedAt,
    })) });
    render(<Progress />);
    const habits = within(screen.getByRole('region', { name: 'By habit' }));
    expect(habits.getByText('1 day logged in the last 7 days')).toBeDefined();
    expect(habits.getByTitle(`${today}: done`)).toBeDefined();
  });
  it('puts a visual tracker before task follow-through and distinguishes a goal from just logging time', () => {
    queries.habits.mockReturnValue({ data: [
      { id: 'walk', name: 'Walk', kind: 'check', createdAt: now },
      { id: 'study', name: 'Languages', kind: 'time', dailyGoalMin: 20, createdAt: 0 },
    ] });
    queries.sessions.mockReturnValue({ data: [{ habitId: 'study', actualSeconds: 300, startedAt: now, completed: true }] });
    render(<Progress />);
    const tracker = screen.getByRole('table', { name: 'Daily habit tracker' });
    const languages = within(tracker).getByRole('row', { name: /Languages/ });
    expect(within(languages).getByTitle(/March 10: Still open/)).toBeDefined();
    expect(within(tracker).getAllByTitle(/No goal/)).toHaveLength(6);
    const tasks = screen.getByRole('region', { name: 'Task follow-through' });
    expect(tracker.compareDocumentPosition(tasks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('marks no-plan days neutrally and only credits a planned day with every task done on time', () => {
    const monday = new Date(2026, 2, 9, 12).getTime();
    queries.tasks.mockReturnValue({ data: [
      task({ date: '2026-03-08', done: true, completedAt: monday }),
      task({ date: '2026-03-09', done: true, completedAt: monday }),
      task({ done: true, completedAt: now }), task({ snoozedUntil: now + 60_000 }),
      task({ date: null, done: true, completedAt: now }), task({ archivedAt: now }),
    ] });
    render(<Progress />);
    const days = within(screen.getByRole('region', { name: 'Task follow-through' }));
    expect(days.getByTitle(/March 8: Unfinished/)).toBeDefined();
    expect(days.getByTitle(/March 9: All done/)).toBeDefined();
    expect(days.getByTitle(/March 10: Still open/)).toBeDefined();
    expect(days.getAllByTitle(/Nothing planned/)).toHaveLength(4);
    expect(screen.queryByText(/tasks settled/)).toBeNull();
  });

  it('keeps a quiet day neutral with no scheduled work', () => {
    render(<Progress />);
    expect(screen.getByText('No tasks planned for today')).toBeDefined();
    expect(screen.getAllByTitle(/Nothing planned/)).toHaveLength(7);
  });

  it('refreshes the planned day at local midnight without remounting', () => {
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 2, 10, 23, 59, 59));
    queries.tasks.mockReturnValue({ data: [task()] });
    render(<Progress />);
    expect(screen.getByText('Today’s plan is still open')).toBeDefined();
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getByText('No tasks planned for today')).toBeDefined();
  });

  it('does not mistake paused uncached queries for an empty plan or incomplete habits', () => {
    const paused = { isPending: true, isLoading: false, isError: false, fetchStatus: 'paused' };
    queries.tasks.mockReturnValue(paused);
    queries.sessions.mockReturnValue(paused);
    queries.habits.mockReturnValue({ data: [{ id: 'walk', name: 'Walk', kind: 'check', createdAt: 0 }] });
    render(<Progress />);
    expect(screen.getByText('Reconnect to load task follow-through.')).toBeDefined();
    expect(screen.getByText('Reconnect to load the habit tracker.')).toBeDefined();
    expect(screen.getByText('Reconnect to load focus and habit activity.')).toBeDefined();
    expect(screen.queryByRole('table', { name: 'Logged and focus minutes by period' })).toBeNull();
    expect(screen.queryByRole('table', { name: 'Daily habit tracker' })).toBeNull();
    expect(screen.queryByText('No tasks planned for today')).toBeNull();
  });

  it('keeps habit insights on a task error without suggesting an empty plan', () => {
    queries.tasks.mockReturnValue({ isError: true });
    render(<Progress />);
    expect(screen.getByRole('alert').textContent).toContain('Couldn’t load task follow-through');
    expect(screen.queryByText('No tasks planned for today')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Habit tracker' })).toBeDefined();
  });
});
