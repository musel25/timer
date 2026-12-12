import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Task } from '../../lib/types';
import { useRun } from '../run/RunContext';
import { DEFAULT_QUICK_MINUTES, quickRunSpec } from './quickRun';
import './TodayTimer.css';

const DURATIONS = [5, DEFAULT_QUICK_MINUTES, 25, 45];

export function TodayTimer({ tasks = [] }: { tasks?: Pick<Task, 'id' | 'title'>[] }) {
  const id = useId();
  const { activeRun, openRun, startRun } = useRun();
  const [minutes, setMinutes] = useState(DEFAULT_QUICK_MINUTES);
  const [taskId, setTaskId] = useState('');
  const selected = tasks.find(t => t.id === taskId);

  return (
    <section className="today-focus-timer" aria-labelledby={`${id}-title`}>
      <header className="today-focus-timer__header">
        <h2 id={`${id}-title`}>Focus timer</h2>
        <Link to="/timer" className="today-focus-timer__link">Saved timers</Link>
      </header>

      {!activeRun && tasks.length > 0 && (
        <select className="today-focus-task" aria-label="Focus on task" value={selected?.id ?? ''}
          onChange={event => setTaskId(event.target.value)}>
          <option value="">Choose a task (optional)</option>
          {tasks.map(task => <option key={task.id} value={task.id}>{task.title}</option>)}
        </select>
      )}
      {activeRun ? (
        <div className="today-focus-timer__status">
          <p>Timer in progress</p>
          <strong>{activeRun.label}</strong>
        </div>
      ) : (
        <fieldset className="today-focus-timer__duration">
          <legend>Duration</legend>
          <div className="today-focus-timer__options">
            {DURATIONS.map((option) => (
              <label key={option}>
                <input type="radio" name={`${id}-duration`} checked={minutes === option} onChange={() => setMinutes(option)} />
                <span>{option} min</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <button
        type="button"
        className="today-focus-timer__action"
        aria-haspopup={activeRun ? 'dialog' : undefined}
        onClick={(event) => activeRun ? openRun(event.currentTarget) : startRun(quickRunSpec(minutes, selected?.title))}
      >
        {activeRun ? 'Open timer' : `Start ${minutes} min`}
      </button>
    </section>
  );
}
