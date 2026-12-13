import * as Menu from '@radix-ui/react-dropdown-menu';
import { useLayoutEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Check, Ellipsis, History, Pencil, SquarePen, Undo2 } from 'lucide-react';
import type { Habit } from '../../lib/types';
import { HabitIcon } from '../../lib/habitIcons';
import { cadenceOf } from '../../lib/cadence';
import type { Routines } from './useRoutines';

/** Custom logging remains available even on a day without a goal. */
export function goalLogAmount(habit: Habit, goalMin?: number | null): number {
  if (goalMin && goalMin > 0) return goalMin;
  if (habit.dailyGoalMin && habit.dailyGoalMin > 0) return habit.dailyGoalMin;
  return habit.defaultDurationMin ?? habit.durations?.[0] ?? 10;
}

export function HabitCard({ habit, routines, detail, streak }: {
  habit: Habit; routines: Routines; detail?: string; streak?: number;
}) {
  const { id, name, template, kind } = habit;
  const done = routines.done(habit);
  const minutes = routines.amount(habit);
  const target = routines.goal(habit);
  const logged = Math.round(routines.minutes(habit));
  const daily = cadenceOf(habit) === 'daily';
  const progress = kind === 'time' && daily && logged > 0 ? `${logged}${target ? `/${target}` : ''} min` : null;
  const last = routines.latest(habit);
  const occurrence = !daily && kind === 'time' && target ? `${target} min each` : null;
  const partial = last && occurrence && last.actualSeconds < target! * 60 ? `Last log: ${Math.round(last.actualSeconds / 60)} min, below goal` : null;
  const sub = [detail, progress, occurrence, partial, habit.note, streak ? `${streak} day streak` : null].filter(Boolean).join(' · ');
  const duration = `${+minutes.toFixed(2)} min`;
  const action = template ? 'Log entry' : kind === 'time' ? `Log ${duration}` : kind === 'abstain' ? 'Stayed off' : 'Done';
  const label = template ? `Log entry for ${name}` : `Complete ${name}${minutes ? ` · ${duration}` : ''}`;
  const primary = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  useLayoutEffect(() => {
    if (!routines.saving && restoreFocus.current) {
      if (document.activeElement === document.body) primary.current?.focus();
      restoreFocus.current = false;
    }
  }, [done, routines.saving]);
  const content = <>
    <span className="routine-mark">{done ? <Check size={14} strokeWidth={3} /> : template ? <SquarePen size={16}/> : null}</span>
    <span className="routine-copy"><strong title={name}>{name}</strong>{sub && <small title={sub}>{sub}</small>}</span>
  </>;
  return <div className={`routine-row${done ? ' is-done' : ''}`}>
    {done ? <>
      <div className="routine-main">{content}<span className="sr-only">Completed</span></div>
      <button type="button" className="routine-undo" disabled={routines.saving} title="Undo last log"
        ref={primary} aria-label={`Undo ${name}`} onClick={() => { restoreFocus.current = true; routines.undo(habit); }}><Undo2 size={14}/>{daily ? 'Undo' : 'Undo last log'}</button>
    </> : <button ref={primary} className="routine-main" type="button" disabled={routines.saving} aria-label={label}
      onClick={() => { restoreFocus.current = true; routines.complete(habit); }}>
      {content}<span className="routine-action">{action}</span>
    </button>}
    <Menu.Root>
      <Menu.Trigger className="routine-options" aria-label={`Options for ${name}`}><Ellipsis size={18}/></Menu.Trigger>
      <Menu.Portal><Menu.Content className="today-snooze-menu" align="end" sideOffset={4}>
        <Menu.Label className="routine-menu-label"><HabitIcon name={habit.emoji} size={16}/>{name}</Menu.Label>
        <Menu.Item className="today-snooze-option" disabled={routines.saving} onSelect={() => routines.open(habit)}>
          <SquarePen size={15}/>{template ? 'Log entry' : kind === 'time' ? 'Custom log' : 'Log with note'}
        </Menu.Item>
        {!done && last && <Menu.Item className="today-snooze-option" disabled={routines.saving} onSelect={() => routines.undo(habit)}>
          <Undo2 size={15}/>Undo last log
        </Menu.Item>}
        <Menu.Item asChild><Link className="today-snooze-option" to={`/habits/${id}`}><History size={15}/>View history</Link></Menu.Item>
        <Menu.Item asChild><Link className="today-snooze-option" to={`/habits/${id}/edit`}><Pencil size={15}/>Edit habit</Link></Menu.Item>
      </Menu.Content></Menu.Portal>
    </Menu.Root>
  </div>;
}
