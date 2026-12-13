import { addDaysKey, dateToKey } from '../../lib/date';
import type { Task } from '../../lib/types';

/** Current scheduled dates only. Undated work has no daily plan to grade. */
export function taskFollowThrough(tasks: Task[], today: string, now: number, days: number) {
  const week = Array.from({ length: days }, (_, index) => ({ date: addDaysKey(today, index - days + 1), planned: 0, finished: 0 }));
  const byDay = new Map(week.map(day => [day.date, day]));
  for (const task of tasks) {
    if (!task.date || task.archivedAt != null) continue;
    const day = byDay.get(task.date);
    if (!day) continue;
    day.planned++;
    if (task.done && (task.completedAt == null ? day.date === today
      : task.completedAt <= now && dateToKey(new Date(task.completedAt)) <= day.date)) day.finished++;
  }
  return week;
}
