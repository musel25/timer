import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HabitCard, goalLogAmount } from './HabitCard';
import { useRoutines } from './useRoutines';
import { todayKey } from '../../lib/date';
import type { Habit } from '../../lib/types';

const habit: Habit = { id: 'read', name: 'Read', kind: 'time', durations: [10], defaultDurationMin: 10, dailyGoalMin: 20, weekendGoalMin: null, vacationGoalMin: null, emoji: null, note: null, groupId: null, sortOrder: 0, archived: false, hiddenOn: null, createdAt: 0 };
const log = vi.fn();
vi.mock('../../lib/hooks', () => ({
  useHabits: () => ({ data: [habit] }), useSessions: () => ({ data: [] }),
  useRestDays: () => ({ data: [] }), useVacationDays: () => ({ data: [{ date: todayKey() }] }),
  useLogSession: () => ({ mutate: log, reset: vi.fn() }), useDeleteSession: () => ({ reset: vi.fn() }),
}));

function Row({ value }: { value: Habit }) {
  const routines = useRoutines();
  return <MemoryRouter><HabitCard habit={value} routines={routines}/>{routines.feedback}</MemoryRouter>;
}

describe('habit row logging', () => {
  beforeEach(() => vi.clearAllMocks());
  it('offers a custom amount without losing the goal', () => {
    render(<Row value={{ ...habit, vacationGoalMin: 15 }}/>);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Options for Read' }), { key: 'ArrowDown' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Custom log' }));
    const minutes = screen.getByLabelText('Minutes') as HTMLInputElement;
    expect(minutes.value).toBe('15');
    fireEvent.change(minutes, { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done · 15 min' }));
    expect(minutes.value).toBe('15');
    fireEvent.change(minutes, { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log it' }));
    expect(log.mock.calls[0][0]).toMatchObject({ minutes: 25, note: null });
  });
  it('uses the goal for today and falls back on days off', () => {
    expect(goalLogAmount(habit, 5)).toBe(5);
    expect(goalLogAmount(habit, 0)).toBe(20);
    expect(goalLogAmount({ ...habit, dailyGoalMin: null })).toBe(10);
  });
  it('blocks empty and negative custom time logs', () => {
    render(<Row value={habit}/>);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Options for Read' }), { key: 'ArrowDown' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Custom log' }));
    const submit = screen.getByRole('button', { name: 'Log it' }) as HTMLButtonElement;
    for (const value of ['', '-3']) {
      fireEvent.change(screen.getByLabelText('Minutes'), { target: { value } });
      fireEvent.click(submit);
      expect(submit.disabled).toBe(true);
      expect(log).not.toHaveBeenCalled();
    }
  });
  it('uses the full weekly occurrence even on a lighter vacation day', () => {
    render(<Row value={{ ...habit, cadence: 'weekly', vacationGoalMin: 5 }}/>);
    fireEvent.click(screen.getByText('Read'));
    expect(log.mock.calls[0][0]).toMatchObject({ minutes: 20, cadence: 'weekly' });
  });
});
