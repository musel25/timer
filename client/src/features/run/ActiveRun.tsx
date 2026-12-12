import { useEffect, useMemo, useRef, useState } from 'react';
import type { RunSpec } from '../../lib/types';
import { useSettings } from '../../lib/hooks';
import { logSession } from '../../lib/offlineQueue';
import { buildPhases, totalSeconds, workSeconds } from '../../engine/buildPhases';
import { seekToElapsed, completedWorkSeconds } from '../../engine/seek';
import { useTimerEngine } from '../../engine/useTimerEngine';
import { unlockAudio } from '../../engine/audio';
import { releaseWakeLock, reacquireWakeLock, requestWakeLock } from '../../engine/wakeLock';
import { saveRun } from './activeRunStore';
import { completedSetCount } from '../../lib/studyTracking';
import { RunScreen } from './RunScreen';
import { MiniPlayer } from './MiniPlayer';

/**
 * Owns the timer engine and session logging for a single run. Mounted by
 * RunProvider *above* the router, so the engine keeps ticking while the user
 * navigates. Starts minimized as the persistent MiniPlayer — so the rest of the
 * app stays interactive while a timer runs — and expands to the full-screen
 * RunScreen on demand; both are presentational views of this one engine.
 */
export function ActiveRun({
  spec,
  ownerId,
  visible,
  expanded,
  onExpand,
  onMinimize,
  onClose,
  onAgain,
  startedAtEpoch,
  resumeElapsed = 0,
}: {
  spec: RunSpec;
  ownerId: string | null;
  visible: boolean;
  expanded: boolean;
  onExpand: (trigger: HTMLElement) => void;
  onMinimize: () => void;
  onClose: () => void;
  onAgain: (s: RunSpec) => void;
  /** Original wall-clock start (for a resumed run); defaults to now. */
  startedAtEpoch?: number;
  /** Seconds already elapsed when resuming a persisted run. */
  resumeElapsed?: number;
}) {
  const { data: settings } = useSettings();
  const phases = useMemo(() => spec.phases ?? buildPhases(spec), [spec]);
  const focusMode = spec.trackMode === 'focus';
  const planned = useMemo(() => spec.plannedSeconds || totalSeconds(phases), [phases, spec]);
  const plannedWork = useMemo(() => workSeconds(phases), [phases]);
  const startedAt = useRef(startedAtEpoch ?? Date.now());
  // On resume, seed work-done with the work phases already completed (the engine
  // re-adds the current partial work phase in full when it finishes).
  const resumeIndex = resumeElapsed > 0 ? seekToElapsed(phases, resumeElapsed).index : 0;
  const workDoneRef = useRef(completedWorkSeconds(phases, resumeIndex));
  const completedSetIndexesRef = useRef(new Set(phases
    .map((phase, index) => phase.kind === 'work' && index < resumeIndex ? index : -1)
    .filter((index) => index >= 0)));
  const loggedFocus = useRef<number | null>(null);
  const [muted, setMuted] = useState(false);

  // In focus (Pomodoro) mode we log only completed work time, not breaks.
  function logRun(completed: boolean, totalElapsed: number) {
    if (loggedFocus.current !== null) return;
    // A one-phase countdown is all work. Stopping before the final tick
    // still earns elapsed focus, without counting prep or interval breaks.
    const simpleWork = spec.type === 'simple' && phases.every(p => p.kind === 'work' || p.kind === 'finish');
    const focusSeconds = simpleWork ? totalElapsed : workDoneRef.current;
    loggedFocus.current = focusSeconds;
    void logSession({
      id: crypto.randomUUID(),
      habitId: spec.habitId ?? null,
      timerId: spec.timerId ?? null,
      label: spec.label,
      type: spec.type,
      plannedSeconds: focusMode ? plannedWork : planned,
      actualSeconds: focusMode ? workDoneRef.current : totalElapsed,
      focusSeconds,
      completedSets: completedSetCount(phases, completedSetIndexesRef.current),
      completed,
      startedAt: startedAt.current,
      endedAt: Date.now(),
      note: null,
      category: 'habit',
      createdAt: Date.now(),
    }, ownerId);
    saveRun('foreground', null);
  }

  const engine = useTimerEngine(phases, {
    beeps: visible && !muted && (settings?.beeps ?? true),
    voice: visible && !muted && (settings?.voice ?? false),
    resumeElapsedSeconds: resumeElapsed,
    onPhaseComplete: (p, index) => {
      if (p.kind === 'work' && !completedSetIndexesRef.current.has(index)) {
        completedSetIndexesRef.current.add(index);
        workDoneRef.current += p.seconds;
      }
    },
    onFinish: (elapsed, completed) => logRun(completed, elapsed),
  });

  // The worker-driven engine also changes phases while another browser tab is open.
  // Keep the phase color while paused; long breaks count as rest too.
  useEffect(() => {
    if (!visible) return;
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!icon) return;
    const original = icon.getAttribute('href') ?? '/icon.svg';
    const active = engine.status === 'running' || engine.status === 'paused';
    const kind = engine.phase.kind;
    icon.setAttribute('href', active && kind === 'work'
      ? '/icon-work.svg'
      : active && (kind === 'rest' || kind === 'cooldown')
        ? '/icon-rest.svg'
        : original);
    return () => { icon.setAttribute('href', original); };
  }, [visible, engine.status, engine.phase.kind]);

  // Persist a snapshot each displayed second so a foreground run resumes after reload.
  useEffect(() => {
    if (engine.status === 'running' || engine.status === 'paused') {
      saveRun('foreground', {
        ownerId,
        spec,
        startedAtEpoch: startedAt.current,
        status: engine.status,
        elapsedMs: engine.elapsed * 1000,
        snapshotEpoch: Date.now(),
      });
    }
  }, [engine.status, engine.elapsed, spec, ownerId]);

  // Auto-start + keep the screen awake for the life of the run.
  useEffect(() => {
    unlockAudio();
    engine.start();
    if (settings?.keepAwake ?? true) void requestWakeLock();
    const onVis = () => void reacquireWakeLock();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      void releaseWakeLock();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const done = engine.status === 'done';

  // End + log the run. The only path that actually stops a timer.
  function stop() {
    if (engine.status !== 'done') logRun(false, engine.elapsed);
    onClose();
  }

  return (
    <>
      <MiniPlayer
        spec={spec}
        engine={engine}
        onExpand={onExpand}
        onStop={stop}
      />
      {visible && (expanded || done) && (
        <RunScreen
          spec={spec}
          engine={engine}
          muted={muted}
          onToggleMute={() => setMuted((m) => !m)}
          workDone={loggedFocus.current ?? workDoneRef.current}
          onMinimize={onMinimize}
          onStop={stop}
          onAgain={() => { onClose(); onAgain(spec); }}
          onClose={onClose}
        />
      )}
    </>
  );
}
