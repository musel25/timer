import { Check, Circle, Minus } from 'lucide-react';
import { adherenceDays } from '../../lib/adherence';
import { cadenceOf } from '../../lib/cadence';
import { keyToDate } from '../../lib/date';
import { useHabits, useRestDays, useSessions, useVacationDays } from '../../lib/hooks';
import { queryAvailability } from '../../lib/queryAvailability';
import type { Session } from '../../lib/types';
import './HabitWeekTracker.css';

const shortWeekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const longDate = new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric' });
export const WEEK_LENGTH = 7;
export type DayMarkState = 'done' | 'open' | 'missed' | 'off';

export function dayLabel(date: string) {
  return shortWeekday.format(keyToDate(date));
}

export function DayMark({ state, label, date }: { state: DayMarkState; label: string; date?: string }) {
  const Icon = state === 'done' ? Check : state === 'off' ? Minus : Circle;
  const description = date ? `${longDate.format(keyToDate(date))}: ${label}` : label;
  return <span className="week-mark" data-state={state} title={date ? description : undefined}>
    <Icon size={13} aria-hidden="true" />
    {date && <span className="sr-only">{description}</span>}
  </span>;
}

export function useHabitTrackerData() {
  const habits = useHabits();
  const sessions = useSessions();
  const rest = useRestDays();
  const vacation = useVacationDays();
  return {
    availability: queryAvailability(habits, sessions, rest, vacation),
    habits: habits.data ?? [],
    sessions: sessions.data ?? [],
    restDays: new Set(rest.data?.map(row => row.date)),
    vacationDays: new Set(vacation.data?.map(row => row.date)),
  };
}

type TrackerData = ReturnType<typeof useHabitTrackerData>;

export function HabitWeekTracker({ today }: { today: string }) {
  const data = useHabitTrackerData();
  return <HabitWeekTrackerView today={today} data={data} />;
}

export function HabitWeekTrackerView({ today, data, compact = false }: { today: string; data: TrackerData; compact?: boolean }) {
  const { availability, habits, sessions, restDays, vacationDays } = data;
  if (availability === 'error') return <p className="habit-tracker-note" role="alert">Couldn’t load the habit tracker.</p>;
  if (availability !== 'ready') return <p className="habit-tracker-note" role="status">{availability === 'offline' ? 'Reconnect to load the habit tracker.' : 'Loading habit tracker…'}</p>;

  const logs = new Map<string, Session[]>();
  for (const session of sessions) {
    if (!session.habitId) continue;
    if (!logs.has(session.habitId)) logs.set(session.habitId, []);
    logs.get(session.habitId)!.push(session);
  }
  const midnight = keyToDate(today).getTime();
  const rows = habits
    .filter(habit => !habit.archived && cadenceOf(habit) === 'daily')
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(habit => ({ habit, days: adherenceDays([habit], logs.get(habit.id) ?? [], WEEK_LENGTH, restDays, vacationDays, midnight) }))
    .filter(({ days }) => days.some(day => day.total > 0) || days.every(day => day.rest));
  if (!rows.length) return <p className="habit-tracker-note">Daily habits with a goal or check-in will appear here.</p>;

  return <div className={`habit-tracker${compact ? ' habit-tracker-compact' : ''}`}>
    <table aria-label="Daily habit tracker">
      <thead><tr>
        <th scope="col">Daily habit</th>
        {rows[0].days.map(({ date }) => <th key={date} scope="col" data-today={date === today || undefined}>
          <time dateTime={date} aria-current={date === today ? 'date' : undefined} title={date === today ? 'Today' : undefined}>
            {dayLabel(date)}
          </time>
        </th>)}
      </tr></thead>
      <tbody>{rows.map(({ habit, days }) => <tr key={habit.id}>
        <th scope="row">{habit.name}</th>
        {days.map(({ date, done, total, rest }) => {
          const state = !total ? 'off' : done ? 'done' : date === today ? 'open' : 'missed';
          const label = !total ? rest ? 'Rest day' : 'No goal' : done ? 'Done' : state === 'open' ? 'Still open' : 'Unfinished';
          return <td key={date} data-today={date === today || undefined}><DayMark date={date} state={state} label={label} /></td>;
        })}
      </tr>)}</tbody>
    </table>
    <ul className="week-mark-legend" aria-label="Habit tracker legend">
      <li><DayMark state="done" label="Done" /> Done</li>
      <li><DayMark state="missed" label="Unfinished" /> Unfinished</li>
      <li><DayMark state="off" label="No goal" /> No goal / rest</li>
    </ul>
  </div>;
}
