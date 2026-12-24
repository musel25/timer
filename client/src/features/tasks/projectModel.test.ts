import { expect, it } from 'vitest';
import type { Project, Task } from '../../lib/types';
import { groupBySection, projectSections, projectStatus, projectSummary, taskFromNote } from './projectModel';

const task = (id: string, patch: Partial<Task> = {}) => ({ id, date: null, done: false, sortOrder: 0, ...patch }) as Task;

it('reads missing or unknown stored values as an active project without sections', () => {
  const old: Project = { id: 'p', name: 'Old', sortOrder: 0 };
  expect(projectStatus(old)).toBe('active');
  expect(projectStatus({ ...old, status: 'legacy' as never })).toBe('active');
  expect(projectSections(old)).toEqual([]);
  expect(projectSections({ ...old, sections: null as never })).toEqual([]);
});

it('summarizes open work, counting today as next rather than overdue', () => {
  expect(projectSummary([
    task('1', { date: '2026-12-01' }), task('2', { date: '2026-12-24' }), task('3', { date: '2026-12-30' }),
    task('4'), task('5', { date: '2026-12-02', done: true }),
  ], '2026-12-24')).toEqual({ open: 4, overdue: 1, next: '2026-12-24' });
  expect(projectSummary([], '2026-12-24')).toEqual({ open: 0, overdue: 0, next: null });
});

it('groups by section, earliest date first', () => {
  const groups = groupBySection([task('a', { sectionId: 's' }), task('b', { sectionId: 's', date: '2026-01-01' }), task('c', { sectionId: 'gone' })], [{ id: 's', name: 'S' }, { id: 'e', name: 'Empty' }]);
  expect(groups.loose.map((row) => row.id)).toEqual(['c']);
  expect(groups.sections.map(({ rows }) => rows.map((row) => row.id))).toEqual([['b', 'a'], []]);
});

it('keeps every word when a note becomes a task', () => {
  expect(taskFromNote(' Buy seeds \n\nBasil\nMint ')).toEqual({ title: 'Buy seeds', notes: 'Basil\nMint' });
  expect(taskFromNote('One line')).toEqual({ title: 'One line', notes: null });
  const long = 'word '.repeat(60).trim();
  const result = taskFromNote(long);
  expect(result.title.length).toBeLessThanOrEqual(120);
  expect(result.notes).toBe(long);
});
