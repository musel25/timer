import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { App } from './App';

vi.mock('./lib/hooks', () => ({
  useMe: () => ({ data: { user: { id: 'student', email: 'student@test.dev' } }, isLoading: false }),
  useSettings: () => ({ data: undefined }),
  useSaveSettings: () => ({}),
  useGroups: () => ({ data: [] }),
  useSaveGroup: () => ({}),
  useDeleteGroup: () => ({}),
}));
vi.mock('./features/agents/enabled', () => ({ CC_DASH_ENABLED: false }));
vi.mock('./features/tasks/TodayInbox', () => ({ TodayInbox: () => <h1>Today inbox</h1> }));
vi.mock('./features/settings/CalendarIntegration', () => ({ CalendarIntegration: () => null }));
vi.mock('./features/habits/DayMarkerCalendar', () => ({ DayMarkerCalendar: () => null }));
vi.mock('./features/stats/Progress', () => ({ Progress: () => <h1>Progress</h1> }));

afterEach(() => { localStorage.clear(); });

function CurrentPath() {
  const { pathname, search } = useLocation();
  return <span data-testid="path">{pathname}{search}</span>;
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <CurrentPath />
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

it.each(['/desktops', '/now'])('opens Today for old %s links', async (path) => {
  const client = renderAt(path);
  expect(await screen.findByRole('heading', { name: 'Today inbox' })).toBeDefined();
  expect(screen.getByTestId('path').textContent).toBe('/today');
  client.clear();
});

it.each([['/quick', 'countdown'], ['/focus', 'pomodoro']])('opens the matching Today launcher for %s', async (path, mode) => {
  const client = renderAt(path);
  expect(await screen.findByRole('heading', { name: 'Today inbox' })).toBeDefined();
  expect(screen.getByTestId('path').textContent).toBe(`/today?focus=${mode}`);
  client.clear();
});

it('opens Progress and Grind Recall from Settings', async () => {
  const client = renderAt('/settings');
  expect((await screen.findByRole('link', { name: 'Grind Recall' })).getAttribute('href')).toBe('/grind/');
  fireEvent.click(screen.getByRole('link', { name: 'Progress' }));
  expect(await screen.findByRole('heading', { name: 'Progress' })).toBeDefined();
  expect(screen.getByRole('link', { name: 'Settings' }).getAttribute('aria-current')).toBe('page');
  expect(screen.getByTestId('path').textContent).toBe('/settings/progress');
  client.clear();
});

it('keeps old Progress links working under Settings', async () => {
  const client = renderAt('/stats');
  await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/settings/progress'));
  expect(await screen.findByRole('heading', { name: 'Progress' })).toBeDefined();
  client.clear();
});
