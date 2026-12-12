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
  it('recognizes a cleared inbox when all work was undated', () => {
    queries.tasks.mockReturnValue({ data: [task({ date: null, done: true, completedAt: now })] });
    render(<Progress />);
    expect(screen.getByText('1 task settled today')).toBeDefined();
    expect(screen.getByText('No tasks scheduled for today')).toBeDefined();
    expect(screen.getByText('Inbox clear')).toBeDefined();
  });
  it('keeps snoozed scheduled work in the count, without mixing in overdue, undated or archived work', () => {
    queries.tasks.mockReturnValue({ data: [
      task({ done: true, completedAt: now - 60_000 }),
      task({ snoozedUntil: now + 60_000 }), task({ date: null }), task({ date: '2026-03-09' }),
      task({ date: '2026-03-11' }), task({ archivedAt: now }),
    ] });
    render(<Progress />);

    const daily = within(screen.getByRole('region', { name: 'Tasks scheduled today' }));
    expect(daily.getByText('1 of 2 settled')).toBeDefined();
    expect(daily.getByText(/1 snoozed/)).toBeDefined();
    expect(daily.queryByText('All scheduled tasks settled')).toBeNull();
  });

  it('expires successive snoozes while Progress stays open without hiding unfinished tasks', () => {
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(now);
    queries.tasks.mockReturnValue({ data: [task({ snoozedUntil: now + 60_000 }), task({ snoozedUntil: now + 20_000 })] });
    render(<Progress />);
    expect(screen.getByText('2 snoozed')).toBeDefined();
    act(() => vi.advanceTimersByTime(20_000));
    expect(screen.getByText('1 snoozed')).toBeDefined();
    act(() => vi.advanceTimersByTime(40_000));
    expect(screen.queryByText(/snoozed/)).toBeNull();
    expect(screen.getByText('2 still to settle')).toBeDefined();
  });

  it('updates the schedule at local midnight without remounting', () => {
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 2, 10, 23, 59, 59));
    queries.tasks.mockReturnValue({ data: [task()] });
    render(<Progress />);

    expect(screen.getByText('1 still to settle')).toBeDefined();
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getByText('No tasks scheduled for today')).toBeDefined();
  });

  it('shows all settled for the current schedule even if undated and overdue tasks are still open', () => {
    queries.tasks.mockReturnValue({ data: [
      task({ done: true, completedAt: new Date(2026, 2, 9, 23).getTime() }),
      task({ date: null }), task({ date: '2026-03-09' }),
    ] });
    render(<Progress />);

    const daily = within(screen.getByRole('region', { name: 'Tasks scheduled today' }));
    expect(daily.getByText('All scheduled tasks settled')).toBeDefined();
    expect(daily.getByText('1 of 1 settled')).toBeDefined();
    expect(daily.getByText('1 overdue · 1 undated')).toBeDefined();
  });

  it('buckets settlements by local completion date, independent of schedule and archive state', () => {
    const firstMidnight = new Date(2026, 2, 4).getTime();
    const todayMidnight = new Date(2026, 2, 10).getTime();
    queries.tasks.mockReturnValue({ data: [
      task({ date: null, done: true, completedAt: firstMidnight }),
      task({ date: '2026-03-23', done: true, completedAt: todayMidnight - 1 }),
      task({ date: '2026-02-01', done: true, completedAt: todayMidnight, archivedAt: now }),
      task({ done: true, completedAt: firstMidnight - 1 }),
      task({ done: true, completedAt: null }),
      task({ done: true, completedAt: now + 1 }),
      task({ done: false, completedAt: now }),
    ] });
    render(<Progress />);

    const history = within(screen.getByRole('region', { name: 'Settled in the last 7 days' }));
    const days = history.getAllByRole('listitem');
    expect(days).toHaveLength(7);
    expect(days.map((day) => day.textContent?.match(/\d+ settled/)?.[0])).toEqual([
      '1 settled', '0 settled', '0 settled', '0 settled', '0 settled', '1 settled', '1 settled',
    ]);
    expect(history.getByText('3 tasks settled')).toBeDefined();
  });

  it('distinguishes no scheduled work and no settlement history from all done', () => {
    queries.tasks.mockReturnValue({ data: [task({ date: null }), task({ date: '2026-03-09' })] });
    render(<Progress />);

    expect(screen.getByText('No tasks scheduled for today')).toBeDefined();
    expect(screen.getByText(/No tasks settled in the last 7 days/)).toBeDefined();
    expect(screen.queryByText('All scheduled tasks settled')).toBeNull();
  });

  it('does not report an empty or all-clear schedule on a task error, and still shows habit insights', () => {
    queries.tasks.mockReturnValue({ isError: true, data: [task({ done: true, completedAt: now })] });
    render(<Progress />);

    expect(screen.getByRole('alert').textContent).toContain('Couldn’t load task progress');
    expect(screen.queryByText('No tasks scheduled for today')).toBeNull();
    expect(screen.queryByText('All scheduled tasks settled')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Focus & activity' })).toBeDefined();
    expect(screen.getByRole('heading', { name: 'By habit' })).toBeDefined();
  });

  it('keeps the task summary available if the activity feed fails', () => {
    queries.sessions.mockReturnValue({ isError: true });
    render(<Progress />);

    expect(screen.getByText('No tasks scheduled for today')).toBeDefined();
    expect(screen.getByRole('alert').textContent).toContain('Couldn’t load focus or habit activity');
  });

  it('does not promise an empty schedule while tasks are loading', () => {
    queries.tasks.mockReturnValue({ isLoading: true });
    render(<Progress />);

    expect(screen.getByRole('status').textContent).toContain('Loading task progress');
    expect(screen.queryByText('No tasks scheduled for today')).toBeNull();
  });
});
