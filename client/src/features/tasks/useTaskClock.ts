import { useEffect, useReducer } from 'react';
import { addDays, dayKey, startOfToday } from '../../lib/time';
import type { Task } from '../../lib/types';

/** Redraw only at the next snooze expiry or day boundary, and on return to the tab. */
export function useTaskClock(tasks: Task[]) {
  const [, refresh] = useReducer(n => n + 1, 0);
  const now = Date.now();
  let next = addDays(startOfToday(), 1);
  for (const { done, archivedAt, snoozedUntil } of tasks) {
    if (!done && archivedAt == null && snoozedUntil != null && snoozedUntil > now) {
      next = Math.min(next, snoozedUntil);
    }
  }
  useEffect(() => {
    const timer = window.setTimeout(refresh, Math.max(0, next - Date.now()));
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [next]);
  return { now, today: dayKey(now) };
}
