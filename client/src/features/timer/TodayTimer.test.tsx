import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { initOfflineQueue } from '../../lib/offlineQueue';
import type { TimerPreset } from '../../lib/types';
import { RunProvider } from '../run/RunContext';
import { loadRun, saveRun } from '../run/activeRunStore';
import { TodayTimer } from './TodayTimer';
import { mockNativeDialog } from '../run/dialog.testSupport';

vi.mock('../../engine/audio');
mockNativeDialog();

const privateSpec = { type: 'simple' as const, label: 'Private timer', plannedSeconds: 3600, config: { totalSeconds: 3600, prepSeconds: 0 } };

function renderTimer(ownerId = 'A', tasks: { id: string; title: string }[] = [], presets: TimerPreset[] = []) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['me'], { user: { id: ownerId } });
  client.setQueryData(['settings'], {});
  client.setQueryData(['timers'], presets);
  initOfflineQueue(client, ownerId);
  const app = () => (
    <QueryClientProvider client={client}>
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <RunProvider><TodayTimer tasks={tasks} /></RunProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(app());
  return {
    switchAccount: (id: string, queueOwner = id) => {
      act(() => { client.setQueryData(['me'], { user: { id } }); initOfflineQueue(client, queueOwner); });
      view.rerender(app());
    },
    clear: () => { view.unmount(); client.clear(); },
  };
}

afterEach(() => localStorage.clear());

it('can label a timed session with a task without changing its duration', () => {
  const timer = renderTimer('A', [{ id: 'one', title: 'Review designs' }]);
  fireEvent.change(screen.getByRole('combobox', { name: 'Focus on task' }), { target: { value: 'one' } });
  fireEvent.click(screen.getByRole('button', { name: 'Start 10 min' }));
  expect(loadRun('foreground')?.spec).toMatchObject({ label: 'Review designs', plannedSeconds: 600 });
  timer.clear();
});

it('starts the default 10-minute run in one click and links to presets', () => {
  const timer = renderTimer();
  expect(screen.getByRole('link', { name: 'Saved timers' }).getAttribute('href')).toBe('/timer');
  fireEvent.click(screen.getByRole('button', { name: 'Start 10 min' }));
  expect(loadRun('foreground')).toMatchObject({
    ownerId: 'A',
    spec: { type: 'simple', label: 'Timer', plannedSeconds: 600, config: { totalSeconds: 600, prepSeconds: 0 } },
  });
  expect(screen.getByRole('button', { name: 'Open timer' })).toBeDefined();
  timer.clear();
});

it('selects a duration without starting, then starts the chosen duration', () => {
  const timer = renderTimer();
  fireEvent.click(screen.getByRole('radio', { name: '25 min' }));
  expect(loadRun('foreground')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Start 25 min' }));
  expect(loadRun('foreground')?.spec.plannedSeconds).toBe(1500);
  timer.clear();
});

it('starts a one-off custom countdown without saving a preset', () => {
  const timer = renderTimer();
  fireEvent.click(screen.getByRole('radio', { name: 'Custom' }));
  const duration = screen.getByRole('spinbutton', { name: 'Minutes' });
  fireEvent.change(duration, { target: { value: '37' } });
  fireEvent.blur(duration);
  expect(loadRun('foreground')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Start 37 min' }));
  expect(loadRun('foreground')?.spec.plannedSeconds).toBe(37 * 60);
  timer.clear();
});

it('runs four 25-minute focus blocks with breaks using the built-in Pomodoro', () => {
  const timer = renderTimer();
  fireEvent.click(screen.getByRole('radio', { name: 'Pomodoro' }));
  expect(loadRun('foreground')).toBeNull();
  expect(screen.queryByRole('radio', { name: '10 min' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Start Pomodoro' }));
  const spec = loadRun('foreground')?.spec;
  expect(spec).toMatchObject({ label: 'Classic Pomodoro', plannedSeconds: 6000, trackMode: 'focus' });
  expect(spec?.phases?.map(phase => [phase.kind, phase.seconds])).toEqual([
    ['work', 1500], ['rest', 300], ['work', 1500], ['rest', 300], ['work', 1500], ['rest', 300], ['work', 1500], ['finish', 0],
  ]);
  timer.clear();
});

it('launches a saved Pomodoro program with its original phases and optional task label', () => {
  const preset: TimerPreset = {
    id: 'study', name: 'Deep study', type: 'pomodoro', archived: false, sortOrder: 0, createdAt: 0, updatedAt: 0,
    config: { work: 40, short: 8, long: 15, longEvery: 1, rounds: 2, prepSeconds: 3 },
  };
  const timer = renderTimer('A', [{ id: 'one', title: 'Review designs' }], [preset, { ...preset, id: 'archived', name: 'Archived program', archived: true }]);
  fireEvent.change(screen.getByRole('combobox', { name: 'Focus on task' }), { target: { value: 'one' } });
  fireEvent.click(screen.getByRole('radio', { name: 'Pomodoro' }));
  expect(screen.queryByRole('option', { name: 'Archived program' })).toBeNull();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pomodoro program' }), { target: { value: 'study' } });
  fireEvent.click(screen.getByRole('button', { name: 'Start Pomodoro' }));
  const spec = loadRun('foreground')?.spec;
  expect(spec).toMatchObject({ timerId: 'study', label: 'Review designs', plannedSeconds: 4800, trackMode: 'focus' });
  expect(spec?.phases?.map(phase => [phase.kind, phase.seconds])).toEqual([
    ['prep', 3], ['work', 2400], ['cooldown', 900], ['work', 2400], ['finish', 0],
  ]);
  timer.clear();
});

it('offers to open an existing run, including a paused run restored from disk', () => {
  saveRun('foreground', { ownerId: 'A', spec: privateSpec, startedAtEpoch: Date.now(), status: 'paused', elapsedMs: 120_000, snapshotEpoch: Date.now() });
  const timer = renderTimer();
  expect(screen.queryByRole('button', { name: /Start \d+ min/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Open timer' }));
  expect(screen.getByRole('dialog', { name: 'Timer run' }).textContent).toContain(privateSpec.label);
  expect(loadRun('foreground')?.spec).toEqual(privateSpec);
  timer.clear();
});

it('keeps another account’s run private and does not start during an account mismatch', () => {
  const timer = renderTimer();
  fireEvent.click(screen.getByRole('button', { name: 'Start 10 min' }));
  timer.switchAccount('B', 'A');
  expect(screen.queryByRole('button', { name: 'Open timer' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Start 10 min' }));
  expect(loadRun('foreground')?.ownerId).toBe('A');
  timer.switchAccount('B');
  fireEvent.click(screen.getByRole('radio', { name: '25 min' }));
  fireEvent.click(screen.getByRole('button', { name: 'Start 25 min' }));
  expect(loadRun('foreground')).toMatchObject({ ownerId: 'B', spec: { plannedSeconds: 1500 } });
  timer.clear();
});
