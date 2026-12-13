import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Dashboard } from './Dashboard';
import { dayKey } from '../../lib/time';
import type { Habit, Session } from '../../lib/types';

const { data } = vi.hoisted(() => ({ data: { habits: [] as Habit[], sessions: [] as Session[], rest: [] as { date: string }[] } }));
const log = vi.fn();
const undo = vi.fn();
vi.mock('../../lib/hooks', () => ({
  useHabits: () => ({ data: data.habits }), useGroups: () => ({ data: [] }),
  useSessions: () => ({ data: data.sessions }), useRestDays: () => ({ data: data.rest }),
  useVacationDays: () => ({ data: [] }), useSettings: () => ({ data: { weekStart: 1 } }),
  useLogSession: () => ({ mutate: log, reset: vi.fn() }), useDeleteSession: () => ({ mutate: undo, reset: vi.fn() }),
}));
const habit: Habit = { id: 'reading', name: 'Read', kind: 'time', durations: [10], defaultDurationMin: 10, dailyGoalMin: null, weekendGoalMin: null, vacationGoalMin: null, emoji: null, note: null, groupId: null, sortOrder: 0, archived: false, hiddenOn: null, createdAt: 0 };
const now = Date.now();
describe('habit dashboard daily summary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    data.habits = [habit, { ...habit, id: 'check', name: 'Walk', kind: 'check' }];
    data.sessions = [{ id: 'session', habitId: 'check', timerId: null, label: null, type: 'simple', plannedSeconds: 0, actualSeconds: 0, completed: true, startedAt: now, endedAt: now, note: null, createdAt: now }];
    data.rest = [];
  });
  it('lets you reverse a completion in place and log a simple weekly check with one click', () => {
    data.habits.push({ ...habit, id: 'walk', name: 'Hike', cadence: 'weekly', kind: 'check' });
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Undo Walk' }));
    expect(undo.mock.calls[0][0]).toBe('session');
    fireEvent.click(screen.getByText('Hike'));
    expect(log.mock.calls[0][0]).toMatchObject({ habitId: 'walk', cadence: 'weekly', minutes: 0 });
  });
  it('can isolate unfinished habits while keeping a way back to completed habits', () => {
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Remaining' }));
    expect(screen.queryByText('Walk')).toBeNull();
    expect(screen.getByText('Read')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getByText('Walk')).toBeDefined();
  });
  it('can reach full completion when an optional time habit has no goal', () => {
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(screen.getByText('1 of 1 daily habits complete')).toBeDefined();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuemax')).toBe('1');
    expect(screen.getByRole('heading', { name: 'Optional' })).toBeDefined();
    expect(screen.queryByText('1 of 2 done')).toBeNull();
  });
  it('does not discard a note without explicit confirmation', () => {
    data.sessions[0].note = 'Important details';
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    try {
      render(<MemoryRouter><Dashboard /></MemoryRouter>);
      fireEvent.click(screen.getByRole('button', { name: 'Undo Walk' }));
      expect(undo).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Undo Walk' }));
      expect(undo.mock.calls[0][0]).toBe('session');
    } finally { confirm.mockRestore(); }
  });
  it('shows a rest day without an unmet completion target', () => {
    data.rest = [{ date: dayKey(now) }];
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(screen.getByText('Rest day — no daily targets')).toBeDefined();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });
  it('lets you correct a below-goal weekly log from earlier this week', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 11, 10, 12));
      data.habits = [{ ...habit, cadence: 'weekly', dailyGoalMin: 30 }];
      data.sessions = [{ ...data.sessions[0], habitId: habit.id, actualSeconds: 300, startedAt: Date.now() - 86400000, endedAt: Date.now() - 86000000 }];
      render(<MemoryRouter><Dashboard /></MemoryRouter>);
      fireEvent.keyDown(screen.getByRole('button', { name: 'Options for Read' }), { key: 'ArrowDown' });
      fireEvent.click(screen.getByRole('menuitem', { name: 'Undo last log' }));
      expect(undo.mock.calls[0][0]).toBe('session');
    } finally { vi.useRealTimers(); }
  });
  it('lets an empty account preview a starter without writing a habit', () => {
    data.habits = [];
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(screen.getByRole('link', { name: /Languages/ }).getAttribute('href')).toBe('/habits/new?starter=languages');
    expect(screen.getByRole('link', { name: /Stretch/ })).toBeDefined();
    expect(log).not.toHaveBeenCalled();
  });
});
