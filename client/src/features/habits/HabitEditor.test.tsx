import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { HabitEditor } from './HabitEditor';
import { templateTitle } from './templates';
import type { Habit, HabitGroup } from '../../lib/types';

const { state, saveMutate, deleteMutate, saveGroupMutate } = vi.hoisted(() => ({
  state: { habits: [] as Habit[], groups: [] as HabitGroup[] },
  saveMutate: vi.fn(),
  deleteMutate: vi.fn(),
  saveGroupMutate: vi.fn(),
}));

vi.mock('../../lib/hooks', () => ({
  useHabits: () => ({ data: state.habits }),
  useGroups: () => ({ data: state.groups }),
  useSaveHabit: () => ({ mutateAsync: saveMutate }),
  useDeleteHabit: () => ({ mutateAsync: deleteMutate }),
  useSaveGroup: () => ({ mutateAsync: saveGroupMutate }),
}));

const base: Habit = {
  id: 'read', name: 'Read', kind: 'time', durations: [25], defaultDurationMin: 25, dailyGoalMin: 25,
  weekendGoalMin: null, vacationGoalMin: null, emoji: null, note: null, groupId: null, sortOrder: 0,
  archived: false, hiddenOn: null, createdAt: 0,
};

function Where() {
  return <span data-testid="path">{useLocation().pathname}</span>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/habits/new" element={<HabitEditor />} />
        <Route path="/habits/:id/edit" element={<HabitEditor />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Typed-number edits commit on blur, the same way a person finishes typing. */
function setNumber(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

/** Open the progressively disclosed "More options" section, as a person would. */
function openMore() {
  fireEvent.click(screen.getByRole('button', { name: /More options/ }));
}

/** The saved payload from the most recent Save call. */
function lastSaved(): Record<string, unknown> {
  const calls = saveMutate.mock.calls;
  return calls[calls.length - 1][0] as Record<string, unknown>;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

beforeEach(() => {
  state.habits = [];
  state.groups = [];
  saveMutate.mockReset().mockResolvedValue({});
  deleteMutate.mockReset().mockResolvedValue({ ok: true });
  saveGroupMutate.mockReset();
});

afterEach(() => vi.restoreAllMocks());

describe('creating a habit', () => {
  it('prepares an editable one-tap language habit without saving on open', async () => {
    renderAt('/habits/new?starter=languages');
    expect((screen.getByLabelText('Habit name') as HTMLInputElement).value).toBe('Languages');
    expect(saveMutate).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Habit name'), { target: { value: 'Portuguese' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save habit' }));
    await waitFor(() => expect(lastSaved()).toMatchObject({ name: 'Portuguese', dailyGoalMin: 10, template: null, kind: 'time' }));
  });
  it('shows the qualifying minimum for a weekly occurrence instead of daily overrides', () => {
    renderAt('/habits/new');
    fireEvent.click(screen.getByRole('button', { name: 'Weekly' }));
    openMore();
    expect(screen.getByRole('spinbutton', { name: 'Minutes per log' })).toBeDefined();
    expect(screen.queryByRole('spinbutton', { name: 'Weekend goal' })).toBeNull();
  });
  it('saves a daily minutes habit with the default 20-minute goal', async () => {
    renderAt('/habits/new');
    fireEvent.change(screen.getByLabelText('Habit name'), { target: { value: '  Read  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save habit' }));
    await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/habits'));
    expect(lastSaved()).toEqual(expect.objectContaining({
      name: 'Read', emoji: 'timer', note: null, groupId: null, kind: 'time', cadence: 'daily',
      anchor: null, anchorWeek: null, targetCount: 1, template: null, durations: [20],
      defaultDurationMin: 20, dailyGoalMin: 20, weekendGoalMin: null, vacationGoalMin: 0,
    }));
    expect(lastSaved().id).toBeUndefined();
  });

  it('never saves a blank name, and the save button says why it is off', () => {
    renderAt('/habits/new');
    fireEvent.change(screen.getByLabelText('Habit name'), { target: { value: '   ' } });
    const save = screen.getByRole('button', { name: 'Save habit' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect(save.title).toBe('Give the habit a name first');
    fireEvent.click(save);
    fireEvent.keyDown(screen.getByLabelText('Habit name'), { key: 'Enter' });
    expect(saveMutate).not.toHaveBeenCalled();
  });

  it('Enter in the name field saves the habit', async () => {
    renderAt('/habits/new');
    fireEvent.change(screen.getByLabelText('Habit name'), { target: { value: 'Stretch' } });
    fireEvent.keyDown(screen.getByLabelText('Habit name'), { key: 'Enter' });
    await waitFor(() => expect(saveMutate).toHaveBeenCalled());
    expect(lastSaved()).toEqual(expect.objectContaining({ name: 'Stretch', kind: 'time' }));
  });

  it('starts with the name focused and the optional settings collapsed', () => {
    renderAt('/habits/new');
    expect(document.activeElement).toBe(screen.getByLabelText('Habit name'));
    expect(screen.getByRole('button', { name: /More options/ }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByLabelText('Note')).toBeNull();
    expect(screen.queryByLabelText('Group')).toBeNull();
    expect(screen.queryByRole('button', { name: 'bike' })).toBeNull();
  });

  it('the collapsed options row says what is set, so nothing is hidden silently', () => {
    state.groups = [{ id: 'g1', name: 'Morning', emoji: 'pin', sortOrder: 0 } as HabitGroup];
    state.habits = [{ ...base, note: 'in French', groupId: 'g1', template: 'read', weekendGoalMin: 15 }];
    renderAt('/habits/read/edit');
    expect(screen.getByRole('button', { name: /More options/ }).textContent).toContain(`${templateTitle('read')} · Morning · Note · Weekend goal`);
  });

  it('a just-done habit drops the minute goals', async () => {
    renderAt('/habits/new');
    fireEvent.change(screen.getByLabelText('Habit name'), { target: { value: 'Stretch' } });
    fireEvent.click(screen.getByRole('button', { name: 'Just done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save habit' }));
    await waitFor(() => expect(saveMutate).toHaveBeenCalled());
    expect(lastSaved()).toEqual(expect.objectContaining({
      kind: 'check', durations: [10], defaultDurationMin: null, dailyGoalMin: null,
      weekendGoalMin: null, vacationGoalMin: null,
    }));
  });

  it('an avoid habit is daily only, so the weekly and monthly choices are disabled', () => {
    renderAt('/habits/new');
    fireEvent.click(screen.getByRole('button', { name: 'Avoid' }));
    expect((screen.getByRole('button', { name: 'Weekly' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Monthly' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Daily' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('a weekly habit defaults to Monday', async () => {
    renderAt('/habits/new');
    fireEvent.change(screen.getByLabelText('Habit name'), { target: { value: 'Review' } });
    fireEvent.click(screen.getByRole('button', { name: 'Weekly' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save habit' }));
    await waitFor(() => expect(saveMutate).toHaveBeenCalled());
    expect(lastSaved()).toEqual(expect.objectContaining({ cadence: 'weekly', anchor: 1, anchorWeek: null, targetCount: 1 }));
  });

  it('a weekly habit keeps the chosen weekday and times per week', async () => {
    renderAt('/habits/new');
    fireEvent.change(screen.getByLabelText('Habit name'), { target: { value: 'Review' } });
    fireEvent.click(screen.getByRole('button', { name: 'Weekly' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fri' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Increase Times per period' }), { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Save habit' }));
    await waitFor(() => expect(saveMutate).toHaveBeenCalled());
    expect(lastSaved()).toEqual(expect.objectContaining({ cadence: 'weekly', anchor: 5, targetCount: 2 }));
  });

  it('a monthly habit defaults to the last weekday of the month', async () => {
    renderAt('/habits/new');
    fireEvent.change(screen.getByLabelText('Habit name'), { target: { value: 'Budget' } });
    fireEvent.click(screen.getByRole('button', { name: 'Monthly' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save habit' }));
    await waitFor(() => expect(saveMutate).toHaveBeenCalled());
    expect(lastSaved()).toEqual(expect.objectContaining({ cadence: 'monthly', anchor: 0, anchorWeek: 5 }));
  });

  it('a monthly habit saves its chosen occurrence and weekday', async () => {
    renderAt('/habits/new');
    fireEvent.change(screen.getByLabelText('Habit name'), { target: { value: 'Budget' } });
    fireEvent.click(screen.getByRole('button', { name: 'Monthly' }));
    fireEvent.click(screen.getByRole('button', { name: '2nd' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sun' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save habit' }));
    await waitFor(() => expect(saveMutate).toHaveBeenCalled());
    expect(lastSaved()).toEqual(expect.objectContaining({ cadence: 'monthly', anchor: 0, anchorWeek: 2 }));
  });

  it('switching back to daily clears the weekday and the times per period', async () => {
    renderAt('/habits/new');
    fireEvent.change(screen.getByLabelText('Habit name'), { target: { value: 'Walk' } });
    fireEvent.click(screen.getByRole('button', { name: 'Weekly' }));
    fireEvent.click(screen.getByRole('button', { name: 'Wed' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Increase Times per period' }), { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Daily' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save habit' }));
    await waitFor(() => expect(saveMutate).toHaveBeenCalled());
    expect(lastSaved()).toEqual(expect.objectContaining({ cadence: 'daily', anchor: null, targetCount: 1 }));
  });

  it('a zero daily goal saves no minute goal and keeps the default duration', async () => {
    renderAt('/habits/new');
    fireEvent.change(screen.getByLabelText('Habit name'), { target: { value: 'Journal' } });
    setNumber(screen.getByRole('spinbutton', { name: 'Daily goal' }), '0');
    fireEvent.click(screen.getByRole('button', { name: 'Save habit' }));
    await waitFor(() => expect(saveMutate).toHaveBeenCalled());
    expect(lastSaved()).toEqual(expect.objectContaining({ dailyGoalMin: null, defaultDurationMin: 10, durations: [10] }));
  });

  it('saves weekend and vacation goals, the entry form, the note and the group', async () => {
    state.groups = [{ id: 'g-morning', name: 'Morning', emoji: 'pin', sortOrder: 0 } as HabitGroup];
    renderAt('/habits/new');
    fireEvent.change(screen.getByLabelText('Habit name'), { target: { value: 'Read' } });
    openMore();
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'in French' } });
    setNumber(screen.getByRole('spinbutton', { name: 'Weekend goal' }), '15');
    setNumber(screen.getByRole('spinbutton', { name: 'Vacation goal' }), '5');
    fireEvent.click(screen.getByRole('button', { name: templateTitle('read') }));
    fireEvent.change(screen.getByLabelText('Group'), { target: { value: 'g-morning' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save habit' }));
    await waitFor(() => expect(saveMutate).toHaveBeenCalled());
    expect(lastSaved()).toEqual(expect.objectContaining({
      note: 'in French', groupId: 'g-morning', template: 'read', weekendGoalMin: 15, vacationGoalMin: 5,
    }));
  });

  it('the icon grid stays closed until asked for, and the toggle shows the current icon', () => {
    renderAt('/habits/new');
    const toggle = screen.getByRole('button', { name: 'Change icon, currently timer' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: 'bike' })).toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: 'timer' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('an icon choice is saved as the habit icon', async () => {
    renderAt('/habits/new');
    fireEvent.change(screen.getByLabelText('Habit name'), { target: { value: 'Run' } });
    fireEvent.click(screen.getByRole('button', { name: /Change icon/ }));
    fireEvent.click(screen.getByRole('button', { name: 'bike' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save habit' }));
    await waitFor(() => expect(saveMutate).toHaveBeenCalled());
    expect(lastSaved()).toEqual(expect.objectContaining({ emoji: 'bike' }));
  });
});

describe('editing a habit', () => {
  it('prefills every field from the saved habit and saves it under its id', async () => {
    state.groups = [{ id: 'g1', name: 'Morning', emoji: 'pin', sortOrder: 0 } as HabitGroup];
    state.habits = [{
      ...base, emoji: 'book-open', note: 'in French', groupId: 'g1', weekendGoalMin: 15, vacationGoalMin: 0,
      cadence: 'weekly', anchor: 3, targetCount: 2, template: 'read',
    }];
    renderAt('/habits/read/edit');
    expect((screen.getByLabelText('Habit name') as HTMLInputElement).value).toBe('Read');
    openMore();
    expect((screen.getByLabelText('Note') as HTMLInputElement).value).toBe('in French');
    expect((screen.getByLabelText('Group') as HTMLSelectElement).value).toBe('g1');
    fireEvent.click(screen.getByRole('button', { name: 'Save habit' }));
    await waitFor(() => expect(saveMutate).toHaveBeenCalled());
    expect(lastSaved()).toEqual(expect.objectContaining({
      id: 'read', name: 'Read', emoji: 'book-open', note: 'in French', groupId: 'g1', kind: 'time',
      cadence: 'weekly', anchor: 3, anchorWeek: null, targetCount: 2, template: 'read',
      durations: [25], defaultDurationMin: 25, dailyGoalMin: 25, weekendGoalMin: 15, vacationGoalMin: 0,
    }));
  });

  it('a pre-weekday monthly habit starts on a default instead of its day of month', async () => {
    state.habits = [{ ...base, kind: 'check', dailyGoalMin: null, defaultDurationMin: null, cadence: 'monthly', anchor: 28, anchorWeek: null }];
    renderAt('/habits/read/edit');
    expect(screen.getByText(/Currently the 28th of the month/)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Save habit' }));
    await waitFor(() => expect(saveMutate).toHaveBeenCalled());
    expect(lastSaved()).toEqual(expect.objectContaining({ id: 'read', cadence: 'monthly', anchor: 0, anchorWeek: 5 }));
  });

  it('changing a weekly habit to Avoid saves daily and keeps the habit and other details', async () => {
    state.habits = [{ ...base, cadence: 'weekly', anchor: 3, targetCount: 2, note: 'in French', template: 'read' }];
    renderAt('/habits/read/edit');
    fireEvent.click(screen.getByRole('button', { name: 'Avoid' }));
    expect(screen.getByRole('button', { name: 'Daily' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('group', { name: 'Shows up on' })).toBeNull();
    expect(screen.queryByRole('spinbutton', { name: 'Times per period' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save habit' }));
    await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/habits'));
    expect(lastSaved()).toEqual(expect.objectContaining({
      id: 'read', name: 'Read', note: 'in French', template: 'read', kind: 'abstain',
      cadence: 'daily', anchor: null, anchorWeek: null, targetCount: 1,
    }));
  });

  it('keeps the cadence draft if the type is changed back before saving', async () => {
    state.habits = [{ ...base, cadence: 'monthly', anchor: 3, anchorWeek: 2, targetCount: 2 }];
    renderAt('/habits/read/edit');
    fireEvent.click(screen.getByRole('button', { name: 'Avoid' }));
    fireEvent.click(screen.getByRole('button', { name: 'Daily' }));
    fireEvent.click(screen.getByRole('button', { name: 'Log time' }));
    expect(screen.getByRole('button', { name: 'Monthly' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Save habit' }));
    await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/habits'));
    expect(lastSaved()).toEqual(expect.objectContaining({ cadence: 'monthly', anchor: 3, anchorWeek: 2, targetCount: 2 }));
  });

  it('preserves the draft when saving fails and ignores duplicate or conflicting actions', async () => {
    state.habits = [base];
    const request = deferred<Habit>();
    saveMutate.mockReturnValueOnce(request.promise);
    renderAt('/habits/read/edit');
    const name = screen.getByLabelText<HTMLInputElement>('Habit name');
    openMore();
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('Evening');
    fireEvent.change(name, { target: { value: 'Read more' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    fireEvent.keyDown(name, { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'New group' }));
    expect(saveMutate).toHaveBeenCalledTimes(1);
    expect(prompt).not.toHaveBeenCalled();
    expect(deleteMutate).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Delete habit' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDefined();
    expect(name.matches(':disabled')).toBe(true);

    request.reject(new Error('offline'));
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not save/i);
    expect(name.value).toBe('Read more');
    expect(name.matches(':disabled')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Save habit' }));
    await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/habits'));
    expect(saveMutate).toHaveBeenCalledTimes(2);
    expect(lastSaved()).toEqual(expect.objectContaining({ id: 'read', name: 'Read more' }));
  });

  it('lets the user cancel deletion with Escape and returns focus to Delete', () => {
    state.habits = [base];
    renderAt('/habits/read/edit');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(deleteMutate).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
    const confirm = screen.getByRole('button', { name: 'Delete habit' });
    confirm.focus();
    fireEvent.keyDown(confirm, { key: 'Escape' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Delete' }));
    expect(deleteMutate).not.toHaveBeenCalled();
  });

  it('stays in the editor until the confirmed deletion succeeds and allows retry', async () => {
    state.habits = [base];
    const request = deferred<{ ok: boolean }>();
    deleteMutate.mockReturnValueOnce(request.promise);
    renderAt('/habits/read/edit');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(deleteMutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete habit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Deleting…' }));
    expect(deleteMutate).toHaveBeenCalledWith('read');
    expect(deleteMutate).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { name: 'Edit habit' })).toBeDefined();
    request.reject(new Error('offline'));
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not delete/i);
    fireEvent.click(screen.getByRole('button', { name: 'Delete habit' }));
    await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/habits'));
    expect(deleteMutate).toHaveBeenCalledTimes(2);
  });

  it('a new habit has no delete action', () => {
    renderAt('/habits/new');
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('keeps the selected group on failure and blocks saving while group creation is pending', async () => {
    const group = { id: 'g1', name: 'Morning', emoji: 'pin', sortOrder: 0 } as HabitGroup;
    state.groups = [group];
    state.habits = [{ ...base, groupId: group.id }];
    const request = deferred<HabitGroup>();
    saveGroupMutate.mockReturnValueOnce(request.promise);
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('Evening');
    renderAt('/habits/read/edit');
    openMore();
    fireEvent.click(screen.getByRole('button', { name: 'New group' }));
    fireEvent.click(screen.getByRole('button', { name: 'Creating group…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save habit' }));
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(saveGroupMutate).toHaveBeenCalledTimes(1);
    expect(saveMutate).not.toHaveBeenCalled();

    request.reject(new Error('offline'));
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not create/i);
    expect(screen.getByLabelText<HTMLSelectElement>('Group').value).toBe('g1');
    prompt.mockReturnValueOnce(null);
    fireEvent.click(screen.getByRole('button', { name: 'New group' }));
    expect(prompt).toHaveBeenLastCalledWith(expect.any(String), 'Evening');
    expect(saveGroupMutate).toHaveBeenCalledTimes(1);
  });

  it('a group can be created from the editor and selected', async () => {
    // The real hook invalidates the groups query, so the new group is listed on re-render.
    saveGroupMutate.mockImplementation(async () => {
      state.groups = [{ id: 'g-new', name: 'Evening', emoji: 'pin', sortOrder: 0 } as HabitGroup];
      return state.groups[0];
    });
    vi.spyOn(window, 'prompt').mockReturnValue('Evening');
    renderAt('/habits/new');
    fireEvent.change(screen.getByLabelText('Habit name'), { target: { value: 'Stretch' } });
    fireEvent.click(screen.getByRole('button', { name: 'Just done' }));
    openMore();
    fireEvent.click(screen.getByRole('button', { name: 'New group' }));
    await waitFor(() => expect((screen.getByLabelText('Group') as HTMLSelectElement).value).toBe('g-new'));
    fireEvent.click(screen.getByRole('button', { name: 'Save habit' }));
    await waitFor(() => expect(saveMutate).toHaveBeenCalled());
    expect(lastSaved()).toEqual(expect.objectContaining({ groupId: 'g-new' }));
  });
});
