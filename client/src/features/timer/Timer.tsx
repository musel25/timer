import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Play } from 'lucide-react';
import { Stepper } from '../../components/Stepper';
import { useDeleteTimer, useSaveTimer, useSessions, useTimers } from '../../lib/hooks';
import { describeBlock, runSpecFromPreset, type BlockShape } from '../../lib/presets';
import { studyByDay } from '../../lib/studyTracking';
import { timerTypeLabel } from '../../lib/timerMeta';
import { addDays, dayKey, humanDuration, startOfToday } from '../../lib/time';
import { useRun } from '../run/RunContext';
import type { TimerPreset } from '../../lib/types';
import { DEFAULT_QUICK_MINUTES, quickRunSpec } from './quickRun';

/** Unified Timer page: a compact quick-start, then the saved-timers grid (tap to launch). */
export function Timer() {
  const { data: timers = [] } = useTimers();
  const { data: sessions = [] } = useSessions();
  const del = useDeleteTimer();
  const save = useSaveTimer();
  const { activeRun, startRun } = useRun();
  const active = timers.filter((t) => !t.archived);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="hero">
        <h1 className="page-title">Timer</h1>
      </header>

      <QuickStart />

      <StudyRecord days={studyByDay(sessions)} />

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="label">Saved timers</h2>
          <Link to="/timers/new" className="btn-accent px-3 py-2 text-sm"><Plus size={15} /> New</Link>
        </div>
        {activeRun && active.length > 0 && (
          <p className="text-sm text-slate-400">Stop or finish the current timer to start a saved timer.</p>
        )}

        {active.length === 0 ? (
          <p className="py-8 text-center text-slate-500">
            No saved timers yet — create one with <span className="text-slate-300">+ New</span>.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {active.map((t) => (
              <TimerCard
                key={t.id}
                preset={t}
                canStart={!activeRun}
                onStart={() => startRun(runSpecFromPreset(t))}
                onDuplicate={() => save.mutate({ name: `${t.name} copy`, type: t.type, config: t.config })}
                onDelete={() => del.mutate(t.id)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function StudyRecord({ days }: { days: ReturnType<typeof studyByDay> }) {
  const today = startOfToday();
  const current = days[dayKey(today)] ?? { focusSeconds: 0, sets: 0 };
  const recent = Array.from({ length: 6 }, (_, offset) => {
    const date = addDays(today, -offset - 1);
    return { key: dayKey(date), date, total: days[dayKey(date)] };
  }).filter((day) => day.total && (day.total.focusSeconds > 0 || day.total.sets > 0));

  return (
    <section className="card p-5" aria-label="Study record">
      <h2 className="font-semibold">Study record</h2>
      <div className="mt-4 flex flex-wrap items-end gap-x-10 gap-y-4">
        <div>
          <div className="text-sm text-slate-400">Today</div>
          <div className="text-4xl font-bold tabular-nums tracking-tight">{current.focusSeconds ? humanDuration(current.focusSeconds) : '0m'}</div>
          <div className="mt-1 text-sm text-slate-400">Study time</div>
        </div>
        <div>
          <div className="text-2xl font-semibold tabular-nums">{current.sets} {current.sets === 1 ? 'set' : 'sets'}</div>
          <div className="mt-1 text-sm text-slate-400">Completed today</div>
        </div>
      </div>
      <p className="mt-4 text-sm text-slate-400">Breaks do not count as study time.</p>
      {recent.length > 0 && (
        <div className="mt-5 border-t border-white/10 pt-4">
          <h3 className="mb-2 text-sm font-semibold">Previous days</h3>
          <div className="space-y-2">
            {recent.map(({ key, date, total }) => (
              <div key={key} className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-slate-400">{new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(date)}</span>
                <span className="tabular-nums">{humanDuration(total!.focusSeconds)} · {total!.sets} {total!.sets === 1 ? 'set' : 'sets'}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function QuickStart() {
  const { activeRun, openRun, startRun } = useRun();
  const save = useSaveTimer();
  const [minutes, setMinutes] = useState(DEFAULT_QUICK_MINUTES);

  function savePreset() {
    const { type, config } = quickRunSpec(minutes);
    save.mutate({ name: `${minutes} min`, type, config });
  }

  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        {activeRun ? (
          <div className="min-w-0">
            <p className="text-sm text-slate-400">Timer in progress</p>
            <p className="break-words font-semibold">{activeRun.label}</p>
          </div>
        ) : (
          <Stepper label="Quick start" value={minutes} onChange={setMinutes} min={1} max={180} suffix="min" />
        )}
        <div className="flex gap-2">
          <button type="button" className="btn-accent px-5 py-3 text-base"
            aria-haspopup={activeRun ? 'dialog' : undefined}
            onClick={(event) => activeRun ? openRun(event.currentTarget) : startRun(quickRunSpec(minutes))}>
            {activeRun ? 'Open timer' : <><Play size={18} fill="currentColor" /> Start</>}
          </button>
          {!activeRun && <button className="btn-outline px-4 py-3" onClick={savePreset} disabled={save.isPending}>Save</button>}
        </div>
      </div>
    </div>
  );
}

/** The block drawn to scale: one stripe per phase, so a 25/5 rhythm is visible
 *  before you read a word of it. */
function BlockBar({ shape }: { shape: BlockShape }) {
  const total = shape.segments.reduce((a, s) => a + s.seconds, 0) || 1;
  return (
    <div className="flex h-2.5 gap-px overflow-hidden rounded-full bg-ink-700">
      {shape.segments.map((s, i) => (
        <div
          key={i}
          className="h-full first:rounded-l-full last:rounded-r-full"
          style={{ width: `${(s.seconds / total) * 100}%`, backgroundColor: s.color }}
        />
      ))}
    </div>
  );
}

function TimerCard({
  preset,
  canStart,
  onStart,
  onDuplicate,
  onDelete,
}: {
  preset: TimerPreset;
  canStart: boolean;
  onStart: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const shape = describeBlock(preset);
  return (
    <div
      onClick={canStart ? onStart : undefined}
      className={`card flex flex-col gap-4 p-5${canStart ? ' cursor-pointer transition hover:border-accent/50' : ''}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <div className="truncate font-semibold">{preset.name}</div>
        <span className="shrink-0 text-xs text-slate-500">{timerTypeLabel(preset.type)}</span>
      </div>

      {/* How many goes, and how long one go is — what you actually decide by.
          The total is arithmetic on those two, so it sits underneath. */}
      <div>
        <div className="flex items-baseline gap-2">
          {shape.sets > 1 && <span className="text-2xl font-semibold tabular-nums text-slate-400">{shape.sets} ×</span>}
          <span className="text-4xl font-bold tabular-nums tracking-tight">{shape.setLabel}</span>
        </div>
        {/* Only worth a line when the sets add up to something other than
            themselves — a single-set timer already shows its whole length. */}
        {shape.sets > 1 && (
          <div className="mt-1 text-sm text-slate-400">{humanDuration(shape.totalSeconds)} in all</div>
        )}
      </div>

      <BlockBar shape={shape} />

      <div className="flex-1 space-y-0.5 text-sm text-slate-500">
        {shape.detail.map((line) => <div key={line}>{line}</div>)}
      </div>

      <button type="button" className="btn-accent w-full py-3 text-base" aria-label={`Start ${preset.name}`}
        disabled={!canStart} onClick={(event) => { event.stopPropagation(); onStart(); }}>
        <Play size={18} fill="currentColor" /> Start
      </button>

      <div className="flex gap-3 text-xs text-slate-500" onClick={(event) => event.stopPropagation()}>
        <Link to={`/timers/${preset.id}`} className="hover:text-slate-300">Edit</Link>
        <button className="hover:text-slate-300" onClick={onDuplicate}>Duplicate</button>
        <button className="hover:text-rose-400" onClick={onDelete}>Delete</button>
      </div>
    </div>
  );
}
