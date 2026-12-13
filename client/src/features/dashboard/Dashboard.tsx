import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useGroups, useSettings } from '../../lib/hooks';
import { adherenceDays } from '../../lib/adherence';
import { keyToDate } from '../../lib/date';
import { cadenceOf } from '../../lib/cadence';
import { habitStreak } from '../../lib/stats';
import { HabitCard } from '../habits/HabitCard';
import { cadenceRows } from '../habits/cadenceRows';
import { useRoutines } from '../habits/useRoutines';
import { habitStarters } from '../habits/starters';
import { HabitIcon } from '../../lib/habitIcons';

export function Dashboard() {
  const routines = useRoutines();
  const { habits, sessions, restDays, vacationDays, done } = routines;
  const { data: groups = [] } = useGroups();
  const { data: settings } = useSettings();
  const [remaining, setRemaining] = useState(false);
  const days = adherenceDays(habits, sessions, 7, restDays, vacationDays);
  const today = days[6];
  const daily = habits.filter(h => cadenceOf(h) === 'daily' && !routines.optional(h));
  const optional = habits.filter(routines.optional);
  const sections = [...groups].sort((a, b) => a.sortOrder - b.sortOrder)
    .map(g => ({ id: g.id, name: g.name, list: daily.filter(h => h.groupId === g.id) }));
  sections.push({ id: 'other', name: sections.length ? 'Other' : 'Daily',
    list: daily.filter(h => !groups.some(g => g.id === h.groupId)) });
  if (optional.length) sections.push({ id: 'optional', name: 'Optional', list: optional });
  const calendar = (['weekly', 'monthly'] as const).map(cadence => ({
    title: cadence === 'weekly' ? 'This week' : 'This month',
    rows: cadenceRows(habits.filter(h => cadenceOf(h) === cadence), sessions, settings?.weekStart),
  }));

  return <div className="habits-workspace">
    <header className="workspace-heading">
      <h1 className="page-title">Habits</h1>
      <Link to="/habits/new" className="btn-accent"><Plus size={16}/> New habit</Link>
    </header>
    {routines.error ? <p role="alert">Could not load habits. Refresh to try again.</p>
      : routines.loading ? <p role="status">Loading habits…</p>
      : !habits.length ? <section className="habit-starters routine-panel">
        <div className="routine-heading"><h2>Start your first habit</h2></div>
        <p>Pick a starting point. You can change the name and goal before saving.</p>
        {habitStarters.map(({ key, name, icon, minutes }) => <Link key={key} to={`/habits/new?starter=${key}`}>
          <HabitIcon name={icon} size={19}/><strong>{name}</strong><span>{minutes ? `${minutes} min daily` : 'Daily check-in'}</span><Plus size={16}/>
        </Link>)}
      </section> : <>
      <div className="habit-summary">
        <p>{today.rest ? 'Rest day — no daily targets' : today.total ? `${today.done} of ${today.total} daily habits complete` : 'No daily targets today'}</p>
        {today.total > 0 && <progress aria-label="Daily habits completed" aria-valuemax={today.total} value={today.done} max={today.total}/>}
        <div className="habit-filter" role="group" aria-label="Show habits">
          <button aria-pressed={!remaining} onClick={() => setRemaining(false)}>All</button>
          <button aria-pressed={remaining} onClick={() => setRemaining(true)}>Remaining</button>
        </div>
      </div>
      {routines.saving && <p className="sr-only" role="status">Saving…</p>}
      {routines.feedback}
      <div className="habits-layout">
        <div className="habit-daily">
          {sections.map(({ id, name, list }) => {
            const visible = list.filter(h => !remaining || !done(h));
            return visible.length > 0 && <section key={id}>
              <div className="routine-heading"><h2>{name}</h2>{id !== 'optional' && <span>{list.filter(done).length} of {list.length} done</span>}</div>
              {visible.map(h => <HabitCard key={h.id} habit={h} routines={routines}
                streak={habitStreak(h, sessions, restDays, vacationDays)}/>) }
            </section>;
          })}
          {!daily.length && !optional.length ? <p className="routine-feedback">No daily habits. <Link to="/habits/new">Add one</Link></p>
            : remaining && [...daily, ...optional].every(done) && <p className="routine-feedback">All daily habits complete. <button onClick={() => setRemaining(false)}>Show all</button></p>}
        </div>
        <aside className="habit-agenda">
          <section className="habit-week"><h2>Last 7 days</h2>
            <div>{days.map(d => <div key={d.date} title={d.date} className={d.total && d.done >= d.total ? 'met' : ''}>
              <span>{keyToDate(d.date).toLocaleDateString(undefined, { weekday: 'short' })}</span>
              <strong>{d.rest ? 'Rest' : d.total ? `${d.done}/${d.total}` : '–'}</strong>
            </div>)}</div>
          </section>
          {calendar.map(({ title, rows }) => {
            const visible = rows.filter(r => !remaining || !r.satisfied);
            return visible.length > 0 && <section key={title}>
              <div className="routine-heading"><h2>{title}</h2><span>{rows.filter(r => r.satisfied).length} of {rows.length} done</span></div>
              {visible.map(r => <HabitCard key={r.habit.id} habit={r.habit} routines={routines}
                detail={[r.label, r.due, r.target > 1 ? `${r.done} of ${r.target}` : null].filter(Boolean).join(' · ')}/>)}
            </section>;
          })}
        </aside>
      </div>
    </>}
  </div>;
}
