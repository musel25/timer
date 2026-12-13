import { Play, Pause } from 'lucide-react';
import type { RunSpec } from '../../lib/types';
import type { EngineState } from '../../engine/useTimerEngine';
import { clock } from '../../lib/time';

interface MiniPlayerProps {
  spec: RunSpec;
  engine: EngineState;
  onExpand: (trigger: HTMLElement) => void;
  onStop: () => void;
}

/**
 * Persistent, Spotify-style bar shown while a run is minimized (the default
 * surface for a running timer). The engine keeps running in ActiveRun; this is
 * just a compact view + controls. Clicking the body re-expands to the full
 * RunScreen. On mobile it floats above the bottom safe area.
 */
export function MiniPlayer({ spec, engine, onExpand, onStop }: MiniPlayerProps) {
  const phase = engine.phase;
  const running = engine.status === 'running';
  const pct = Math.round((engine.fraction || 0) * 100);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-3 md:bottom-4 md:justify-end md:px-4">
      <div className="card pointer-events-auto relative flex w-full max-w-sm items-center gap-3 overflow-hidden p-2 pr-3 shadow-lg">
        {/* progress sliver along the top */}
        <div className="absolute inset-x-0 top-0 h-0.5 bg-ink-600">
          <div className="h-full transition-all" style={{ width: `${pct}%`, background: phase.color }} />
        </div>

        <button
          type="button"
          onClick={engine.toggle}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-white"
          title={running ? 'Pause' : 'Play'}
        >
          {running ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
        </button>

        <button type="button" aria-haspopup="dialog" onClick={(event) => onExpand(event.currentTarget)} className="min-h-11 min-w-0 flex-1 text-left" title="Expand">
          <div className="truncate text-sm font-semibold text-slate-100"><span className="sr-only">Open timer: </span>{spec.label}</div>
          <div className="truncate text-xs text-slate-400">
            <span className="font-mono tabular-nums">{clock(engine.remaining)}</span>
            <span> · {!running ? 'Paused' : phase.label === spec.label ? 'Focus' : phase.label}</span>
          </div>
        </button>

        <button
          type="button"
          onClick={onStop}
          className="min-h-11 min-w-11 shrink-0 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-400 hover:bg-ink-700 hover:text-slate-100"
          title="Stop"
        >
          Stop
        </button>
      </div>
    </div>
  );
}
