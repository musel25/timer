import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { todayKey } from '../../lib/date';
import { Projects } from './Projects';

const save = vi.fn();
const project = vi.fn();
vi.mock('../../lib/hooks', () => ({
  useProjects: () => ({ data: [{ id: 'a', name: 'Studio' }, { id: 'b', name: 'Garden' }] }),
  useTasks: () => ({ data: [
    { id: '1', projectId: 'a', title: 'Record', date: null },
    { id: '2', projectId: 'a', title: 'Publish', date: '2099-01-01' },
    { id: '3', projectId: 'a', title: 'Old', archivedAt: 1 },
  ] }),
  useSaveProject: () => ({ mutate: project }), useDeleteProject: () => ({}),
  useSaveTask: () => ({ mutate: save }), useToggleTask: () => ({}),
}));

function openProject(id = 'a') {
  render(<MemoryRouter initialEntries={[`/projects/${id}`]}><Routes>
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
  fireEvent.click(screen.getByLabelText('Rename project'));
  fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'Sound' } });
  fireEvent.click(screen.getByText('Save'));
  expect(project).toHaveBeenCalledWith({ id: 'a', name: 'Sound' }, expect.any(Object));
});
