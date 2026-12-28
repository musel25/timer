import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { todayKey } from '../../lib/date';
import type { Project } from '../../lib/types';
import { Projects } from './Projects';

const save = vi.fn();
const project = vi.fn();
const saveNote = vi.fn();
const saveTaskAsync = vi.fn();
const base: Project[] = [{ id: 'a', name: 'Studio', sortOrder: 0 }, { id: 'b', name: 'Garden', sortOrder: 1 }];
let projects = base;
let notes: object[] = [];
beforeEach(() => { projects = base; notes = []; vi.clearAllMocks(); saveTaskAsync.mockResolvedValue({}); saveNote.mockResolvedValue({}); });
vi.mock('../../lib/hooks', () => ({
  useProjects: () => ({ data: projects }),
  useTasks: () => ({ data: [
    { id: '1', projectId: 'a', title: 'Record', date: null, sectionId: 's1' },
    { id: '2', projectId: 'a', title: 'Publish', date: '2099-01-01' },
    { id: '3', projectId: 'a', title: 'Old', archivedAt: 1 },
  ] }),
  useSaveProject: () => ({ mutate: project }), useDeleteProject: () => ({}),
  useSaveTask: () => ({ mutate: save, mutateAsync: saveTaskAsync }), useToggleTask: () => ({}),
  useReorderProjects: () => ({ mutate: vi.fn() }), useNotes: () => ({ data: notes }), useDeleteNote: () => ({}),
  useSaveNote: () => ({ mutate: saveNote, mutateAsync: saveNote }),
}));

function openProject(id = 'a') {
  return render(<MemoryRouter initialEntries={[`/projects/${id}`]}><Routes>
    <Route path="/projects/:projectId?" element={<Projects />} />
  </Routes></MemoryRouter>);
}

it('does not open a different project for a stale link', () => {
  openProject('deleted');
  expect(screen.getByRole('alert').textContent).toContain('Project not found');
  expect(screen.queryByLabelText('Delete project')).toBeNull();
});

it('keeps empty projects available and scopes new tasks to their project', () => {
  openProject();
  expect(screen.queryByText('Old')).toBeNull();
  expect(screen.getByText('Upcoming')).toBeDefined();
  fireEvent.click(screen.getByText('Garden'));
  expect(screen.queryByText('Publish')).toBeNull();
  fireEvent.change(screen.getByLabelText('Add task to Garden'), { target: { value: 'Plant' } });
  const add = screen.getByLabelText('Create task in Garden');
  fireEvent.click(add);
  expect(save).toHaveBeenLastCalledWith({ title: 'Plant', projectId: 'b', date: null }, expect.any(Object));
  fireEvent.click(screen.getByText('Today'));
  fireEvent.click(add);
  expect(save).toHaveBeenLastCalledWith({ title: 'Plant', projectId: 'b', date: todayKey() }, expect.any(Object));
});

it('changes only the selected task date and renames the existing project', () => {
  openProject();
  fireEvent.change(screen.getByLabelText('Date for Record'), { target: { value: '2099-02-01' } });
  expect(save).toHaveBeenCalledWith({ id: '1', date: '2099-02-01' });
  fireEvent.click(screen.getByLabelText('Edit project'));
  fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'Sound' } });
  fireEvent.click(screen.getByLabelText('teal'));
  fireEvent.click(screen.getByText('Save'));
  expect(project).toHaveBeenCalledWith({ id: 'a', name: 'Sound', emoji: null, color: 'teal' }, expect.any(Object));
});

it('opens an active project first and keeps finished ones out of the main list', () => {
  projects = [{ ...base[0], status: 'done' }, base[1]];
  render(<MemoryRouter initialEntries={['/projects']}><Routes><Route path="/projects/:projectId?" element={<Projects />} /></Routes></MemoryRouter>);
  expect(screen.getByRole('region', { name: 'Garden' })).toBeDefined();
  expect(screen.getByText('Done · 1').closest('details')!.open).toBe(false);
  expect(screen.queryByLabelText('Reorder Studio')).toBeNull();
  expect(screen.getByLabelText('Reorder Garden')).toBeDefined();
  fireEvent.change(screen.getByLabelText('Project status'), { target: { value: 'on_hold' } });
  expect(project).toHaveBeenCalledWith({ id: 'b', status: 'on_hold' });
});

it('groups tasks by section and treats a deleted section as none', () => {
  projects = [{ ...base[0], sections: [{ id: 's1', name: 'Research' }] }, base[1]];
  const first = openProject();
  const research = screen.getByRole('region', { name: 'Research' });
  expect(within(research).getByText('Record')).toBeDefined();
  expect(within(research).queryByText('Publish')).toBeNull();
  fireEvent.change(screen.getByLabelText('Section for Record'), { target: { value: '' } });
  expect(save).toHaveBeenCalledWith({ id: '1', sectionId: null });
  fireEvent.change(screen.getByLabelText('New task section'), { target: { value: 's1' } });
  fireEvent.change(screen.getByLabelText('Add task to Studio'), { target: { value: 'Read' } });
  fireEvent.click(screen.getByLabelText('Create task in Studio'));
  expect(save).toHaveBeenLastCalledWith({ title: 'Read', projectId: 'a', sectionId: 's1', date: null }, expect.any(Object));
  first.unmount();
  projects = [{ ...base[0], sections: [{ id: 's2', name: 'Build' }] }];
  openProject();
  expect(screen.getByText('Record')).toBeDefined();
  expect((screen.getByLabelText('Section for Record') as HTMLSelectElement).value).toBe('');
});

it('autosaves the brief while typing and when leaving the project', () => {
  vi.useFakeTimers();
  try {
    projects = [{ ...base[0], brief: 'See https://example.test/plan.' }, base[1]];
    const { unmount } = openProject();
    expect(screen.getByText('https://example.test/plan').getAttribute('href')).toBe('https://example.test/plan');
    fireEvent.click(screen.getByLabelText('Edit brief'));
    const field = screen.getByLabelText('Project brief');
    fireEvent.change(field, { target: { value: 'First' } });
    expect(project).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1000); });
    expect(project).toHaveBeenLastCalledWith({ id: 'a', brief: 'First' }, expect.any(Object));
    fireEvent.change(field, { target: { value: 'Second' } });
    unmount();
    expect(project).toHaveBeenLastCalledWith({ id: 'a', brief: 'Second' }, expect.any(Object));
    expect(project).toHaveBeenCalledTimes(2);
  } finally { vi.useRealTimers(); }
});

it('shows only this project’s notes and turns one into a task', async () => {
  const note = { tags: [], pinned: false, archivedAt: null, createdAt: 1, updatedAt: 1 };
  notes = [{ ...note, id: 'n1', text: 'Book room\nAsk Sam', projectId: 'a' }, { ...note, id: 'n2', text: 'Elsewhere', projectId: 'b' }];
  openProject();
  fireEvent.click(screen.getByRole('button', { name: 'Notes 1' }));
  expect(screen.queryByText('Elsewhere')).toBeNull();
  const field = screen.getByLabelText('Add note to Studio');
  fireEvent.change(field, { target: { value: 'New #idea' } });
  fireEvent.click(screen.getByLabelText('Save note'));
  expect(saveNote).toHaveBeenCalledWith({ text: 'New #idea', tags: ['idea'], projectId: 'a' }, expect.any(Object));
  fireEvent.click(screen.getByLabelText('Turn into a task'));
  await waitFor(() => expect(saveNote).toHaveBeenLastCalledWith({ id: 'n1', archivedAt: expect.any(Number), pinned: false }));
  expect(saveTaskAsync).toHaveBeenCalledWith({ title: 'Book room', notes: 'Ask Sam', date: null, projectId: 'a' });
  expect(await screen.findByText(/Added the task “Book room” to Studio/)).toBeDefined();
});

it('keeps the note when its task cannot be created', async () => {
  notes = [{ id: 'n1', text: 'Keep me', tags: [], pinned: false, archivedAt: null, createdAt: 1, updatedAt: 1, projectId: 'a' }];
  saveTaskAsync.mockRejectedValue(new Error('offline'));
  openProject();
  fireEvent.click(screen.getByRole('button', { name: 'Notes 1' }));
  fireEvent.click(screen.getByLabelText('Turn into a task'));
  expect(await screen.findByText(/The note is unchanged/)).toBeDefined();
  expect(saveNote).not.toHaveBeenCalled();
});

it('opens a project tag link and lets the user clear it', () => {
  const note = { pinned: false, archivedAt: null, createdAt: 1, updatedAt: 1, projectId: 'a' };
  notes = [{ ...note, id: '1', text: 'Visit', tags: ['leads'] },
    { ...note, id: '2', text: 'Agreement', tags: [] },
    { ...note, id: '3', text: 'Other visit', tags: ['leads'], projectId: 'b' }];
  openProject('a?view=notes&tag=leads');
  expect(screen.getByText('Visit')).toBeDefined();
  expect(screen.queryByText('Agreement')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'All' }));
  expect(screen.getByText('Agreement')).toBeDefined();
  expect(screen.queryByText('Other visit')).toBeNull();
});
