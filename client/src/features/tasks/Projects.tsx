import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowLeft, FolderOpen, GripVertical, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { addDaysKey, keyToDate, todayKey } from '../../lib/date';
import { useDeleteProject, useNotes, useProjects, useReorderProjects, useSaveProject, useSaveTask, useTasks, useToggleTask } from '../../lib/hooks';
import { isArchived } from '../../lib/archive';
import { moveWithin } from '../../lib/order';
import { CATEGORY_COLORS, solid } from '../../lib/palette';
import { queryAvailability } from '../../lib/queryAvailability';
import type { Project, ProjectSection, ProjectStatus, Task } from '../../lib/types';
import { NotesPanel } from '../notes/Notes';
import { PROJECT_STATUSES, groupBySection, projectSections, projectStatus, projectSummary } from './projectModel';
import { useTaskClock } from './useTaskClock';
import { ProjectBrief } from './ProjectBrief';
import { ProjectMark } from './ProjectMark';
import { QuickAdd } from './QuickAdd';
import { TaskEditor } from './TaskEditor';
import './projects.css';

function ProjectForm({ project, close }: { project?: Project; close: () => void }) {
  const [name, setName] = useState(project?.name ?? '');
  const [emoji, setEmoji] = useState(project?.emoji ?? '');
  const [color, setColor] = useState(project?.color ?? null);
  const save = useSaveProject();
  const navigate = useNavigate();
  return <form className="today-project-form" onKeyDown={event => { if (event.key === 'Escape') close(); }} onSubmit={event => {
    event.preventDefault();
    if (!name.trim() || save.isPending) return;
    save.mutate({ ...(project && { id: project.id }), name: name.trim(), emoji: emoji.trim() || null, color }, { onSuccess: saved => {
      close();
      if (!project) navigate(`/projects/${saved.id}`);
    } });
  }}>
    <input className="project-emoji" aria-label="Project emoji" placeholder="🙂" maxLength={16} value={emoji} disabled={save.isPending}
      onChange={event => setEmoji(event.target.value)}/>
    <input autoFocus aria-label="Project name" placeholder="Project name" value={name} disabled={save.isPending}
      onChange={event => setName(event.target.value)}/>
    <div className="project-colors" role="group" aria-label="Project color">
      <button type="button" aria-label="No color" title="No color" aria-pressed={color === null} onClick={() => setColor(null)}/>
      {CATEGORY_COLORS.map(option => <button key={option.name} type="button" aria-label={option.name} title={option.name}
        aria-pressed={color === option.name} style={{ background: solid(option.rgb) }} onClick={() => setColor(option.name)}/>)}
    </div>
    <button disabled={!name.trim() || save.isPending}>{project ? 'Save' : 'Create project'}</button>
    <button type="button" disabled={save.isPending} onClick={close}>Cancel</button>
    {save.isError && <p role="alert">Could not save the project. Try again.</p>}
  </form>;
}

function ProjectRow({ project, tasks, active, today }: { project: Project; tasks: Task[]; active: boolean; today: string }) {
  const { open, overdue, next } = projectSummary(tasks, today);
  const nextLabel = next && (next === today ? 'today'
    : keyToDate(next).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }));
  return <Link to={`/projects/${encodeURIComponent(project.id)}`} aria-current={active ? 'page' : undefined}>
    <ProjectMark project={project}/>
    <span>{project.name}</span>
    <small>{open} open{overdue > 0 && <> · <b>{overdue} overdue</b></>}{nextLabel && ` · next ${nextLabel}`}</small>
  </Link>;
}

function SortableProject({ project, children }: { project: Project; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: project.id });
  return <div ref={setNodeRef} className={`project-sortable${isDragging ? ' is-dragging' : ''}`}
    style={{ transform: CSS.Translate.toString(transform), transition }}>
    <button ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Reorder ${project.name}`} title="Drag to reorder"><GripVertical size={15}/></button>
    {children}
  </div>;
}

export function Projects() {
  const { projectId } = useParams();
  const [creating, setCreating] = useState(false);
  const projects = useProjects();
  const tasks = useTasks();
  const reorder = useReorderProjects();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const state = queryAvailability(projects, tasks);
  if (state === 'loading') return <p role="status">Loading projects…</p>;
  if (state !== 'ready') return <p role="alert">Could not load projects. <button onClick={() => {
    void projects.refetch(); void tasks.refetch();
  }}>Try again</button></p>;

  const list = projects.data ?? [];
  const active = list.filter(project => projectStatus(project) === 'active');
  const selected = projectId ? list.find(project => project.id === projectId) : active[0] ?? list[0];
  if (projectId && !selected) return <p role="alert">Project not found. <Link className="underline" to="/projects">All projects</Link></p>;
  const today = todayKey();
  const grouped = new Map<string, Task[]>();
  for (const task of tasks.data ?? []) {
    if (!task.projectId || task.archivedAt != null) continue;
    if (!grouped.has(task.projectId)) grouped.set(task.projectId, []);
    grouped.get(task.projectId)!.push(task);
  }
  const row = (project: Project) => <ProjectRow key={project.id} project={project} today={today}
    tasks={grouped.get(project.id) ?? []} active={project.id === selected?.id}/>;
  function onDragEnd({ active: dragged, over }: DragEndEvent) {
    const from = active.findIndex(project => project.id === dragged.id);
    const to = active.findIndex(project => project.id === over?.id);
    if (from < 0 || to < 0 || from === to) return;
    reorder.mutate([...moveWithin(active, from, to), ...list.filter(project => !active.includes(project))].map(project => project.id));
  }
  return <div className="projects-page">
    <header className="workspace-heading">
      <h1 className="page-title">Projects</h1>
      <button className="btn-accent" onClick={() => setCreating(true)} disabled={creating}><Plus size={16}/>New project</button>
    </header>
    {creating && <ProjectForm close={() => setCreating(false)} />}
    {!selected ? <div className="project-empty"><FolderOpen size={32}/><h2>No projects yet</h2>
      <p>Create a project to keep related tasks and notes together.</p></div> :
      <div className={`projects-layout ${projectId ? 'show-detail' : ''}`}>
        <nav aria-label="Projects" className="project-index">
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={active.map(project => project.id)} strategy={verticalListSortingStrategy}>
              {active.map(project => <SortableProject key={project.id} project={project}>{row(project)}</SortableProject>)}
            </SortableContext>
          </DndContext>
          {reorder.isError && <p role="alert">Could not save the order. Try again.</p>}
          {PROJECT_STATUSES.slice(1).map(({ value, label }) => {
            const rows = list.filter(project => projectStatus(project) === value);
            return rows.length > 0 && <details key={value} open={rows.some(project => project.id === selected.id)}>
              <summary>{label} · {rows.length}</summary>{rows.map(row)}
            </details>;
          })}
        </nav>
        <ProjectDetail key={selected.id} project={selected} tasks={grouped.get(selected.id) ?? []}/>
      </div>}
  </div>;
}

function SectionForm({ initial = '', busy, onSave, close }: { initial?: string; busy: boolean; onSave: (name: string) => void; close: () => void }) {
  const [name, setName] = useState(initial);
  return <form className="today-project-form project-section-form" onSubmit={event => {
    event.preventDefault();
    if (name.trim() && !busy) onSave(name.trim());
  }}>
    <input autoFocus aria-label="Section name" placeholder="Section name" maxLength={100} value={name}
      onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') close(); }}/>
    <button disabled={!name.trim() || busy}>{initial ? 'Save' : 'Add section'}</button>
    <button type="button" onClick={close}>Cancel</button>
  </form>;
}

function ProjectDetail({ project, tasks }: { project: Project; tasks: Task[] }) {
  const { today, now } = useTaskClock(tasks);
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'notes' ? 'notes' : 'tasks';
  const [date, setDate] = useState('');
  const [composeSection, setComposeSection] = useState('');
  const [editing, setEditing] = useState<Task | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [sectionForm, setSectionForm] = useState<string | null>(null); // a section id, or 'new'
  const { data: notes = [] } = useNotes();
  const remove = useDeleteProject();
  const update = useSaveProject();
  const save = useSaveTask();
  const toggle = useToggleTask();
  const navigate = useNavigate();
  const sections = projectSections(project);
  const knownSection = (id?: string | null) => sections.some(section => section.id === id) ? id! : '';
  const open = tasks.filter(task => !task.done);
  const dated = open.filter(task => task.date).sort((left, right) => left.date!.localeCompare(right.date!));
  const dateGroups = [
    { label: 'Today and overdue', rows: dated.filter(task => task.date! <= today) },
    { label: 'Upcoming', rows: dated.filter(task => task.date! > today) },
    { label: 'Unscheduled', rows: open.filter(task => !task.date) },
  ];
  const bySection = groupBySection(open, sections);
  const done = tasks.filter(task => task.done);
  const noteCount = notes.filter(note => note.projectId === project.id && !isArchived(note)).length;
  const busy = save.isPending || toggle.isPending || remove.isPending || update.isPending;
  const saveSections = (next: ProjectSection[]) => update.mutate({ id: project.id, sections: next }, { onSuccess: () => setSectionForm(null) });
  const sectionOptions = <><option value="">No section</option>{sections.map(section => <option key={section.id} value={section.id}>{section.name}</option>)}</>;
  function row(task: Task) {
    return <div className="project-task" key={task.id}>
      <label><input type="checkbox" checked={task.done} disabled={busy} aria-label={`Complete ${task.title}`}
        onChange={() => toggle.mutate({ id: task.id, done: !task.done })}/></label>
      <button onClick={() => setEditing(task)}>{task.title}
        {!task.done && <small>{task.snoozedUntil && task.snoozedUntil > now ? 'Snoozed' : task.hiddenOn === today ? 'Hidden today' : task.status === 'in_progress' ? 'In progress' : null}</small>}
      </button>
      {!task.done && sections.length > 0 && <select aria-label={`Section for ${task.title}`} disabled={busy} value={knownSection(task.sectionId)}
        onChange={event => save.mutate({ id: task.id, sectionId: event.target.value || null })}>{sectionOptions}</select>}
      {!task.done && <input type="date" aria-label={`Date for ${task.title}`} disabled={busy} value={task.date ?? ''}
        className={task.date && task.date < today ? 'overdue' : ''}
        onChange={event => save.mutate({ id: task.id, date: event.target.value || null })}/>}
    </div>;
  }
  function sectionBlock({ section, rows }: { section: ProjectSection; rows: Task[] }, index: number) {
    if (sectionForm === section.id) return <SectionForm key={section.id} initial={section.name} busy={busy} close={() => setSectionForm(null)}
      onSave={name => saveSections(sections.map(item => item.id === section.id ? { ...item, name } : item))}/>;
    const actions = [
      { label: 'Rename', run: () => setSectionForm(section.id) },
      ...(index > 0 ? [{ label: 'Move up', run: () => saveSections(moveWithin(sections, index, index - 1)) }] : []),
      ...(index < sections.length - 1 ? [{ label: 'Move down', run: () => saveSections(moveWithin(sections, index, index + 1)) }] : []),
      { label: 'Delete section', run: () => {
        if (window.confirm(`Delete the section “${section.name}”? Its tasks stay in the project.`)) saveSections(sections.filter(item => item.id !== section.id));
      } },
    ];
    return <section key={section.id} aria-label={section.name}>
      <h3><span>{section.name}</span> <small>{rows.length}</small>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger className="project-section-menu" aria-label={`Options for section ${section.name}`} disabled={busy}><MoreHorizontal size={16}/></DropdownMenu.Trigger>
          <DropdownMenu.Portal><DropdownMenu.Content className="today-snooze-menu" align="end" sideOffset={5}>
            {actions.map(({ label, run }) => <DropdownMenu.Item key={label} className="today-snooze-option" onSelect={run}>{label}</DropdownMenu.Item>)}
          </DropdownMenu.Content></DropdownMenu.Portal>
        </DropdownMenu.Root>
      </h3>
      {rows.length ? rows.map(row) : <p className="project-section-empty">No open tasks in this section.</p>}
    </section>;
  }
  return <section className="project-detail" aria-label={project.name}>
    <Link className="project-back" to="/projects"><ArrowLeft size={16}/>All projects</Link>
    <header><ProjectMark project={project}/><h2>{project.name}</h2>
      <select aria-label="Project status" disabled={busy} value={projectStatus(project)}
        onChange={event => update.mutate({ id: project.id, status: event.target.value as ProjectStatus })}>
        {PROJECT_STATUSES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
      </select>
      <button aria-label="Edit project" title="Edit project" disabled={busy || renaming} onClick={() => setRenaming(true)}><Pencil size={16}/></button>
      <button aria-label="Delete project" title="Delete project" disabled={busy || renaming} onClick={() => {
        if (window.confirm(`Delete “${project.name}”? Its tasks and notes are kept but will no longer have a project. The brief and sections are deleted.`)) {
          remove.mutate(project.id, { onSuccess: () => navigate('/projects', { replace: true }) });
        }
      }}><Trash2 size={16}/></button>
    </header>
    {renaming && <ProjectForm project={project} close={() => setRenaming(false)}/>}
    {(save.isError || remove.isError || toggle.isError || update.isError) && <p role="alert">Could not save the change. Try again.</p>}
    <ProjectBrief project={project}/>
    <div className="project-view" role="group" aria-label="Project view">
      <button aria-pressed={view === 'tasks'} onClick={() => setParams({}, { replace: true })}>Tasks <small>{open.length}</small></button>
      <button aria-pressed={view === 'notes'} onClick={() => setParams({ view: 'notes' }, { replace: true })}>Notes <small>{noteCount}</small></button>
    </div>
    {view === 'notes' ? <NotesPanel project={project} filter={{
      tag: params.get('tag'),
      change: tag => setParams({ view: 'notes', ...(tag ? { tag } : {}) }, { replace: true }),
    }}/>  : <>
      <div className="project-compose">
        <QuickAdd date={date || null} projectId={project.id} projectName={project.name} sectionId={knownSection(composeSection)}/>
        <div className="project-dates">
          {Object.entries({ 'No date': '', Today: today, Tomorrow: addDaysKey(today, 1) }).map(([label, value]) =>
            <button key={label} aria-pressed={date === value} onClick={() => setDate(value)}>{label}</button>)}
          {sections.length > 0 && <select aria-label="New task section" value={knownSection(composeSection)}
            onChange={event => setComposeSection(event.target.value)}>{sectionOptions}</select>}
          <input type="date" aria-label="New task date" value={date} onChange={event => setDate(event.target.value)}/>
        </div>
      </div>
      {!open.length && !sections.length && <p className="project-hint">No open tasks. Add one above or leave this project empty.</p>}
      {sections.length > 0 ? <>
        {bySection.loose.length > 0 && <section><h3><span>No section</span> <small>{bySection.loose.length}</small></h3>{bySection.loose.map(row)}</section>}
        {bySection.sections.map(sectionBlock)}
      </> : dateGroups.map(({ label, rows }) => rows.length > 0 && <section key={label}>
        <h3><span>{label}</span> <small>{rows.length}</small></h3>{rows.map(row)}
      </section>)}
      {sectionForm === 'new' ? <SectionForm busy={busy} close={() => setSectionForm(null)}
        onSave={name => saveSections([...sections, { id: crypto.randomUUID(), name }])}/>
        : <button className="project-add" disabled={busy} onClick={() => setSectionForm('new')}><Plus size={15}/>Add section</button>}
      {done.length > 0 && <details><summary>Done · {done.length}</summary>{done.map(row)}</details>}
    </>}
    {editing && <TaskEditor task={editing} onClose={() => setEditing(null)}/>}
  </section>;
}
