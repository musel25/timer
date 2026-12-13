import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useMe } from '../../lib/hooks';
import { offlineAccountId } from '../../lib/offlineQueue';
import type { RunSpec } from '../../lib/types';
import { unlockAudio, requestNotificationPermission } from '../../engine/audio';
import { ActiveRun } from './ActiveRun';
import { loadRun, saveRun, liveElapsedMs, isStale } from './activeRunStore';

interface RunSlot { ownerId: string | null; spec: RunSpec; key: number; startedAtEpoch: number; resumeElapsed: number }

interface RunCtx {
  /** Start the single shared run only if the current account has none. */
  startRun: (spec: RunSpec) => void;
  activeRun: RunSpec | null;
  openRun: (trigger: HTMLElement) => void;
}

const Ctx = createContext<RunCtx>({ startRun: () => {}, activeRun: null, openRun: () => {} });
export const useRun = () => useContext(Ctx);

function restoreRun(): RunSlot | null {
  const now = Date.now();
  const snapshot = loadRun('foreground');
  if (!snapshot || snapshot.status === 'done' || isStale(snapshot, now)) return null;
  return {
    ownerId: snapshot.ownerId ?? null,
    spec: snapshot.spec,
    key: 0,
    startedAtEpoch: snapshot.startedAtEpoch,
    resumeElapsed: liveElapsedMs(snapshot, now) / 1000,
  };
}

/**
 * Holds the single run above the router so the engine keeps ticking while the
 * user navigates and survives reload (snapshot in activeRunStore, resumed live).
 * The run shows as a minimized mini-player by default, so the rest of the app
 * stays fully interactive while a timer is going; tap it to expand.
 */
export function RunProvider({ children }: { children: ReactNode }) {
  const { data: me } = useMe();
  const ownerId = me?.user?.id ?? null;
  const [run, setRun] = useState(restoreRun);
  const runRef = useRef(run);
  const keyRef = useRef(0);
  const [expanded, setExpanded] = useState(false);
  const visible = ownerId !== null && run?.ownerId === ownerId;

  useEffect(() => {
    if (!runRef.current && loadRun('foreground')) saveRun('foreground', null);
  }, []);

  const startRun = useCallback((spec: RunSpec) => {
    if (ownerId === null || ownerId !== offlineAccountId()) return;
    if (runRef.current?.ownerId === ownerId) return;
    unlockAudio(); // inside the click gesture — unlock audio for mobile
    requestNotificationPermission();
    const next = { ownerId, spec, key: ++keyRef.current, startedAtEpoch: Date.now(), resumeElapsed: 0 };
    runRef.current = next;
    setExpanded(false);
    setRun(next);
  }, [ownerId]);

  const openRun = (trigger: HTMLElement) => {
    if (ownerId !== null && ownerId === offlineAccountId() && runRef.current?.ownerId === ownerId) {
      trigger.focus({ preventScroll: true });
      setExpanded(true);
    }
  };
  const closeRun = useCallback(() => {
    runRef.current = null;
    saveRun('foreground', null);
    setExpanded(false);
    setRun(null);
  }, []);

  return (
    <Ctx.Provider value={{ startRun, activeRun: visible ? run.spec : null, openRun }}>
      {children}
      {run && (
        <div hidden={!visible}>
          <ActiveRun
            key={run.key}
            spec={run.spec}
            ownerId={run.ownerId}
            visible={visible}
            expanded={expanded}
            startedAtEpoch={run.startedAtEpoch}
            resumeElapsed={run.resumeElapsed}
            onClose={closeRun}
            onAgain={startRun}
            onExpand={openRun}
            onMinimize={() => setExpanded(false)}
          />
        </div>
      )}
    </Ctx.Provider>
  );
}
