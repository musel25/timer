import type { Task } from '../../lib/types';

/** The daily inbox contains work due now, including undated capture and overdue work. */
export function visibleTodayTasks(tasks: Task[], day: string, now: number): Task[] {
  return tasks
    .filter((task) => !task.done && task.archivedAt == null && task.hiddenOn !== day &&
      (task.date == null || task.date <= day) &&
      (task.snoozedUntil == null || task.snoozedUntil <= now))
    .sort((a, b) => {
      const state = Number(a.status === 'in_progress') - Number(b.status === 'in_progress');
      return state || a.sortOrder - b.sortOrder || a.createdAt - b.createdAt;
    });
}
