import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router-dom';
import type { Habit, Session, Task } from '../../lib/types';
import { todayKey } from '../../lib/date';
import { TodayInbox } from './TodayInbox';

const { saveTask, settleTask, tasksQuery } = vi.hoisted(() => ({ saveTask: vi.fn(), settleTask: vi.fn(), tasksQuery: vi.fn() }));
const log = vi.fn();
const createProject = vi.fn();
const deleteProject = vi.fn();
const projects = [{ id: 'site', name: 'Website', sortOrder: 1 }];
const remove = vi.fn();
const routine: Habit = {
  id: 'lang', name: 'Languages', kind: 'time', durations: [5, 20], defaultDurationMin: 5,
  dailyGoalMin: 20, weekendGoalMin: null, vacationGoalMin: 10, hiddenOn: null, archived: false,
  emoji: 'languages', groupId: null, note: null, sortOrder: 1, createdAt: 0,
};
const session: Session = {
  id: 'recent', habitId: 'lang', type: 'simple', timerId: null, label: null,
  actualSeconds: 240, plannedSeconds: 240, completed: true, startedAt: Date.now(),
  endedAt: Date.now(), note: null, createdAt: Date.now(),
};
const data = { habits: [] as Habit[], sessions: [] as Session[], rest: false, saving: false, failed: false };
const task: Task = {
  id: 'one', title: 'Review homepage', notes: 'Check the first viewport',
  date: todayKey(), projectId: 'site', status: 'ready', snoozedUntil: null,
  done: false, completedAt: null, hiddenOn: null, archivedAt: null,
  sortOrder: 1, createdAt: 1,
};
vi.mock('../../lib/hooks', () => ({
  useTasks: tasksQuery,
  useProjects: () => ({ data: projects }),
  useHabits: () => ({ data: data.habits }),
  useSessions: () => ({ data: data.sessions, isError: data.failed }),
  useRestDays: () => ({ data: data.rest ? [{ date: todayKey() }] : [] }),
  useVacationDays: () => ({ data: [{ date: todayKey() }] }),
  useLogSession: () => ({ mutate: log, reset: vi.fn(), isPending: data.saving }),
  useDeleteSession: () => ({ mutate: remove, reset: vi.fn() }),
  useCalendarEvents: () => ({ data: [] }),
  useTimers: () => ({ data: [] }),
  useSaveTask: () => ({ mutate: saveTask, isPending: false, isError: false }),
  useToggleTask: () => ({ mutate: settleTask, isPending: false, isError: false }),
  useSaveProject: () => ({ mutate: createProject, isPending: false, isError: false }),
  useDeleteProject: () => ({ mutate: deleteProject, isPending: false, isError: false }),
}));

const routinesPanel = () => within(screen.getByRole('region', { name: 'Routines' }));

describe('Today inbox actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    task.status = 'ready';
    tasksQuery.mockReturnValue({ data: [task], isLoading: false, isError: false });
    projects.length = 1;
    Object.assign(data, { habits: [routine], sessions: [], rest: false, saving: false, failed: false });
  });

  it('opens the requested Focus mode on navigation and still lets the user switch panels', () => {
    render(<MemoryRouter initialEntries={['/today?focus=pomodoro']}>
      <Link to="/today?focus=countdown">Open countdown</Link>
      <TodayInbox />
    </MemoryRouter>);
    expect(screen.getByRole('button', { name: 'Focus' }).getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByRole('radio', { name: 'Pomodoro' }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Tasks' }));
    expect(screen.getByRole('button', { name: 'Tasks' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('link', { name: 'Open countdown' }));
    expect(screen.getByRole('button', { name: 'Focus' }).getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByRole('radio', { name: 'Countdown' }) as HTMLInputElement).checked).toBe(true);
  });

  it('finishes only the remaining vacation minutes in one click and can undo the latest log', () => {
    data.sessions = [session];
    const inbox = <MemoryRouter><TodayInbox /></MemoryRouter>;
    const { rerender } = render(inbox);
    const complete = screen.getByRole('button', { name: 'Complete Languages · 6 min' });
    complete.focus();
    fireEvent.click(complete);
    expect(log.mock.calls[0][0]).toMatchObject({ habitId: 'lang', minutes: 6, cadence: 'daily' });
    fireEvent.click(routinesPanel().getByText('Languages'));
    expect(log).toHaveBeenCalledTimes(1);
    act(() => log.mock.calls[0][1].onSettled());
    expect(screen.getByRole('heading', { name: 'Today' })).toBeDefined();
    data.sessions = [{ ...session, id: 'last', actualSeconds: 360, endedAt: session.endedAt + 1 }, session];
    rerender(<MemoryRouter><TodayInbox /></MemoryRouter>);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Undo Languages' }));
    fireEvent.click(routinesPanel().getByText('Languages'));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Undo Languages' }));
    expect(remove.mock.calls[0][0]).toBe('last');
  });

  it('checks a simple routine without minutes and keeps structured entries on Today', () => {
    data.habits = [{ ...routine, kind: 'check' }, { ...routine, name: 'Journal', id: 'j', template: 'journal' }];
    render(<MemoryRouter><TodayInbox /></MemoryRouter>);
    fireEvent.click(routinesPanel().getByText('Languages'));
    expect(log.mock.calls[0][0]).toMatchObject({ minutes: 0 });
    fireEvent.click(routinesPanel().getByText('Journal'));
    expect(screen.getByRole('dialog', { name: 'Log Journal' })).toBeDefined();
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('respects rest days, hidden routines and vacation days off', () => {
    data.habits = [routine, { ...routine, id: 'hide', name: 'Hide', hiddenOn: todayKey() },
      { ...routine, id: 'off', name: 'Off', vacationGoalMin: 0 }];
    const { rerender } = render(<MemoryRouter><TodayInbox /></MemoryRouter>);
    expect(routinesPanel().queryByText('Off')).toBeNull();
    expect(routinesPanel().queryByText('Hide')).toBeNull();
    data.rest = true;
    rerender(<MemoryRouter><TodayInbox /></MemoryRouter>);
    expect(routinesPanel().queryByText('Languages')).toBeNull();
  });

  it('prevents a second log during a write or when completions are unavailable', () => {
    data.saving = true;
    const { rerender } = render(<MemoryRouter><TodayInbox /></MemoryRouter>);
    fireEvent.click(routinesPanel().getByText('Languages'));
    expect(log).not.toHaveBeenCalled();
    data.failed = true;
    data.saving = false;
    rerender(<MemoryRouter><TodayInbox /></MemoryRouter>);
    expect(routinesPanel().queryByText('Languages')).toBeNull();
    expect(routinesPanel().getByRole('alert').textContent).toMatch(/routines/i);
  });
  it('groups a task by project and offers Start, Settle, and timed Snooze', () => {
    render(<MemoryRouter><TodayInbox /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Website' })).toBeDefined();
    expect(screen.getByRole('textbox', { name: 'Add task to Quick tasks' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Add task to Website' }));
    const capture = screen.getByRole('textbox', { name: 'Add task to Website' });
    fireEvent.change(capture, { target: { value: 'Ship' } });
    fireEvent.submit(capture.closest('form')!);
    expect(saveTask).toHaveBeenCalledWith({ title: 'Ship', projectId: 'site', date: todayKey() }, expect.any(Object));
    expect(screen.getByRole('button', { name: 'Review homepage Check the first viewport' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Mark Review homepage in progress' }));
    expect(saveTask).toHaveBeenCalledWith({ id: 'one', status: 'in_progress' });
    fireEvent.keyDown(screen.getByRole('button', { name: 'Snooze Review homepage' }), { key: 'ArrowDown' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'In 1 hour' }));
    expect(saveTask).toHaveBeenCalledWith(expect.objectContaining({ id: 'one', snoozedUntil: expect.any(Number) }), expect.any(Object));
    fireEvent.click(screen.getByRole('button', { name: 'Settle Review homepage' }));
    expect(settleTask).toHaveBeenCalledWith({ id: 'one', done: true }, expect.any(Object));
  });
  it('can undo a snooze and keeps the undo available until the write succeeds', () => {
    render(<MemoryRouter><TodayInbox /></MemoryRouter>);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Snooze Review homepage' }), { key: 'ArrowDown' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Tomorrow' }));
    act(() => saveTask.mock.calls[0][1].onSuccess());
    expect(screen.getByText(/Snoozed/)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(saveTask.mock.calls[1][0]).toEqual({ id: 'one', snoozedUntil: null });
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDefined();
    act(() => saveTask.mock.calls[1][1].onSuccess());
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });
  it('lets a started task return to its list without labeling the action Ready', () => {
    tasksQuery.mockReturnValue({ data: [
      { ...task, status: 'in_progress' },
      { ...task, id: 'quick', title: 'Call the dentist', notes: null, projectId: null, status: 'in_progress' },
    ] });
    render(<MemoryRouter><TodayInbox /></MemoryRouter>);
    const projectButton = screen.getByRole('button', { name: 'Move Review homepage back to Website' });
    expect(projectButton.textContent).toBe('Move back');
    expect(projectButton.getAttribute('title')).toBe('Move back to Website');
    fireEvent.click(projectButton);
    expect(saveTask).toHaveBeenCalledWith({ id: 'one', status: 'ready' });
    const quickButton = screen.getByRole('button', { name: 'Move Call the dentist back to Quick tasks' });
    expect(quickButton.textContent).toBe('Move back');
    expect(quickButton.getAttribute('title')).toBe('Move back to Quick tasks');
    fireEvent.click(quickButton);
    expect(saveTask).toHaveBeenCalledWith({ id: 'quick', status: 'ready' });
    expect(screen.queryByText(/^Ready$/)).toBeNull();
  });
  it('can bring a snoozed task back after reopening Today', () => {
    task.snoozedUntil = Date.now() + 3600000;
    try {
      render(<MemoryRouter><TodayInbox /></MemoryRouter>);
      expect(screen.queryByRole('button', { name: 'Settle Review homepage' })).toBeNull();
      fireEvent.click(screen.getByText('Snoozed (1)'));
      fireEvent.click(screen.getByRole('button', { name: 'Bring Review homepage back now' }));
      expect(saveTask.mock.calls[0][0]).toEqual({ id: 'one', snoozedUntil: null });
    } finally { task.snoozedUntil = null; }
  });
  it('exposes timer and routines without traversing the whole list on narrow screens', () => {
    render(<MemoryRouter><TodayInbox /></MemoryRouter>);
    const routines = screen.getByRole('button', { name: /^Routines/ });
    fireEvent.click(routines);
    expect(routines.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Focus' }));
    expect(routines.getAttribute('aria-pressed')).toBe('false');
  });
  it('keeps task and routine actions on Today without adding summary cards', () => {
    render(<MemoryRouter><TodayInbox /></MemoryRouter>);
    const work = screen.getByRole('region', { name: 'Tasks and routines' });
    const tools = screen.getByRole('complementary', { name: 'Focus and overview' });
    expect(work.contains(screen.getByRole('heading', { name: 'Routines' }))).toBe(true);
    expect(work.contains(screen.getByRole('heading', { name: 'Quick tasks' }))).toBe(true);
    expect(screen.queryByRole('heading', { name: 'Habits today' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Manage habits' }).getAttribute('href')).toBe('/habits');
    expect(tools.contains(screen.getByRole('heading', { name: 'Focus timer' }))).toBe(true);
  });
  it('offers one-tap fixed habits on the phone inbox and skips structured habits', () => {
    data.habits = [routine, { ...routine, id: 'notes', name: 'Journal', template: 'journal' }];
    render(<MemoryRouter><TodayInbox /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Quick log Languages · 10 min' }));
    expect(log.mock.calls[0][0]).toMatchObject({ habitId: 'lang', minutes: 10 });
    expect(screen.queryByRole('button', { name: /Quick log Journal/ })).toBeNull();
  });
  it('hides unscheduled tasks on Today and schedules new Quick tasks for today', () => {
    tasksQuery.mockReturnValue({ data: [
      { ...task, date: null },
      { ...task, id: 'dated-quick', title: 'Call the dentist', notes: null, projectId: null },
      { ...task, id: 'undated-quick', title: 'Pick up laundry', notes: null, projectId: null, date: null },
      { ...task, id: 'undated-snoozed', title: 'Sort receipts', notes: null, projectId: null, date: null, snoozedUntil: Date.now() + 3600000 },
    ] });
    render(<MemoryRouter><TodayInbox /></MemoryRouter>);
    const quick = within(screen.getByRole('region', { name: 'Quick tasks' }));
    expect(quick.getByRole('button', { name: 'Call the dentist' })).toBeDefined();
    expect(quick.queryByText('Pick up laundry')).toBeNull();
    expect(screen.queryByText(task.title)).toBeNull();
    expect(screen.queryByText(/Snoozed/)).toBeNull();
    const capture = quick.getByRole('textbox', { name: 'Add task to Quick tasks' });
    fireEvent.change(capture, { target: { value: 'Buy stamps' } });
    fireEvent.click(quick.getByRole('button', { name: 'Create task in Quick tasks' }));
    expect(saveTask).toHaveBeenCalledWith({ title: 'Buy stamps', date: todayKey() }, expect.any(Object));
  });

  it('lets you add the first task immediately after making a project', () => {
    render(<MemoryRouter><TodayInbox /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Add project' }));
    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'Studio' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
    const project = { id: 'studio', name: 'Studio', sortOrder: 2 };
    projects.push(project);
    act(() => createProject.mock.calls[0][1].onSuccess(project));
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Add task to Studio' }));
  });

  it('keeps empty projects visible even after creating another project', () => {
    tasksQuery.mockReturnValue({ data: [], isLoading: false, isError: false });
    render(<MemoryRouter><TodayInbox /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Website' })).toBeDefined();
    expect(screen.queryByText(/Projects with no ready tasks/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add project' }));
    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'Studio' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
    const project = { id: 'studio', name: 'Studio', sortOrder: 2 };
    projects.push(project);
    act(() => createProject.mock.calls[0][1].onSuccess(project));
    expect(screen.getByRole('heading', { name: 'Website' })).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Studio' })).toBeDefined();
  });

  it('deletes a project immediately via X and restores it with its tasks on Undo or Ctrl+Z', () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    try {
      render(<MemoryRouter><TodayInbox /></MemoryRouter>);
      fireEvent.click(screen.getByRole('button', { name: 'Delete project Website' }));
      expect(confirmSpy).not.toHaveBeenCalled();
      expect(deleteProject).toHaveBeenCalledWith('site', expect.any(Object));
      act(() => deleteProject.mock.calls[0][1].onSuccess());
      expect(screen.getByText('Deleted project “Website”')).toBeDefined();
      fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
      expect(createProject).toHaveBeenCalledWith({ name: 'Website', sortOrder: 1 }, expect.any(Object));
      act(() => createProject.mock.calls[0][1].onSuccess({ id: 'site-restored', name: 'Website', sortOrder: 1 }));
      expect(saveTask).toHaveBeenCalledWith({ id: 'one', projectId: 'site-restored' });
      expect(screen.queryByText('Deleted project “Website”')).toBeNull();
    } finally { confirmSpy.mockRestore(); }
  });

  it('moves a quick task into a project via drag and drop', async () => {
    tasksQuery.mockReturnValue({ data: [
      { ...task, id: 'quick', title: 'Call the dentist', notes: null, projectId: null, status: 'ready' },
    ], isLoading: false, isError: false });
    render(<MemoryRouter><TodayInbox /></MemoryRouter>);
    const projectSection = screen.getByRole('heading', { name: 'Website' }).closest('section') as HTMLElement;
    const quickRow = screen.getByRole('button', { name: 'Call the dentist' }).closest('.today-row') as HTMLElement;
    const quickSection = screen.getByRole('region', { name: 'Quick tasks' }) as HTMLElement;
    const rect = (top: number, bottom: number) => ({
      left: 0, right: 300, top, bottom, width: 300, height: bottom - top, x: 0, y: top, toJSON: () => ({}),
    });
    vi.spyOn(projectSection, 'getBoundingClientRect').mockReturnValue(rect(0, 100));
    vi.spyOn(quickSection, 'getBoundingClientRect').mockReturnValue(rect(120, 240));
    vi.spyOn(quickRow, 'getBoundingClientRect').mockReturnValue(rect(150, 200));

    fireEvent.mouseDown(quickRow, { clientX: 40, clientY: 170, button: 0 });
    fireEvent.mouseMove(document, { clientX: 40, clientY: 140, button: 0 });
    fireEvent.mouseMove(document, { clientX: 40, clientY: 50, button: 0 });
    fireEvent.mouseUp(document, { clientX: 40, clientY: 50, button: 0 });
    fireEvent.click(quickRow);
    // Let dnd-kit's 50ms post-drag click-capture listener expire before later tests.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)); });

    expect(saveTask).toHaveBeenCalledWith({ id: 'quick', projectId: 'site' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('puts all task groups above the routines panel and keeps habit tracking off Today', () => {
    task.status = 'in_progress';
    render(<MemoryRouter><TodayInbox /></MemoryRouter>);
    const routines = screen.getByRole('heading', { name: 'Routines' });
    for (const name of ['Quick tasks', 'In progress']) {
      expect(screen.getByRole('heading', { name }).compareDocumentPosition(routines) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(screen.queryByRole('table', { name: 'Daily habit tracker' })).toBeNull();
    expect(screen.queryByText(/tasks settled/)).toBeNull();
  });

  it('celebrates settling the last task and goes back to the list on undo', () => {
    const { rerender } = render(<MemoryRouter><TodayInbox /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Settle Review homepage' }));
    try {
      Object.assign(task, { done: true, completedAt: Date.now() });
      act(() => settleTask.mock.calls[0][1].onSuccess());
      expect(screen.getByRole('heading', { name: 'All caught up' })).toBeDefined();
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      Object.assign(task, { done: false, completedAt: null });
      rerender(<MemoryRouter><TodayInbox /></MemoryRouter>);
      expect(screen.queryByRole('heading', { name: 'All caught up' })).toBeNull();
    } finally { Object.assign(task, { done: false, completedAt: null }); }
  });

  it('does not present an offline inbox without cached tasks as a quiet day', () => {
    tasksQuery.mockReturnValue({ isPending: true, isLoading: false, isError: false, fetchStatus: 'paused' });
    render(<MemoryRouter><TodayInbox /></MemoryRouter>);
    expect(screen.getByText('Reconnect to load your tasks.')).toBeDefined();
    expect(screen.queryByRole('heading', { name: 'Nothing on your list' })).toBeNull();
  });

  it('keeps an unavailable routine visible as an error without a second summary', () => {
    data.failed = true;
    render(<MemoryRouter><TodayInbox /></MemoryRouter>);
    expect(routinesPanel().getByRole('alert')).toBeDefined();
    expect(screen.queryByRole('table', { name: 'Daily habit tracker' })).toBeNull();
  });

  it('keeps quiet days neutral and distinguishes snoozed work from finished work', () => {
    try {
      Object.assign(task, { done: true, completedAt: new Date(2025, 0, 1).getTime() });
      const { rerender } = render(<MemoryRouter><TodayInbox /></MemoryRouter>);
      expect(screen.getByRole('heading', { name: 'Nothing on your list' })).toBeDefined();
      Object.assign(task, { done: false, completedAt: null, snoozedUntil: Date.now() + 3600000 });
      rerender(<MemoryRouter><TodayInbox /></MemoryRouter>);
      expect(screen.getByRole('heading', { name: 'Nothing due right now' })).toBeDefined();
      expect(screen.queryByRole('heading', { name: 'All caught up' })).toBeNull();
    } finally { Object.assign(task, { done: false, completedAt: null, snoozedUntil: null }); }
  });
});
