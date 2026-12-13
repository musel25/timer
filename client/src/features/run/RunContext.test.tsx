import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { RunProvider, useRun } from './RunContext';
import { initOfflineQueue } from '../../lib/offlineQueue';
import { loadRun, saveRun } from './activeRunStore';
import { mockNativeDialog } from './dialog.testSupport';
vi.mock('../../engine/audio');
mockNativeDialog();
afterEach(() => { localStorage.clear(); vi.unstubAllGlobals(); });
const spec = { type: 'simple' as const, label: 'Private A timer', plannedSeconds: 3600, config: { totalSeconds: 3600, prepSeconds: 0 } };
function Start() { const { startRun } = useRun(); return <button onClick={() => startRun(spec)}>Start</button>; }

it('credits elapsed focus when stopping a quick timer early', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['me'], { user: { id: 'A' } });
  client.setQueryData(['settings'], {});
  initOfflineQueue(client, 'A');
  saveRun('foreground', { ownerId: 'A', spec, startedAtEpoch: Date.now() - 180000, status: 'paused', elapsedMs: 180000, snapshotEpoch: Date.now() });
  const view = render(<QueryClientProvider client={client}><RunProvider><Start /></RunProvider></QueryClientProvider>);
  fireEvent.click(screen.getByTitle('Stop'));
  const key = Object.keys(localStorage).find(k => k.startsWith('timer_pending_sessions:owned:A:'))!;
  expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ completed: false, actualSeconds: 180, focusSeconds: 180 });
  view.unmount(); client.clear();
});

it('shows the same focus time it logs when skipping to the end of a countdown', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['me'], { user: { id: 'A' } });
  client.setQueryData(['settings'], {});
  initOfflineQueue(client, 'A');
  saveRun('foreground', { ownerId: 'A', spec, startedAtEpoch: Date.now() - 180000, status: 'paused', elapsedMs: 180000, snapshotEpoch: Date.now() });
  const view = render(<QueryClientProvider client={client}><RunProvider><Start /></RunProvider></QueryClientProvider>);
  fireEvent.click(screen.getByTitle('Expand'));
  fireEvent.click(screen.getByRole('button', { name: 'Next phase' }));
  const key = Object.keys(localStorage).find(k => k.startsWith('timer_pending_sessions:owned:A:'))!;
  expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ focusSeconds: 180 });
  expect(screen.getByRole('dialog').textContent).toContain('3:00 of focus time logged');
  view.unmount(); client.clear();
});

it('cannot replace the current run even when two starts arrive in the same event', () => {
  function StartTwice() {
    const { startRun } = useRun();
    return <button onClick={() => { startRun(spec); startRun({ ...spec, label: 'Replacement' }); }}>Start twice</button>;
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['me'], { user: { id: 'A' } });
  client.setQueryData(['settings'], {});
  initOfflineQueue(client, 'A');
  const view = render(<QueryClientProvider client={client}><RunProvider><StartTwice /></RunProvider></QueryClientProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Start twice' }));
  expect(loadRun('foreground')?.spec.label).toBe(spec.label);
  view.unmount(); client.clear();
});
it('hides the first account run when another account signs in and retains its owner', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['me'], { user: { id: 'A', email: 'A@example.com' } });
  client.setQueryData(['settings'], {});
  initOfflineQueue(client, 'A');
  const view = render(<QueryClientProvider client={client}><RunProvider><Start /></RunProvider></QueryClientProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Start' }));
  expect(screen.getByRole('button', { name: /Private A timer/ })).toBeDefined();
  act(() => { client.setQueryData(['me'], { user: { id: 'B', email: 'B@example.com' } }); initOfflineQueue(client, 'B'); });
  // Explicit rerender delivers the external query update synchronously here.
  view.rerender(<QueryClientProvider client={client}><RunProvider><Start /></RunProvider></QueryClientProvider>);
  expect(screen.queryByRole('button', { name: /Private A timer/ })).toBeNull();
  fireEvent.click(screen.getByTitle('Stop'));
  expect(JSON.parse(localStorage.getItem(Object.keys(localStorage).find((key) => key.startsWith('timer_pending_sessions:owned:A:'))!)!).label).toBe('Private A timer');
  expect(Object.keys(localStorage).find((key) => key.startsWith('timer_pending_sessions:owned:B:')) ?? null).toBeNull();
  view.unmount(); client.clear();
});
it('does not assign a resumed legacy run to the current account', () => {
  saveRun('foreground', { spec, startedAtEpoch: Date.now(), status: 'paused', elapsedMs: 0, snapshotEpoch: Date.now() });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['me'], { user: { id: 'B', email: 'B@example.com' } });
  client.setQueryData(['settings'], {});
  initOfflineQueue(client, 'B');
  const view = render(<QueryClientProvider client={client}><RunProvider><Start /></RunProvider></QueryClientProvider>);
  expect(screen.queryByRole('button', { name: /Private A timer/ })).toBeNull();
  fireEvent.click(screen.getByTitle('Stop'));
  expect(JSON.parse(localStorage.getItem(Object.keys(localStorage).find((key) => key.startsWith('timer_pending_sessions:unowned:'))!)!).label).toBe('Private A timer');
  view.unmount(); client.clear();
});

it('leaves background shortcuts untouched while minimized and handles Space on the expanded timer', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['me'], { user: { id: 'A', email: 'A@example.com' } });
  client.setQueryData(['settings'], {});
  initOfflineQueue(client, 'A');
  const view = render(
    <QueryClientProvider client={client}>
      <RunProvider>
        <Start />
        <form><button type="button">Background control</button></form>
      </RunProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Start' }));
  const background = screen.getByRole('button', { name: 'Background control' });
  expect(fireEvent.keyDown(background, { key: ' ' })).toBe(true);
  fireEvent.keyDown(background, { key: 'ArrowRight' });
  expect(screen.queryByText('Done')).toBeNull();
  expect(screen.getByTitle('Pause')).toBeDefined();

  const opener = screen.getByTitle('Expand');
  fireEvent.click(opener);
  const expanded = screen.getByRole('dialog', { name: 'Timer run' });
  expect(expanded.hasAttribute('open')).toBe(true);
  const controls = within(expanded);
  const title = controls.getByRole('heading', { name: spec.label });
  expect(document.activeElement).toBe(title);
  const minimize = controls.getByRole('button', { name: 'Minimize timer' });
  const mute = controls.getByRole('button', { name: 'Mute timer' });
  expect(controls.getByRole('button', { name: 'Previous phase' })).toBeDefined();
  expect(controls.getByRole('button', { name: 'Next phase' })).toBeDefined();
  expect(controls.getByRole('button', { name: 'Add 15 seconds' })).toBeDefined();
  expect(fireEvent.keyDown(minimize, { key: ' ' })).toBe(true);
  expect(fireEvent.keyDown(title, { key: ' ' })).toBe(false);
  expect(controls.getByRole('button', { name: 'Resume timer' })).toBeDefined();
  minimize.focus();
  fireEvent.keyDown(minimize, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(mute);
  fireEvent.keyDown(mute, { key: 'Tab' });
  expect(document.activeElement).toBe(minimize);
  fireEvent.keyDown(minimize, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(opener);
  expect(screen.getByTitle('Play')).toBeDefined();
  view.unmount(); client.clear();
});

it('returns focus to navigation when closing a finished timer whose opener disappears', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['me'], { user: { id: 'A' } });
  client.setQueryData(['settings'], {});
  initOfflineQueue(client, 'A');
  const view = render(<QueryClientProvider client={client}>
    <RunProvider>
      <nav><a href="/timer">Timer page</a></nav>
      <Start />
    </RunProvider>
  </QueryClientProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Start' }));
  fireEvent.click(screen.getByTitle('Expand'));
  const controls = within(screen.getByRole('dialog', { name: 'Timer run' }));
  fireEvent.click(controls.getByRole('button', { name: 'Next phase' }));
  const summary = controls.getByRole('heading', { name: 'Done' });
  expect(document.activeElement).toBe(summary);
  fireEvent.keyDown(summary, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Timer page' }));
  view.unmount(); client.clear();
});

it('makes only the miniplayer card pointer-interactive, not its full-width dock', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['me'], { user: { id: 'A', email: 'A@example.com' } });
  client.setQueryData(['settings'], {});
  initOfflineQueue(client, 'A');
  const view = render(<QueryClientProvider client={client}><RunProvider><Start /></RunProvider></QueryClientProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Start' }));
  const card = screen.getByTitle('Expand').parentElement!;
  expect(card.classList.contains('pointer-events-auto')).toBe(true);
  expect(card.parentElement?.classList.contains('pointer-events-none')).toBe(true);
  view.unmount(); client.clear();
});
