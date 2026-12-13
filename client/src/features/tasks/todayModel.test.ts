import { describe, expect, it } from 'vitest';
import { TODAY_PROGRESS_DROP, TODAY_QUICK_DROP, todayDropUpdate, todayProjectDrop, visibleTodayTasks } from './todayModel';
import type { Task } from '../../lib/types';

const task = (overrides: Partial<Task>): Task => ({
  id: 'a', title: 'Write proposal', notes: null, date: null, done: false,
  projectId: null, status: 'ready', snoozedUntil: null,
  completedAt: null, hiddenOn: null, archivedAt: null, sortOrder: 1,
  createdAt: 1, ...overrides,
});

describe('Today inbox', () => {
  it('shows ready work before in progress work, including overdue and undated tasks', () => {
    const rows = visibleTodayTasks([
      task({ id: 'progress', status: 'in_progress' }),
      task({ id: 'future', date: '2026-12-13' }),
      task({ id: 'overdue', date: '2026-12-11' }),
      task({ id: 'ready' }),
    ], '2026-12-12', 100);
    expect(rows.map((row) => row.id)).toEqual(['overdue', 'ready', 'progress']);
  });

  it('removes settled, archived, and snoozed work until it returns', () => {
    const rows = visibleTodayTasks([
      task({ id: 'done', done: true }),
      task({ id: 'archived', archivedAt: 20 }),
      task({ id: 'sleep', snoozedUntil: 101 }),
      task({ id: 'hidden', hiddenOn: '2026-12-12' }),
      task({ id: 'awake', snoozedUntil: 100 }),
    ], '2026-12-12', 100);
    expect(rows.map((row) => row.id)).toEqual(['awake']);
  });

  it('computes task updates for Today drag-and-drop targets', () => {
    const quickTask = task({ id: 'q', projectId: null, status: 'ready' });
    const projectTask = task({ id: 'p', projectId: 'site', status: 'ready' });
    const activeTask = task({ id: 'ip', projectId: 'site', status: 'in_progress' });

    expect(todayDropUpdate(quickTask, todayProjectDrop('site'))).toEqual({ projectId: 'site' });
    expect(todayDropUpdate(projectTask, todayProjectDrop('site'))).toBeNull();
    expect(todayDropUpdate(projectTask, todayProjectDrop('studio'))).toEqual({ projectId: 'studio' });
    expect(todayDropUpdate(projectTask, TODAY_QUICK_DROP)).toEqual({ projectId: null });
    expect(todayDropUpdate(quickTask, TODAY_QUICK_DROP)).toBeNull();
    expect(todayDropUpdate(quickTask, TODAY_PROGRESS_DROP)).toEqual({ status: 'in_progress' });
    expect(todayDropUpdate(activeTask, TODAY_PROGRESS_DROP)).toBeNull();
    expect(todayDropUpdate(activeTask, todayProjectDrop('site'))).toEqual({ status: 'ready' });
    expect(todayDropUpdate(activeTask, todayProjectDrop('studio'))).toEqual({ projectId: 'studio', status: 'ready' });
    expect(todayDropUpdate(activeTask, TODAY_QUICK_DROP)).toEqual({ projectId: null, status: 'ready' });
  });
});
