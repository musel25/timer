import type { Project, ProjectSection, ProjectStatus, Task } from '../../lib/types';

export const PROJECT_STATUSES: { value: ProjectStatus; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'on_hold', label: 'On hold' },
  { value: 'done', label: 'Done' },
];

/** Older responses and backups can lack these fields. */
export const projectStatus = (project: Project): ProjectStatus =>
  PROJECT_STATUSES.some(({ value }) => value === project.status) ? project.status! : 'active';
export const projectSections = (project?: Project): ProjectSection[] =>
  Array.isArray(project?.sections) ? project.sections : [];

/** What an index row says about a project's unfinished work. */
export function projectSummary(tasks: Task[], today: string) {
  const open = tasks.filter((task) => !task.done);
  const dates = open.flatMap((task) => task.date ? [task.date] : []);
  return {
    open: open.length,
    overdue: dates.filter((date) => date < today).length,
    next: dates.filter((date) => date >= today).sort()[0] ?? null,
  };
}

/** Dated tasks first, earliest on top; undated ones keep their manual order. */
const byDate = (a: Task, b: Task) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || a.sortOrder - b.sortOrder;

/** Tasks without a section, or with one that was deleted, form the first group. */
export function groupBySection(tasks: Task[], sections: ProjectSection[]) {
  const known = new Set(sections.map((section) => section.id));
  return {
    loose: tasks.filter((task) => !known.has(task.sectionId ?? '')).sort(byDate),
    sections: sections.map((section) => ({
      section, rows: tasks.filter((task) => task.sectionId === section.id).sort(byDate),
    })),
  };
}

/** The first line becomes the title. Anything that does not fit stays in the notes. */
export function taskFromNote(text: string): { title: string; notes: string | null } {
  const [first, ...rest] = text.trim().split('\n');
  const title = first.trim();
  if (title.length > 120) return { title: `${title.slice(0, 119).trimEnd()}…`, notes: text.trim() };
  return { title, notes: rest.join('\n').trim() || null };
}
