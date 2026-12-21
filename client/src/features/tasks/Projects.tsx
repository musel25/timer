import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Folder, FolderOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import { addDaysKey } from '../../lib/date';
import { useDeleteProject, useProjects, useSaveProject, useSaveTask, useTasks, useToggleTask } from '../../lib/hooks';
import { queryAvailability } from '../../lib/queryAvailability';
import type { Project, Task } from '../../lib/types';
import { useTaskClock } from './useTaskClock';
import { QuickAdd } from './QuickAdd';
import { TaskEditor } from './TaskEditor';
import './projects.css';

function ProjectForm({ project, close }: { project?: Project; close: () => void }) {
  const [name, setName] = useState(project?.name ?? '');
  const save = useSaveProject();
  const navigate = useNavigate();
  return <form className="today-project-form" onSubmit={event => {
    event.preventDefault();
    if (!name.trim() || save.isPending) return;
    save.mutate({ id: project?.id, name: name.trim() }, { onSuccess: saved => {
      close();
      if (!project) navigate(`/projects/${saved.id}`);
    } });
  }}>
    <input autoFocus aria-label="Project name" placeholder="Project name" value={name} disabled={save.isPending}
      onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') close(); }} />
    <button disabled={!name.trim() || save.isPending}>{project ? 'Save' : 'Create project'}</button>
    <button type="button" disabled={save.isPending} onClick={close}>Cancel</button>
    {save.isError && <p role="alert">Could not save the project. Try again.</p>}
  </form>;
}

export function Projects() {
  const { projectId } = useParams();
  const [creating, setCreating] = useState(false);
  const projects = useProjects();
  const tasks = useTasks();
  const state = queryAvailability(projects, tasks);
  if (state === 'loading') return <p role="status">Loading projects…</p>;
  if (state !== 'ready') return <p role="alert">Could not load projects. <button onClick={() => {
    void projects.refetch(); void tasks.refetch();
  }}>Try again</button></p>;

  const list = projects.data ?? [];
  const selected = projectId ? list.find(project => project.id === projectId) : list[0];
  if (projectId && !selected) return <p role="alert">Project not found. <Link className="underline" to="/projects">All projects</Link></p>;
  const grouped = new Map<string, Task[]>();
  for (const task of tasks.data ?? []) {
    if (!task.projectId || task.archivedAt != null) continue;
    if (!grouped.has(task.projectId)) grouped.set(task.projectId, []);
    grouped.get(task.projectId)!.push(task);
  }
  return <div className="projects-page">
    <header className="workspace-heading">
      <h1 className="page-title">Projects</h1>
      <button className="btn-accent" onClick={() => setCreating(true)} disabled={creating}><Plus size={16}/>New project</button>
    </header>
    {creating && <ProjectForm close={() => setCreating(false)} />}
    {!selected ? <div className="project-empty"><FolderOpen size={32}/><h2>No projects yet</h2>
      <p>Create a project to keep related tasks together, with or without dates.</p></div> :
      <div className={`projects-layout ${projectId ? 'show-detail' : ''}`}>
        <nav aria-label="Projects" className="project-index">
          {list.map(project => {
            const count = grouped.get(project.id)?.filter(task => !task.done).length ?? 0;
            const active = project.id === selected.id;
            const Icon = active ? FolderOpen : Folder;
            return <Link key={project.id} to={`/projects/${encodeURIComponent(project.id)}`} aria-current={active ? 'page' : undefined}>
              <Icon size={18}/><span>{project.name}</span><small>{count} open</small>
            </Link>;
          })}
        </nav>
        <ProjectDetail key={selected.id} project={selected} tasks={grouped.get(selected.id) ?? []}/>
      </div>}
  </div>;
}

function ProjectDetail({ project, tasks }: { project: Project; tasks: Task[] }) {
  const { today, now } = useTaskClock(tasks);
  const [date, setDate] = useState('');
  const [editing, setEditing] = useState<Task | null>(null);
  const [renaming, setRenaming] = useState(false);
  const remove = useDeleteProject();
  const save = useSaveTask();
  const toggle = useToggleTask();
  const navigate = useNavigate();
  const open = tasks.filter(task => !task.done);
  const dated = open.filter(task => task.date).sort((left, right) => left.date!.localeCompare(right.date!));
  const groups = [
    { label: 'Today and overdue', rows: dated.filter(task => task.date! <= today) },
    { label: 'Upcoming', rows: dated.filter(task => task.date! > today) },
    { label: 'Unscheduled', rows: open.filter(task => !task.date) },
  ];
  const done = tasks.filter(task => task.done);
  const busy = save.isPending || toggle.isPending || remove.isPending;
  function row(task: Task) {
    return <div className="project-task" key={task.id}>
      <label><input type="checkbox" checked={task.done} disabled={busy} aria-label={`Complete ${task.title}`}
        onChange={() => toggle.mutate({ id: task.id, done: !task.done })}/></label>
      <button onClick={() => setEditing(task)}>{task.title}
        {!task.done && <small>{task.snoozedUntil && task.snoozedUntil > now ? 'Snoozed' : task.hiddenOn === today ? 'Hidden today' : task.status === 'in_progress' ? 'In progress' : null}</small>}
      </button>
      {!task.done && <input type="date" aria-label={`Date for ${task.title}`} disabled={busy} value={task.date ?? ''}
        className={task.date && task.date < today ? 'overdue' : ''}
        onChange={event => save.mutate({ id: task.id, date: event.target.value || null })}/>}
    </div>;
  }
  return <section className="project-detail" aria-label={project.name}>
    <Link className="project-back" to="/projects"><ArrowLeft size={16}/>All projects</Link>
    <header><h2>{project.name}</h2>
      <button aria-label="Rename project" title="Rename project" disabled={busy || renaming} onClick={() => setRenaming(true)}><Pencil size={16}/></button>
      <button aria-label="Delete project" title="Delete project" disabled={busy || renaming} onClick={() => {
        if (window.confirm(`Delete “${project.name}”? Its tasks will keep their dates but will no longer have a project.`)) {
          remove.mutate(project.id, { onSuccess: () => navigate('/projects', { replace: true }) });
        }
      }}><Trash2 size={16}/></button>
    </header>
    {renaming && <ProjectForm project={project} close={() => setRenaming(false)}/>}
    {(save.isError || remove.isError || toggle.isError) && <p role="alert">Could not save the change. Try again.</p>}
    <div className="project-compose">
      <QuickAdd date={date || null} projectId={project.id} projectName={project.name}/>
      <div className="project-dates">
        {Object.entries({ 'No date': '', Today: today, Tomorrow: addDaysKey(today, 1) }).map(([label, value]) =>
          <button key={label} aria-pressed={date === value} onClick={() => setDate(value)}>{label}</button>)}
        <input type="date" aria-label="New task date" value={date} onChange={event => setDate(event.target.value)}/>
      </div>
    </div>
    {!open.length && <p className="project-hint">No open tasks. Add one above or leave this project empty.</p>}
    {groups.map(({ label, rows }) => rows.length > 0 && <section key={label}>
      <h3><span>{label}</span> <small>{rows.length}</small></h3>{rows.map(row)}
    </section>)}
    {done.length > 0 && <details><summary>Done · {done.length}</summary>{done.map(row)}</details>}
    {editing && <TaskEditor task={editing} onClose={() => setEditing(null)}/>}
  </section>;
}
