import { Flame, Repeat2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { keyToDate } from '../../lib/date';
import { adherenceDays } from '../../lib/adherence';
import { HabitWeekTrackerView, useHabitTrackerData } from './HabitWeekTracker';
import { currentStreak } from '../../lib/stats';

const DAYS = 7;

/** Accent opacity for a day's fraction. Deliberately coarse: the square says
 *  "none / some / most / all" at a glance, and nothing finer is readable at
 *  12px anyway. */
function fill(done: number, total: number): string {
  if (total === 0 || done === 0) return 'rgb(var(--ink-700))';
  const frac = done / total;
  const op = frac >= 1 ? 1 : frac >= 0.66 ? 0.72 : frac >= 0.33 ? 0.46 : 0.26;
  return `rgb(var(--accent) / ${op})`;
}

/**
 * The one-line answer to "am I following my habits?": streak, today's daily
 * habits as a bar, and the last week as squares.
 *
 * It supports Today and Week with a compact habit summary.
 *
 * Minutes are on purpose absent. Minutes are the input; whether the day's
 * habits got done is the outcome, and only the outcome belongs in a glance.
 */
export function HabitGlance({ trackerDate }: { trackerDate?: string }) {
  const data = useHabitTrackerData();
  const showSummary = !trackerDate || data.availability === 'ready';
  return (
    <section className="habit-glance">
      <div className="mb-5 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold"><Repeat2 size={16} className="shrink-0 text-accent" />Habits today</h2>
        <Link to="/habits" className="text-xs font-semibold text-accent hover:underline">View habits</Link>
      </div>
      {showSummary && <HabitPulse trackerDate={trackerDate} data={data} />}
      {trackerDate && <HabitWeekTrackerView today={trackerDate} data={data} compact />}
    </section>
  );
}

function HabitPulse({ trackerDate, data }: { trackerDate?: string; data: ReturnType<typeof useHabitTrackerData> }) {
  const { habits, sessions, restDays, vacationDays } = data;
  const showWeek = !trackerDate;
  const days = adherenceDays(habits, sessions, DAYS, restDays, vacationDays, trackerDate ? keyToDate(trackerDate).getTime() : undefined);
  const today = days[days.length - 1];
  const streak = currentStreak(sessions, undefined, restDays);
  const pct = today.total > 0 ? (today.done / today.total) * 100 : 0;
  // Nothing to be faithful to yet (fresh install, or every habit weekly):
  // an empty bar and a row of grey squares would be a reproach for no reason.
  if (streak === 0 && days.every((d) => d.total === 0)) return !showWeek ? null : <p className="text-xs leading-relaxed text-slate-400">Your daily habit progress will appear here.</p>;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
      <span className="flex items-center gap-1 text-xs font-medium tabular-nums text-slate-400" title="Current streak">
        <Flame size={14} /> {streak} day streak
      </span>

      <span className="flex w-full items-center gap-2.5">
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-700">
          <span
            className="block h-full rounded-full bg-accent transition-all"
            style={{ width: `${pct}%` }}
          />
        </span>
        <span className={`text-sm tabular-nums ${today.done === today.total && today.total > 0 ? 'font-semibold text-accent' : 'text-slate-400'}`}>
          {today.total > 0 ? `${today.done}/${today.total} done` : today.rest ? 'rest' : '—'}
        </span>
      </span>

      {showWeek && <span className="flex items-center gap-1.5" aria-label="Habit completion over the last 7 days">
        {days.map((d, i) => (
          <span
            key={d.date}
            title={d.rest ? `${d.date} · rest day` : `${d.date} · ${d.done}/${d.total}`}
            className={`h-3.5 w-3.5 rounded-[4px] ${d.rest ? 'border border-dashed border-ink-500' : ''} ${
              i === days.length - 1 ? 'ring-1 ring-accent/60 ring-offset-1 ring-offset-transparent' : ''
            }`}
            style={{ backgroundColor: d.rest ? 'transparent' : fill(d.done, d.total) }}
          />
        ))}
        <span className="ml-1 text-[10px] text-slate-500">Last 7 days</span>
      </span>}
    </div>
  );
}
