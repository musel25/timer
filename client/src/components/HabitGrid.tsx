import type { Habit, Session } from '../lib/types';
import { habitHeatmap } from '../lib/stats';

const WEEKS = 18;

/**
 * A per-habit activity grid (18 weeks, 7 rows). Time habits shade each day by
 * the habit's minutes; check and abstinence habits fill days
 * they were marked. Mirrors the layout of the global "Minutes / day" graph.
 */
export function HabitGrid({ habit, sessions, weekStart }: { habit: Habit; sessions: Session[]; weekStart: number }) {
  const days = habitHeatmap(sessions, WEEKS * 7, habit.id);
  const firstDay = new Date(days[0].date + 'T00:00:00');
  const lead = (firstDay.getDay() - weekStart + 7) % 7;
  const empty = 'rgb(var(--ink-700))';

  function fill(d: { minutes: number; done: boolean }): string {
    if (habit.kind !== 'time') return d.done ? 'rgb(var(--accent-text))' : empty;
    if (d.minutes <= 0) return empty;
    const op = d.minutes < 10 ? 0.35 : d.minutes < 20 ? 0.55 : d.minutes < 40 ? 0.78 : 1;
    return `rgb(var(--accent-text) / ${op})`;
  }

  return (
    <div className="mt-3 max-w-sm">
      <div className="grid grid-flow-col auto-cols-fr gap-1" style={{ gridTemplateRows: 'repeat(7, 1fr)' }}>
        {Array.from({ length: lead }).map((_, i) => (
          <div key={`lead${i}`} className="h-3" />
        ))}
        {days.map((d) => (
          <div
            key={d.date}
            title={habit.kind !== 'time' ? `${d.date}: ${d.done ? 'done' : '—'}` : `${d.date}: ${d.minutes} min`}
            className="h-3 rounded-[3px]"
            style={{ backgroundColor: fill(d) }}
          />
        ))}
      </div>
    </div>
  );
}
