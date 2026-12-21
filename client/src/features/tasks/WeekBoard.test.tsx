import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render as renderPage, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactElement } from 'react';

const render = (page: ReactElement) => renderPage(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>{page}</MemoryRouter>);

// jsdom ships neither PointerEvent nor TouchEvent, and without them fireEvent
// falls back to a bare Event that dnd-kit's sensors ignore — the board would
// look tap-safe in tests no matter how broken it is on a phone. Minimal
// polyfills so the sensors see what a mobile browser would send.
class PointerEventPolyfill extends MouseEvent {
  isPrimary: boolean;
  pointerId: number;
  pointerType: string;
  constructor(type: string, params: any = {}) {
    super(type, params);
    this.isPrimary = params.isPrimary ?? false;
    this.pointerId = params.pointerId ?? 0;
    this.pointerType = params.pointerType ?? '';
  }
}
class TouchEventPolyfill extends UIEvent {
  touches: any[];
  changedTouches: any[];
  targetTouches: any[];
  constructor(type: string, params: any = {}) {
    super(type, params);
    this.touches = params.touches ?? [];
    this.changedTouches = params.changedTouches ?? [];
    this.targetTouches = params.targetTouches ?? [];
  }
}
(window as any).PointerEvent = PointerEventPolyfill;
(window as any).TouchEvent = TouchEventPolyfill;
import { WeekBoard } from './WeekBoard';
import { addDaysKey, todayKey, weekDays } from '../../lib/date';
import type { Task } from '../../lib/types';

const { toggleMutate, saveMutate, taskState } = vi.hoisted(() => ({
  toggleMutate: vi.fn(),
  taskState: { isLoading: false, isError: false },
  saveMutate: vi.fn(),
}));

vi.mock('../../lib/hooks', () => ({
  useTasks: () => ({ data: tasks, ...taskState }),
  useCalendarEvents: () => ({ data: [] }),
  useSaveTask: () => ({ mutate: saveMutate, mutateAsync: saveMutate }),
  useReorderTasks: () => ({ mutate: vi.fn() }),
  useToggleTask: () => ({ mutate: toggleMutate }),
  useDeleteTask: () => ({ mutate: vi.fn() }),
  useTaskAttachments: () => ({ data: [] }),
  useProjects: () => ({ data: [{ id: 'food', name: 'Groceries' }] }),
  useUploadAttachment: () => ({ mutateAsync: vi.fn() }),
  useDeleteAttachment: () => ({ mutate: vi.fn() }),
}));

const tasks: Task[] = [
  {
    id: 't1',
    title: 'Buy milk',
    projectId: 'food',
    notes: null,
    date: todayKey(),
    status: 'ready',
    snoozedUntil: null,
    done: false,
    completedAt: null,
    hiddenOn: null,
    archivedAt: null,
    sortOrder: 1,
    createdAt: 0,
  },
];

/** The event storm a phone fires for one tap: pointer events first, the touch
 *  events they mirror, then the compatibility click. `wiggle` is the few px a
 *  fingertip rolls between touch-down and lift-off — nobody taps at exactly
 *  one coordinate, so a realistic tap must survive it. */
function touchTap(el: HTMLElement, wiggle = 8) {
  const from = { clientX: 40, clientY: 40 };
  const to = { clientX: 40 + wiggle, clientY: 40 };
  fireEvent.pointerDown(el, { ...from, pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 });
  fireEvent.touchStart(el, { touches: [from] });
  if (wiggle) {
    fireEvent.pointerMove(el, { ...to, pointerId: 1, pointerType: 'touch', isPrimary: true });
    fireEvent.touchMove(el, { touches: [to] });
  }
  fireEvent.pointerUp(el, { ...to, pointerId: 1, pointerType: 'touch', isPrimary: true });
  fireEvent.touchEnd(el, { changedTouches: [to] });
  fireEvent.click(el, { ...to, detail: 1 });
}

/** The events a mouse fires for one click. `drift` is how far the pointer
 *  slides between press and release — a hand on a 17px checkbox rarely holds
 *  still, and once the drag sensor activates dnd-kit swallows the click
 *  outright, so a realistic click must survive a few px of drift. */
function mouseClick(el: HTMLElement, drift = 8) {
  const from = { clientX: 40, clientY: 40 };
  const to = { clientX: 40 + drift, clientY: 40 };
  fireEvent.mouseDown(el, { ...from, button: 0, detail: 1 });
  if (drift) {
    fireEvent.mouseMove(document, { ...to, button: 0 });
    fireEvent.mouseMove(document, { ...to, button: 0 });
  }
  fireEvent.mouseUp(document, { ...to, button: 0 });
  fireEvent.click(el, { ...to, detail: 1 });
}

describe('WeekBoard touch taps', () => {
  beforeEach(() => {
    toggleMutate.mockClear();
    saveMutate.mockClear();
  });

  it('a tap with a small finger wiggle still completes the task', () => {
    render(<WeekBoard />);
    touchTap(screen.getByLabelText('Mark done'));
    expect(toggleMutate).toHaveBeenCalledWith({ id: 't1', done: true });
  });

  it('a tap with a small finger wiggle still opens the editor', () => {
    render(<WeekBoard />);
    touchTap(screen.getByText('Buy milk'));
    expect(screen.getByPlaceholderText('Task title')).toBeDefined();
  });
});

describe('WeekBoard mouse clicks', () => {
  beforeEach(() => {
    toggleMutate.mockClear();
    saveMutate.mockClear();
  });

  it('a click with a small hand drift still completes the task', () => {
    render(<WeekBoard />);
    mouseClick(screen.getByLabelText('Mark done'));
    expect(toggleMutate).toHaveBeenCalledWith({ id: 't1', done: true });
  });

  it('a click with a small hand drift still opens the editor', () => {
    render(<WeekBoard />);
    mouseClick(screen.getByText('Buy milk'));
    expect(screen.getByPlaceholderText('Task title')).toBeDefined();
  });

  it('a real drag does not toggle the task it picked up', () => {
    render(<WeekBoard />);
    mouseClick(screen.getByLabelText('Mark done'), 120);
    expect(toggleMutate).not.toHaveBeenCalled();
  });
});

describe('WeekBoard planning controls', () => {
  it('pans from blank space across Sunday without stealing card drags', () => {
    const sunday = weekDays(todayKey(), 1)[6];
    const monday = addDaysKey(sunday, 1);
    tasks.push({ ...tasks[0], id: 'next', date: monday, title: 'Monday meeting' });
    try {
      render(<WeekBoard />);
      const board = screen.getByRole('region', { name: 'Week schedule' });
      const header = board.querySelector('.day-date')!;
      const drag = (target: Element) => {
        fireEvent.pointerDown(target, { pointerType: 'mouse', clientX: 300 });
        fireEvent.pointerMove(board, { clientX: 100 });
        fireEvent.pointerUp(board);
      };
      board.scrollLeft = 1400;
      drag(screen.getByText('Buy milk'));
      expect(board.scrollLeft).toBe(1400);
      drag(header);
      expect(board.scrollLeft).toBe(1600);
      expect(screen.getByText('Monday meeting').closest('.week-day')?.previousElementSibling)
        .toBe(screen.getByLabelText(`Create task for ${sunday}`).closest('.week-day'));
    } finally { tasks.splice(1); }
  });
  it('flags only unfinished overdue work, including in a past week', () => {
    tasks.push({ ...tasks[0], id: 'past', date: addDaysKey(todayKey(), -7) },
      { ...tasks[0], id: 'past-done', date: addDaysKey(todayKey(), -7), done: true });
    try {
      render(<WeekBoard />);
      expect(screen.getByText('Overdue').closest('.week-day')).toBe(screen.getByLabelText(`Create task for ${tasks[1].date}`).closest('.week-day'));
      fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'Show completed' }));
      expect(screen.getAllByText('Overdue')).toHaveLength(1);
    } finally { tasks.splice(1); }
  });
  // Let dnd-kit's post-drag click-capture listener from the sensor tests expire.
  beforeEach(async () => { await new Promise((resolve) => setTimeout(resolve, 60)); });
  it('does not repeat task scheduling instructions below the inbox', () => {
    render(<WeekBoard />);
    expect(screen.queryByText(/On a larger screen, you can also drag it into your week/)).toBeNull();
  });
  it('changes the displayed week and task summary, then returns to this week', () => {
    render(<WeekBoard />);
    expect(screen.getByText('1 task left')).toBeDefined();
    expect(screen.getByText('Groceries')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    expect(screen.getByText('Buy milk')).toBeDefined();
    expect(screen.getByText('0 tasks left')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'This week' }));
    expect(screen.getByText('Buy milk')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
    expect(screen.getByText('0 tasks left')).toBeDefined();
  });

  it('starts with open tasks and can reveal completed cards without changing totals', () => {
    tasks.push({ ...tasks[0], id: 'done', title: 'Finished task', done: true });
    try {
      render(<WeekBoard />);
      expect(screen.queryByText('Finished task')).toBeNull();
      expect(screen.getByText('1 of 2 completed')).toBeDefined();
      fireEvent.click(screen.getByRole('checkbox', { name: 'Show completed' }));
      expect(screen.getByText('Finished task')).toBeDefined();
    } finally { tasks.pop(); }
  });
});


describe('Inbox access and availability', () => {
  it('keeps completed inbox tasks available to undo and respects visibility', () => {
    tasks.push({ ...tasks[0], id: 'inbox-done', title: 'Completed inbox task', date: null, done: true });
    try {
      render(<WeekBoard />);
      expect(screen.queryByText('Completed inbox task')).toBeNull();
      fireEvent.click(screen.getByRole('checkbox', { name: 'Show completed' }));
      expect(screen.getByText('Completed inbox task')).toBeDefined();
      fireEvent.click(screen.getByRole('button', { name: 'Mark not done' }));
      expect(toggleMutate).toHaveBeenCalledWith({ id: 'inbox-done', done: false });
      fireEvent.click(screen.getByRole('checkbox', { name: 'Show completed' }));
      expect(screen.queryByText('Completed inbox task')).toBeNull();
    } finally { tasks.pop(); }
  });

  it('shows Unscheduled below the week and includes undated tasks with or without a project', () => {
    tasks.push(
      { ...tasks[0], id: 'undated-project', title: 'Draft grocery list', date: null },
      { ...tasks[0], id: 'undated-quick', title: 'Water plants', projectId: null, date: null },
      { ...tasks[0], id: 'dated-quick', title: 'Pick up laundry', projectId: null },
    );
    try {
      render(<WeekBoard />);
      const schedule = screen.getByRole('region', { name: 'Week schedule' });
      const unscheduled = screen.getByRole('region', { name: 'Unscheduled' });
      expect(schedule.compareDocumentPosition(unscheduled) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(within(unscheduled).getByText('Draft grocery list')).toBeDefined();
      expect(within(unscheduled).getByText('Groceries')).toBeDefined();
      expect(within(unscheduled).getByText('Water plants')).toBeDefined();
      expect(within(schedule).getByText('Pick up laundry')).toBeDefined();
      expect(within(unscheduled).queryByText('Pick up laundry')).toBeNull();
      expect(within(unscheduled).getByRole('textbox', { name: 'Add task to Unscheduled' })).toBeDefined();
      expect(screen.queryByRole('heading', { name: 'Habits today' })).toBeNull();
      expect(screen.queryByRole('button', { name: /^Inbox/ })).toBeNull();
    } finally { tasks.splice(1); }
  });

  it('does not offer an empty editable board when the task request fails', () => {
    taskState.isError = true;
    try {
      render(<WeekBoard />);
      expect(screen.getByRole('alert')).toBeDefined();
      expect(screen.queryByRole('button', { name: 'Create task in Unscheduled' })).toBeNull();
      expect(screen.queryByText('0 tasks left')).toBeNull();
    } finally { taskState.isError = false; }
  });
});
