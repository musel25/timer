import type { Task } from '../../lib/types';

export const TODAY_QUICK_DROP = 'quick';
export const TODAY_PROGRESS_DROP = 'in_progress';
export const todayProjectDrop = (projectId: string) => `project:${projectId}`;

/** The daily list contains work scheduled for today or overdue, excluding unscheduled tasks. */
export function visibleTodayTasks(tasks: Task[], day: string, now: number): Task[] {
  return tasks
    .filter((task) => !task.done && task.archivedAt == null && task.hiddenOn !== day &&
      task.date != null && task.date <= day &&
      (task.snoozedUntil == null || task.snoozedUntil <= now))
    .sort((a, b) => {
      const state = Number(a.status === 'in_progress') - Number(b.status === 'in_progress');
      return state || a.sortOrder - b.sortOrder || a.createdAt - b.createdAt;
    });
}

export function todayDropUpdate(task: Task, targetId: string): Partial<Task> | null {
  if (targetId === TODAY_PROGRESS_DROP) {
    return task.status === 'in_progress' ? null : { status: 'in_progress' };
  }
  if (targetId === TODAY_QUICK_DROP) {
    const patch: Partial<Task> = {};
    if (task.projectId !== null) patch.projectId = null;
    if (task.status === 'in_progress') patch.status = 'ready';
    return Object.keys(patch).length ? patch : null;
  }
  if (targetId.startsWith('project:')) {
    const projectId = targetId.slice('project:'.length);
    if (!projectId) return null;
    const patch: Partial<Task> = {};
    if (task.projectId !== projectId) patch.projectId = projectId;
    if (task.status === 'in_progress') patch.status = 'ready';
    return Object.keys(patch).length ? patch : null;
  }
  return null;
}
