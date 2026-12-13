import { queryAvailability } from '../../lib/queryAvailability';
import { useHabits, useRestDays, useSessions, useSettings, useTasks, useVacationDays } from '../../lib/hooks';
import { cadenceOf } from '../../lib/cadence';
import { keyToDate } from '../../lib/date';
import { currentStreak, effectiveGoal, focusMinutes, habitHeatmap, habitStreak, heatmap, minutesByHabitInRange, minutesInRange, todaySummary } from '../../lib/stats';
import { addDays, startOfToday } from '../../lib/time';
import type { Session } from '../../lib/types';
import { GoalBar } from '../../components/GoalBar';
import { HabitGrid } from '../../components/HabitGrid';
import { useTaskClock } from '../tasks/useTaskClock';
import { DayMark, HabitWeekTracker, WEEK_LENGTH, dayLabel } from '../habits/HabitWeekTracker';
import { taskFollowThrough } from './taskProgress';
import './progress.css';

const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const month = new Intl.DateTimeFormat(undefined, { month: 'short' });
const WEEKS = 18;
const LEGEND_MIN = [0, 8, 15, 30, 50];

export function Progress() {
  const query = useTasks();
  const { now, today } = useTaskClock(query.data ?? []);

  return (
    <div className="progress-page">
      <header className="progress-header">
        <h1 className="page-title">Progress</h1>
        <p>Your habits, the plans you finished, and your focus time.</p>
      </header>
      <div className="progress-columns progress-overview">
        <section className="progress-panel" aria-labelledby="progress-habit-tracker">
          <div className="progress-section-head">
            <h2 id="progress-habit-tracker">Habit tracker</h2>
            <span>Last 7 days</span>
          </div>
          <div className="progress-tracker"><HabitWeekTracker today={today} /></div>
        </section>
        <TaskFollowThrough today={today} now={now} query={query} />
      </div>
      <ActivityProgress today={today} />
    </div>
  );
}

function TaskFollowThrough({ today, now, query }: { today: string; now: number; query: ReturnType<typeof useTasks> }) {
  const days = taskFollowThrough(query.data ?? [], today, now, WEEK_LENGTH);
  const plan = days[days.length - 1];
  const availability = queryAvailability(query);
  const verdict = !plan.planned ? 'No tasks planned for today'
    : plan.finished === plan.planned ? 'Today’s plan is done' : 'Today’s plan is still open';

  return (
    <section className="progress-panel" aria-labelledby="progress-follow-through">
      <div className="progress-section-head">
        <h2 id="progress-follow-through">Task follow-through</h2>
        <span>Last 7 days</span>
      </div>
      {availability === 'error' ? <p role="alert" className="progress-note">Couldn’t load task follow-through. Refresh to try again.</p>
        : availability !== 'ready' ? <p role="status" className="progress-note">{availability === 'offline' ? 'Reconnect to load task follow-through.' : 'Loading task follow-through…'}</p> : <>
          <p className="progress-verdict">{verdict}</p>
          <ol className="progress-plan-week" aria-label="Scheduled tasks by day">
            {days.map(({ date, planned, finished }) => {
              const state = !planned ? 'off' : finished === planned ? 'done' : date === today ? 'open' : 'missed';
              const label = state === 'off' ? 'Nothing planned' : state === 'done' ? 'All done' : state === 'open' ? 'Still open' : 'Unfinished';
              return <li key={date} data-today={date === today || undefined}>
                <time dateTime={date}>{date === today ? 'Today' : dayLabel(date)}</time>
                <DayMark date={date} state={state} label={label} />
              </li>;
            })}
          </ol>
          <ul className="week-mark-legend progress-plan-legend" aria-label="Task follow-through legend">
            <li><DayMark state="done" label="All done" /> All done</li>
            <li><DayMark state="missed" label="Unfinished" /> Unfinished</li>
            <li><DayMark state="off" label="Nothing planned" /> Nothing planned</li>
          </ul>
          <p className="progress-note">A day gets a check when every task planned for it was done by the end of that day. Based on your current task dates.</p>
        </>}
    </section>
  );
}

function ActivityProgress({ today }: { today: string }) {
  const sessionQuery = useSessions();
  const habitQuery = useHabits();
  const { data: settings } = useSettings();
  const restQuery = useRestDays();
  const vacationQuery = useVacationDays();
  const sessions = sessionQuery.data ?? [];
  const habits = habitQuery.data ?? [];
  const restDays = new Set(restQuery.data?.map(({ date }) => date));
  const vacationDays = new Set(vacationQuery.data?.map(({ date }) => date));
  const weekStart = settings?.weekStart ?? 1;

  const activityAvailability = queryAvailability(sessionQuery);
  if (activityAvailability !== 'ready') {
    return (
      <section className="progress-panel" aria-labelledby="progress-activity">
        <h2 id="progress-activity">Focus &amp; activity</h2>
        {activityAvailability === 'error' ? (
          <p className="progress-note" role="alert">Couldn’t load focus or habit activity. Check your connection and try again.</p>
        ) : (
          <p className="progress-note" role="status">{activityAvailability === 'offline' ? 'Reconnect to load focus and habit activity.' : 'Loading focus and habit activity…'}</p>
        )}
      </section>
    );
  }

  const midnight = startOfToday();
  const last7 = addDays(midnight, -6);
  const last30 = addDays(midnight, -29);
  const summary = todaySummary(sessions);
  const byHabit = minutesByHabitInRange(sessions, last7);
  const todayHabitMin = Math.round(Object.values(summary.minutesByHabit).reduce((sum, minutes) => sum + minutes, 0));
  const periods = [
    { label: 'Today', total: summary.minutes, focus: focusMinutes(sessions, midnight) },
    { label: 'Last 7 days', total: minutesInRange(sessions, last7), focus: focusMinutes(sessions, last7) },
    { label: 'Last 30 days', total: minutesInRange(sessions, last30), focus: focusMinutes(sessions, last30) },
  ];
  const ranked = habits.filter((habit) => !habit.archived)
    .map((habit) => ({ habit, recentMinutes: Math.round(byHabit[habit.id] ?? 0) }))
    .sort((a, b) => Number(a.habit.kind === 'abstain') - Number(b.habit.kind === 'abstain') || b.recentMinutes - a.recentMinutes);
  const streak = queryAvailability(restQuery) === 'ready' ? currentStreak(sessions, undefined, restDays) : null;
  const habitAvailability = queryAvailability(habitQuery);
  const goalAvailability = queryAvailability(restQuery, vacationQuery);
  const habitDetailsReady = goalAvailability === 'ready';

  return (
    <div className="progress-columns progress-activity-columns">
      <section className="progress-panel" aria-labelledby="progress-activity">
        <div className="progress-section-head">
          <h2 id="progress-activity">Focus &amp; activity</h2>
          {streak != null && <span>{streak ? `${streak}-day activity streak` : 'No activity streak yet'}</span>}
        </div>
        <table className="progress-time-table" aria-label="Logged and focus minutes by period">
          <thead><tr><th scope="col">Period</th><th scope="col">Total time</th><th scope="col">Timer focus</th></tr></thead>
          <tbody>
            {periods.map(({ label, total, focus }) => (
              <tr key={label}>
                <th scope="row">{label}</th><td>{total} min</td><td>{Math.round(focus)} min</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ActivityCalendar sessions={sessions} weekStart={weekStart} today={today} />
      </section>

      <section className="progress-panel" aria-labelledby="progress-habits">
        <div className="progress-section-head">
          <h2 id="progress-habits">By habit</h2>
          {habitAvailability === 'ready' && ranked.length > 0 && <span>{todayHabitMin} min today</span>}
        </div>
        {habitAvailability === 'error' ? (
          <p className="progress-note" role="alert">Couldn’t load habits. Focus and activity are still available.</p>
        ) : habitAvailability !== 'ready' ? (
          <p className="progress-note" role="status">{habitAvailability === 'offline' ? 'Reconnect to load habits.' : 'Loading habits…'}</p>
        ) : ranked.length === 0 ? (
          <p className="progress-note">No active habits to show. Once you add a habit, you’ll see its history here.</p>
        ) : (
          <>
            {!habitDetailsReady && (
              <p className="progress-note">{goalAvailability === 'error' ? 'Goals and streaks are unavailable.' : goalAvailability === 'offline' ? 'Reconnect to load goals and streaks.' : 'Loading goals and streaks…'}</p>
            )}
            <ul className="progress-habits" role="list">
              {ranked.map(({ habit, recentMinutes }) => {
                const minutes = summary.minutesByHabit[habit.id] ?? 0;
                const cadence = cadenceOf(habit);
                const unit = cadence === 'weekly' ? 'week' : cadence === 'monthly' ? 'month' : 'day';
                const abstain = habit.kind === 'abstain';
                const logged = habit.kind !== 'time' ? habitHeatmap(sessions, 7, habit.id).filter(d => d.done).length : null;
                const goal = habitDetailsReady && cadence === 'daily' ? effectiveGoal(habit, midnight, vacationDays) : null;
                const run = habitDetailsReady ? habitStreak(habit, sessions, restDays, vacationDays) : null;

                return (
                  <li key={habit.id}>
                    <div className="progress-section-head">
                      <h3>{habit.name}</h3>
                      {run != null && run > 0 && <span>{run}-{unit} {abstain ? 'clean ' : ''}streak</span>}
                      {run === 0 && abstain && <span>No clean streak yet</span>}
                    </div>
                    {logged !== null ? <p>{logged} {logged === 1 ? 'day' : 'days'} logged in the last 7 days</p> : (
                      <>
                        {goal ? <GoalBar done={minutes} goal={goal} rgb="var(--accent-text)" /> : <p>{Math.round(minutes)} min today</p>}
                        <p>{recentMinutes} min in the last 7 days</p>
                      </>
                    )}
                    <HabitGrid habit={habit} sessions={sessions} weekStart={weekStart} />
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

function intensity(minutes: number) {
  if (minutes <= 0) return 'rgb(var(--ink-700))';
  const opacity = minutes < 10 ? .3 : minutes < 20 ? .5 : minutes < 40 ? .75 : 1;
  return `rgb(var(--accent-text) / ${opacity})`;
}

function ActivityCalendar({ sessions, weekStart, today }: { sessions: Session[]; weekStart: number; today: string }) {
  const days = heatmap(sessions, WEEKS * 7);
  const lead = (keyToDate(days[0].date).getDay() - weekStart + 7) % 7;
  const cells = [...Array<null>(lead).fill(null), ...days];
  const weeks = Array.from({ length: Math.ceil(cells.length / 7) }, (_, index) => cells.slice(index * 7, index * 7 + 7));
  const firstDates = weeks.map((_, index) => keyToDate(days[Math.max(0, index * 7 - lead)].date));

  return (
    <figure className="progress-calendar">
      <figcaption className="progress-section-head">
        <span>Minutes per day</span>
        <span>Last {WEEKS} weeks</span>
      </figcaption>
      <div className="progress-calendar-weeks" aria-hidden="true">
        {weeks.map((week, index) => (
          <div className="progress-calendar-week" key={firstDates[index].getTime()}>
            <div className="progress-calendar-month">
              {firstDates[index].getMonth() !== firstDates[index - 1]?.getMonth() && month.format(firstDates[index])}
            </div>
            {week.map((day, dayIndex) => day ? (
              <div
                key={day.date}
                className={`progress-calendar-cell${day.date === today ? ' is-today' : ''}`}
                title={`${day.date}: ${day.minutes} min`}
                style={{ backgroundColor: intensity(day.minutes) }}
              />
            ) : <div key={dayIndex} className="progress-calendar-cell" />)}
          </div>
        ))}
      </div>
      <div className="progress-legend" aria-hidden="true">
        Less {LEGEND_MIN.map((minutes) => <span key={minutes} style={{ backgroundColor: intensity(minutes) }} />)} More
      </div>
    </figure>
  );
}
