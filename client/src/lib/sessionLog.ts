import type { EntryData, Session } from './types';

/** Payload for POST /api/sessions (server fills id/userId/createdAt). */
export type ManualSessionInput = Pick<
  Session,
  'habitId' | 'timerId' | 'label' | 'type' | 'plannedSeconds' | 'actualSeconds' | 'completed' | 'startedAt' | 'endedAt' | 'note'
> & { periodKey?: string | null; entry?: EntryData | null };

/**
 * Build a completed session logged by hand for a habit — no timer involved.
 * The window ends at `endedAt` and runs back `minutes`, bounded at local
 * midnight. Stats bucket by start day; the declared duration is independent
 * of the time the user happened to enter it. Timed runs never use this builder.
 * Pass an `endedAt` inside an earlier day to back-date the log (e.g. yesterday);
 * `note` records what was done. `opts.periodKey` marks which day/week/month the
 * completion counts toward (computed by the caller, which knows the timezone),
 * and `opts.entry` carries the habit template's answers.
 */
export function buildManualSession(
  habitId: string,
  minutes: number,
  endedAt: number,
  note: string | null = null,
  opts: { periodKey?: string | null; entry?: EntryData | null } = {},
): ManualSessionInput {
  const seconds = Math.round(minutes * 60);
  const midnight = new Date(endedAt).setHours(0, 0, 0, 0);
  return {
    habitId,
    timerId: null,
    label: null,
    type: 'simple',
    plannedSeconds: seconds,
    actualSeconds: seconds,
    completed: true,
    startedAt: Math.max(midnight, endedAt - seconds * 1000),
    endedAt,
    note: note?.trim() ? note.trim() : null,
    periodKey: opts.periodKey ?? null,
    entry: opts.entry ?? null,
  };
}
