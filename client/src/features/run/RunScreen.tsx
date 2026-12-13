import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { ChevronDown, X, Check, RotateCcw, SkipBack, SkipForward, Play, Pause, Volume2, VolumeX } from 'lucide-react';
import type { RunSpec } from '../../lib/types';
import type { EngineState } from '../../engine/useTimerEngine';
import { clock } from '../../lib/time';

const RING = 130;
const C = 2 * Math.PI * RING;

interface RunScreenProps {
  spec: RunSpec;
  engine: EngineState;
  muted: boolean;
  onToggleMute: () => void;
  workDone: number;
  onMinimize: () => void;
  onStop: () => void;
  onAgain: () => void;
  onClose: () => void;
}

export function RunScreen({ spec, engine, muted, onToggleMute, workDone, onMinimize, onStop, onAgain, onClose }: RunScreenProps) {
  const phase = engine.phase;
  const done = engine.status === 'done';
  const bg = done ? '#14b8a6' : phase.color;
  const screenRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const summaryRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const dialog = screenRef.current!;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener?.isConnected && !opener.closest('[hidden]')) opener.focus({ preventScroll: true });
      if (document.activeElement === document.body) {
        const navigationLink = document.querySelector<HTMLElement>('nav a[aria-current="page"]')
          ?? document.querySelector<HTMLElement>('nav a[href]');
        navigationLink?.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    (done ? summaryRef : titleRef).current?.focus();
  }, [done]);

  function dismiss() {
    if (done) onClose();
    else onMinimize();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      dismiss();
      return;
    }
    if (event.key === 'Tab') {
      const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && (event.target === first || event.target === titleRef.current)) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && event.target === last) {
        event.preventDefault();
        first?.focus();
      }
      return;
    }
    if (done || event.target !== titleRef.current) return;
    if (event.key === ' ') { event.preventDefault(); engine.toggle(); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); engine.skipNext(); }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); engine.skipPrev(); }
  }

  return (
    <dialog
      data-modal
      aria-label="Timer run"
      aria-modal="true"
      ref={screenRef}
      onCancel={(event) => { event.preventDefault(); dismiss(); }}
      onKeyDown={onKeyDown}
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none flex-col text-white open:flex"
      style={{ backgroundColor: '#0b0f14', backgroundImage: `radial-gradient(120% 90% at 50% 25%, ${bg}33, transparent 72%)` }}
    >
      <div className="flex items-center justify-between gap-2 px-5 pt-[max(1rem,env(safe-area-inset-top))]">
        <h2 ref={titleRef} tabIndex={-1} className="truncate text-lg font-semibold">{spec.label}</h2>
        <div className="flex shrink-0 items-center gap-2">
          {!done && (
            <button type="button" onClick={onMinimize} aria-label="Minimize timer" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20" title="Minimize (Esc)"><ChevronDown size={18} /></button>
          )}
          <button type="button" onClick={onStop} aria-label={done ? 'Close timer' : 'Stop timer'} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"><X size={18} /></button>
        </div>
      </div>

      {done ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
          <div className="flex h-24 w-24 items-center justify-center rounded-full bg-white/15"><Check size={56} strokeWidth={2.5} /></div>
          <div>
            <h2 ref={summaryRef} tabIndex={-1} className="text-2xl font-bold">Done</h2>
            <div className="mt-1 text-white/70">{clock(workDone)} of focus time logged</div>
          </div>
          <div className="flex gap-3">
            {spec.habitId ? (
              <>
                <button className="btn-accent" onClick={onAgain}><RotateCcw size={16} /> +10 more</button>
                <button className="btn border border-white/30 bg-white/10 text-white hover:bg-white/20" onClick={onClose}>Done</button>
              </>
            ) : (
              <>
                <button className="btn border border-white/30 bg-white/10 text-white hover:bg-white/20" onClick={onAgain}><RotateCcw size={16} /> Again</button>
                <button className="btn-accent" onClick={onClose}>Done</button>
              </>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-1 flex-col items-center justify-center gap-4">
            <div className="relative" style={{ width: 2 * (RING + 16), height: 2 * (RING + 16) }}>
              <svg width="100%" height="100%" viewBox={`0 0 ${2 * (RING + 16)} ${2 * (RING + 16)}`} className="-rotate-90">
                <circle cx={RING + 16} cy={RING + 16} r={RING} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="10" />
                <circle
                  cx={RING + 16} cy={RING + 16} r={RING} fill="none" stroke={phase.color} strokeWidth="10"
                  strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * engine.fraction}
                  style={{ transition: engine.status === 'running' ? 'stroke-dashoffset 0.95s linear' : 'none' }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <div className="font-mono text-6xl font-bold tabular-nums sm:text-7xl">{clock(engine.remaining)}</div>
                <div className="mt-1 max-w-[72%] truncate text-sm font-semibold uppercase tracking-widest text-white/80">{spec.type === 'simple' && phase.kind === 'work' ? 'Focus' : phase.label}</div>
                {phase.setCount && phase.setCount > 1 && (
                  <div className="mt-1 text-white/60">Set {phase.setIndex} / {phase.setCount}</div>
                )}
              </div>
            </div>

            <div className="max-w-[90%] truncate text-sm text-white/60">
              {clock(engine.totalRemaining)} left
              {engine.nextPhase && <span> · next: {engine.nextPhase.label}</span>}
            </div>
          </div>

          <div className="flex items-center justify-center gap-3 px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            <CtrlButton label="Previous phase" onClick={engine.skipPrev}><SkipBack size={20} /></CtrlButton>
            <CtrlButton label="Add 15 seconds" onClick={() => engine.addTime(15)} small>+15s</CtrlButton>
            <button
              type="button"
              onClick={engine.toggle}
              aria-label={engine.status === 'running' ? 'Pause timer' : 'Resume timer'}
              className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-[#0b0f14] shadow-lg active:scale-95"
            >
              {engine.status === 'running' ? <Pause size={26} fill="currentColor" /> : <Play size={26} fill="currentColor" />}
            </button>
            <CtrlButton label="Next phase" onClick={() => engine.skipNext()}><SkipForward size={20} /></CtrlButton>
            <CtrlButton label={muted ? 'Unmute timer' : 'Mute timer'} onClick={onToggleMute} small>{muted ? <VolumeX size={18} /> : <Volume2 size={18} />}</CtrlButton>
          </div>
        </>
      )}
    </dialog>
  );
}

function CtrlButton({ label, onClick, children, small }: { label: string; onClick: () => void; children: ReactNode; small?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 active:scale-95 ${
        small ? 'h-12 px-3 text-sm' : 'h-12 w-12'
      }`}
    >
      {children}
    </button>
  );
}
