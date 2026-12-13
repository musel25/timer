import type { Task } from '../../lib/types';

/** Restoring from history must make the task visible in the daily inbox. */
export function restoreToToday(id: string, day: string): Partial<Task> & { id: string } {
  return { id, done: false, date: day, status: 'ready', snoozedUntil: null, archivedAt: null, hiddenOn: null };
}
