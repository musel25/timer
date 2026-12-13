import { useEffect, useRef, useState } from 'react';
import { useDeleteSession, useHabits, useLogSession, useRestDays, useSessions, useVacationDays } from '../../lib/hooks';
import { cadenceOf, isAnchorDay, periodKey } from '../../lib/cadence';
import { todayKey } from '../../lib/date';
import { effectiveGoal, isHabitDoneToday, todaySummary } from '../../lib/stats';
import type { Habit } from '../../lib/types';
import { EntryForm, type EntrySubmission } from './EntryForm';
import { lastEntryFor } from './entries';
import { goalLogAmount } from './HabitCard';

/** Both lists use the same local day, completion rules, and manual session writes. */
export function useRoutines() {
  const habitsQuery = useHabits();
  const sessionsQuery = useSessions();
  const restQuery = useRestDays();
  const vacationQuery = useVacationDays();
  const queries = [habitsQuery, sessionsQuery, restQuery, vacationQuery];
  const log = useLogSession();
  const remove = useDeleteSession();
  const [editing, setEditing] = useState<Habit | null>(null);
  const writing = useRef<string | null>(null);
  const release = () => { writing.current = null; };
  const sessions = sessionsQuery.data ?? [];
  const habits = (habitsQuery.data ?? []).filter(h => !h.archived);
  const restDays = new Set(restQuery.data?.map(row => row.date));
  const vacationDays = new Set(vacationQuery.data?.map(row => row.date));
  const today = todayKey();
  const rest = restDays.has(today);
  const summary = todaySummary(sessions);
  const saving = log.isPending || remove.isPending;
  const failed = log.isError || remove.isError;
  const clearError = () => { log.reset(); remove.reset(); };

  // Weekly/monthly time targets count full occurrences, not daily minutes.
  const goal = (h: Habit) => cadenceOf(h) === 'daily' ? effectiveGoal(h, Date.now(), vacationDays) : h.dailyGoalMin;
  const minutes = (h: Habit) => summary.minutesByHabit[h.id] ?? 0;
  const amount = (h: Habit) => {
    if (h.kind !== 'time') return 0;
    const target = goal(h);
    if (cadenceOf(h) === 'daily' && target && minutes(h) < target) {
      return Math.round((target - minutes(h)) * 60) / 60;
    }
    return goalLogAmount(h, target);
  };
  const done = (h: Habit) => cadenceOf(h) === 'daily' && h.kind === 'time' && !goal(h)
    ? summary.doneHabitIds.has(h.id) : isHabitDoneToday(h, summary, goal(h), sessions);
  const optional = (h: Habit) => cadenceOf(h) === 'daily' && (rest || (h.kind === 'time' && !goal(h)));
  const due = habits.filter(h => h.hiddenOn !== today && (cadenceOf(h) !== 'daily'
    ? isAnchorDay(h) : !rest && (h.kind !== 'time' || goal(h) !== 0)));

  function latest(h: Habit) {
    const cadence = cadenceOf(h);
    const period = periodKey(cadence, Date.now());
    return sessions.filter(s => s.completed && s.category !== 'focus' && s.habitId === h.id &&
      periodKey(cadence, s.startedAt) === period).sort((a, b) => b.endedAt - a.endedAt || b.createdAt - a.createdAt)[0];
  }
  function undo(h: Habit) {
    const session = latest(h);
    if (!session || saving || writing.current === h.id) return;
    if ((session.note || session.entry || session.timerId) &&
        !window.confirm(`Remove the last ${h.name} log, including its time and any notes?`)) return;
    writing.current = h.id;
    clearError();
    remove.mutate(session.id, { onSettled: release });
  }
  function open(h: Habit) {
    clearError();
    setEditing(h);
  }
  function save(h: Habit, entry: EntrySubmission) {
    if (saving || writing.current === h.id) return;
    writing.current = h.id;
    clearError();
    log.mutate({ habitId: h.id, cadence: cadenceOf(h), ...entry }, { onSuccess: () => setEditing(null), onSettled: release });
  }
  function complete(h: Habit) {
    if (saving || done(h)) return;
    if (h.template) open(h);
    else save(h, { minutes: amount(h), note: null, entry: null });
  }

  const feedback = editing ? (
    <LogDialog name={editing.name} saving={saving} onClose={() => setEditing(null)}>
      {failed && <p role="alert">Could not save. Your entry is still here. Try again.</p>}
      <fieldset disabled={saving}>
        <EntryForm habit={editing} defaultMinutes={amount(editing)} seed={lastEntryFor(sessions, editing.id) ?? {}}
          onDone={entry => save(editing, entry)} onCancel={() => setEditing(null)} />
      </fieldset>
    </LogDialog>
  ) : failed ? <p role="alert" className="routine-feedback">Could not save the change. Try again.</p> : null;

  return { habits, sessions, restDays, vacationDays, rest, due, goal, minutes, amount, done, optional, latest,
    complete, open, undo, feedback, saving, loading: queries.some(q => q.isLoading), error: queries.some(q => q.isError) };
}

export type Routines = ReturnType<typeof useRoutines>;

function LogDialog({ name, saving, onClose, children }: {
  name: string; saving: boolean; onClose: () => void; children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (dialog.showModal) dialog.showModal();
    else dialog.open = true;
    return () => dialog.close?.();
  }, []);
  return <dialog ref={ref} data-modal aria-label={`Log ${name}`} className="habit-dialog"
    onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}>
    {children}
  </dialog>;
}
