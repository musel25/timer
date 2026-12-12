import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Task } from '../../lib/types';
import { todayKey } from '../../lib/date';
import { TodayInbox } from './TodayInbox';

const { saveTask, settleTask } = vi.hoisted(() => ({ saveTask: vi.fn(), settleTask: vi.fn() }));
const task: Task = {
  id: 'one', title: 'Review homepage', notes: 'Check the first viewport',
  date: todayKey(), projectId: 'site', status: 'ready', snoozedUntil: null,
  done: false, completedAt: null, hiddenOn: null, archivedAt: null,
  sortOrder: 1, createdAt: 1,
};
vi.mock('../../lib/hooks', () => ({
  useTasks: () => ({ data: [task], isLoading: false, isError: false }),
  useProjects: () => ({ data: [{ id: 'site', name: 'Website', sortOrder: 1 }] }),
  useHabits: () => ({ data: [] }),
  useSessions: () => ({ data: [] }),
  useSaveTask: () => ({ mutate: saveTask, isPending: false, isError: false }),
  useToggleTask: () => ({ mutate: settleTask, isPending: false, isError: false }),
  useSaveProject: () => ({ mutate: vi.fn(), isPending: false, isError: false }),
}));

describe('Today inbox actions', () => {
  it('groups a task by project and offers Start, Settle, and timed Snooze', () => {
    render(<MemoryRouter><TodayInbox /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Website' })).toBeDefined();
    expect(screen.getAllByRole('textbox', { name: 'Add task to Inbox' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Review homepage Check the first viewport' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(saveTask).toHaveBeenCalledWith({ id: 'one', status: 'in_progress' });
    fireEvent.keyDown(screen.getByRole('button', { name: 'Snooze Review homepage' }), { key: 'ArrowDown' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'In 1 hour' }));
    expect(saveTask).toHaveBeenCalledWith(expect.objectContaining({ id: 'one', snoozedUntil: expect.any(Number) }));
    fireEvent.click(screen.getByRole('button', { name: 'Settle Review homepage' }));
    expect(settleTask).toHaveBeenCalledWith({ id: 'one', done: true }, expect.any(Object));
  });
});
