import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { Stepper } from '../../components/Stepper';
import { useTimers } from '../../lib/hooks';
import { pomodoroRunSpec, runSpecFromPreset } from '../../lib/presets';
import { humanDuration } from '../../lib/time';
import type { Task } from '../../lib/types';
import { useRun } from '../run/RunContext';
import { DEFAULT_QUICK_MINUTES, quickRunSpec } from './quickRun';
import './TodayTimer.css';

const DURATIONS = [5, DEFAULT_QUICK_MINUTES, 25, 45];
const CLASSIC_PROGRAM = pomodoroRunSpec({ work: 25, short: 5, long: 15, longEvery: 4, rounds: 4, prepSeconds: 0 }, 'Classic Pomodoro');

export function TodayTimer({ tasks = [], initialMode = 'countdown' }: {
  tasks?: Pick<Task, 'id' | 'title'>[];
  initialMode?: 'countdown' | 'pomodoro';
}) {
  const id = useId();
  const { activeRun, openRun, startRun } = useRun();
  const presets = useTimers();
  const programs = (presets.data ?? []).filter(preset => preset.type === 'pomodoro' && !preset.archived);
  const [mode, setMode] = useState(initialMode);
  const [duration, setDuration] = useState<number | 'custom'>(DEFAULT_QUICK_MINUTES);
  const [customMinutes, setCustomMinutes] = useState(DEFAULT_QUICK_MINUTES);
  const minutes = duration === 'custom' ? customMinutes : duration;
  const [programId, setProgramId] = useState('');
  const [taskId, setTaskId] = useState('');
  const selected = tasks.find(t => t.id === taskId);
  const preset = programs.find(program => program.id === programId);
  const program = preset ? runSpecFromPreset(preset) : CLASSIC_PROGRAM;
  const work = program.phases?.filter(phase => phase.kind === 'work') ?? [];
  const breaks = [...new Set(program.phases?.filter(phase => phase.kind === 'rest' || phase.kind === 'cooldown').map(phase => phase.seconds))];

  function launch() {
    if (mode === 'countdown') startRun(quickRunSpec(minutes, selected?.title));
    else startRun({ ...program, label: selected?.title ?? program.label });
  }

  return (
    <section className="today-focus-timer" aria-labelledby={`${id}-title`}>
      <header className="today-focus-timer__header">
        <h2 id={`${id}-title`}>Focus timer</h2>
        <Link to="/timer" className="today-focus-timer__link">Saved timers</Link>
      </header>

      {!activeRun && <fieldset className="today-focus-timer__mode">
        <legend className="sr-only">Timer mode</legend>
        <div className="today-focus-timer__options">
          <label>
            <input type="radio" name={`${id}-mode`} checked={mode === 'countdown'} onChange={() => setMode('countdown')} />
            <span>Countdown</span>
          </label>
          <label>
            <input type="radio" name={`${id}-mode`} checked={mode === 'pomodoro'} onChange={() => setMode('pomodoro')} />
            <span>Pomodoro</span>
          </label>
        </div>
      </fieldset>}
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
      ) : mode === 'countdown' ? (
        <fieldset className="today-focus-timer__duration">
          <legend>Duration</legend>
          <div className="today-focus-timer__options">
            {DURATIONS.map((option) => (
              <label key={option}>
                <input type="radio" name={`${id}-duration`} checked={duration === option} onChange={() => setDuration(option)} />
                <span>{option} min</span>
              </label>
            ))}
            <label>
              <input type="radio" name={`${id}-duration`} checked={duration === 'custom'} onChange={() => setDuration('custom')} />
              <span>Custom</span>
            </label>
          </div>
          {duration === 'custom' && <div className="today-focus-timer__custom">
            <Stepper label="Minutes" value={customMinutes} onChange={setCustomMinutes} min={1} max={180} />
          </div>}
        </fieldset>
      ) : <div className="today-focus-timer__program">
        <label htmlFor={`${id}-program`}>Pomodoro program</label>
        <select id={`${id}-program`} className="today-focus-task" value={preset?.id ?? ''}
          onChange={event => setProgramId(event.target.value)}>
          <option value="">Classic 25/5</option>
          {programs.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select>
        <p>{work.length} {work.length === 1 ? 'round' : 'rounds'} · {humanDuration(work[0]?.seconds ?? 0)} focus{breaks.length > 0 && ` · ${breaks.map(humanDuration).join(' / ')} breaks`}</p>
        {presets.isError && <p role="status">Saved programs couldn’t load. The classic program is available.</p>}
      </div>}

      <button
        type="button"
        className="today-focus-timer__action"
        aria-haspopup={activeRun ? 'dialog' : undefined}
        onClick={(event) => activeRun ? openRun(event.currentTarget) : launch()}
      >
        {activeRun ? 'Open timer' : mode === 'pomodoro' ? 'Start Pomodoro' : `Start ${minutes} min`}
      </button>
    </section>
  );
}
