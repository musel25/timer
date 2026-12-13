import { addDaysKey, dateToKey } from '../../lib/date';
import type { Task } from '../../lib/types';

export function taskProgress(tasks: Task[], today: string, now: number) {
  const days = Array.from({ length: 7 }, (_, index) => ({ date: addDaysKey(today, index - 6), count: 0 }));
  const byDay = new Map(days.map((day) => [day.date, day]));
  let scheduled = 0;
  let settled = 0;
  let snoozed = 0;
  let total = 0;
  let overdue = 0;
  let undated = 0;

  for (const task of tasks) {
    if (!task.done && task.archivedAt == null) {
      if (task.date == null) undated++;
      else if (task.date < today) overdue++;
    }
    if (task.date === today && task.archivedAt == null) {
      scheduled++;
      if (task.done) settled++;
      else if (task.snoozedUntil != null && task.snoozedUntil > now) snoozed++;
    }
    if (!task.done || task.completedAt == null || task.completedAt > now) continue;
    const day = byDay.get(dateToKey(new Date(task.completedAt)));
    if (day) {
      day.count++;
      total++;
    }
  }

  return { scheduled, settled, snoozed, days, total, overdue, undated };
}
