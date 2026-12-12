import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { Timer } from './Timer';
import { startOfToday } from '../../lib/time';
import { initOfflineQueue } from '../../lib/offlineQueue';
import { RunProvider } from '../run/RunContext';
import { loadRun, saveRun } from '../run/activeRunStore';
import { mockNativeDialog } from '../run/dialog.testSupport';

vi.mock('../../engine/audio');
mockNativeDialog();
afterEach(() => localStorage.clear());

const runningSpec = { type: 'simple' as const, label: 'Current timer', plannedSeconds: 3600, config: { totalSeconds: 3600, prepSeconds: 0 } };
const preset = { id: 'preset', type: 'simple', name: 'Saved focus', config: { totalSeconds: 1500, prepSeconds: 0 } };

function renderWithRun() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['me'], { user: { id: 'A' } });
  client.setQueryData(['settings'], {});
  client.setQueryData(['timers'], [preset]);
  client.setQueryData(['sessions'], []);
  initOfflineQueue(client, 'A');
  const view = render(<QueryClientProvider client={client}>
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <RunProvider><Timer /></RunProvider>
    </MemoryRouter>
  </QueryClientProvider>);
  return () => { view.unmount(); client.clear(); };
}

it('opens a current run instead of starting another and disables saved launches until it closes', () => {
  const startedAtEpoch = Date.now() - 120_000;
  saveRun('foreground', { ownerId: 'A', spec: runningSpec, startedAtEpoch, status: 'running', elapsedMs: 120_000, snapshotEpoch: Date.now() });
  const clear = renderWithRun();
  expect(screen.queryAllByRole('button', { name: 'Start' })).toHaveLength(0);
  const savedLaunch = screen.getByRole<HTMLButtonElement>('button', { name: 'Start Saved focus' });
  expect(savedLaunch.disabled).toBe(true);
  fireEvent.click(screen.getByText('Saved focus'));
  expect(loadRun('foreground')).toMatchObject({ spec: runningSpec, startedAtEpoch });
  const opener = screen.getByRole('button', { name: 'Open timer' });
  fireEvent.click(opener);
  expect(screen.getByRole('dialog', { name: 'Timer run' }).textContent).toContain(runningSpec.label);
  expect(loadRun('foreground')).toMatchObject({ spec: runningSpec, startedAtEpoch });
  fireEvent.click(screen.getByRole('button', { name: 'Stop timer' }));
  expect(document.activeElement).toBe(opener);
  expect(opener.textContent).toContain('Start');
  expect(savedLaunch.disabled).toBe(false);
  fireEvent.click(savedLaunch);
  expect(loadRun('foreground')?.spec.label).toBe(preset.name);
  clear();
});

describe('Timer quick start', () => {
  it('allows manual duration changes without minute preset buttons', () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(['timers'], []);
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Timer />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.queryAllByRole('button', { name: /^\d+m$/ })).toHaveLength(0);
    const input = screen.getByRole('spinbutton', { name: 'Quick start' }) as HTMLInputElement;
    expect(input.value).toBe('10');
    fireEvent.keyDown(screen.getByRole('button', { name: 'Increase Quick start' }), { key: 'Enter' });
    expect(input.value).toBe('11');
    fireEvent.keyDown(screen.getByRole('button', { name: 'Decrease Quick start' }), { key: 'Enter' });
    expect(input.value).toBe('10');
    fireEvent.change(input, { target: { value: '37' } });
    fireEvent.blur(input);
    expect(input.value).toBe('37');
  });
});

it('shows daily study time and sets from several timers, without breaks', () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(['timers'], []);
  client.setQueryData(['sessions'], [
    { id: 'a', habitId: null, startedAt: startOfToday() + 1000, actualSeconds: 1800, focusSeconds: 1500, completedSets: 1 },
    { id: 'b', habitId: null, startedAt: startOfToday() + 2000, actualSeconds: 3600, focusSeconds: 3000, completedSets: 2 },
  ]);
  render(<QueryClientProvider client={client}><MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Timer /></MemoryRouter></QueryClientProvider>);
  expect(screen.getByText('1h 15m')).toBeDefined();
  expect(screen.getByText('3 sets')).toBeDefined();
  expect(screen.getByText('Breaks do not count as study time.')).toBeDefined();
});
