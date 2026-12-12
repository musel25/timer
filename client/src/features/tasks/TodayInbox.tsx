import { useEffect, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Check, Clock3, FolderPlus, Play, RotateCcw } from 'lucide-react';
import { useHabits, useProjects, useSaveProject, useSaveTask, useSessions, useTasks, useToggleTask } from '../../lib/hooks';
import type { Task } from '../../lib/types';
import { cadenceOf, isAnchorDay } from '../../lib/cadence';
import { isPeriodSatisfied } from '../../lib/cadence';
import { todayKey } from '../../lib/date';
import { visibleTodayTasks } from './todayModel';
import { QuickAdd } from './QuickAdd';
import { TaskEditor } from './TaskEditor';

const snoozeOptions = [
  { label: 'In 1 hour', until: () => Date.now() + 60 * 60_000 },
  { label: 'In 3 hours', until: () => Date.now() + 3 * 60 * 60_000 },
  { label: 'Tomorrow', until: () => nextDay(1) },
  { label: 'Next week', until: () => nextMonday() },
];

function nextDay(days: number) {
  const date = new Date();
  date.setHours(8, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return date.getTime();
}

function nextMonday() {
  const date = new Date();
  return nextDay(((8 - date.getDay()) % 7) || 7);
}

function InboxTask({ task, onOpen, onSettle, onStart, onSnooze, busy, projectName }: {
  task: Task; onOpen: () => void; onSettle: () => void; onStart: () => void;
  onSnooze: (until: number) => void; busy: boolean; projectName?: string;
}) {
  const started = task.status === 'in_progress';
  return <div className="today-row">
    <button className="today-settle" type="button" title="Settle task" aria-label={`Settle ${task.title}`} disabled={busy} onClick={onSettle}><Check size={16} /></button>
    <button className="today-task-title" type="button" onClick={onOpen}>
      <span>{task.title}</span>
      {task.notes && <span className="today-task-note">{task.notes}</span>}
    </button>
    {projectName && <span className="today-project-tag">{projectName}</span>}
    {task.date && task.date < todayKey() && <span className="today-overdue">Overdue</span>}
    {started ? <span className="today-state">In progress</span> : <button className="today-action" type="button" disabled={busy} onClick={onStart}><Play size={13} fill="currentColor" /> Start</button>}
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="today-action today-snooze-trigger" aria-label={`Snooze ${task.title}`} disabled={busy}><Clock3 size={15} /><span className="today-action-label"> Snooze</span></DropdownMenu.Trigger>
      <DropdownMenu.Portal><DropdownMenu.Content className="today-snooze-menu" align="end" sideOffset={5}>{snoozeOptions.map((option) => <DropdownMenu.Item className="today-snooze-option" key={option.label} onSelect={() => onSnooze(option.until())}>{option.label}</DropdownMenu.Item>)}</DropdownMenu.Content></DropdownMenu.Portal>
    </DropdownMenu.Root>
  </div>;
}

export function TodayInbox() {
  const { data: tasks = [], isLoading, isError } = useTasks();
  const { data: projects = [] } = useProjects();
  const { data: habits = [] } = useHabits();
  const { data: sessions = [] } = useSessions();
  const save = useSaveTask();
  const toggle = useToggleTask();
  const projectSave = useSaveProject();
  const [editing, setEditing] = useState<Task | null>(null);
  const [newProject, setNewProject] = useState('');
  const [addingProject, setAddingProject] = useState(false);
  const [lastSettled, setLastSettled] = useState<Task | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const today = todayKey();
  const rows = visibleTodayTasks(tasks, today, now);
  const groups = [...projects].sort((a, b) => a.sortOrder - b.sortOrder);
  const readyRows = rows.filter((task) => task.status !== 'in_progress');
  const inProgress = rows.filter((task) => task.status === 'in_progress');
  const ungrouped = readyRows.filter((task) => !task.projectId || !groups.some((p) => p.id === task.projectId));
  const dueHabits = habits.filter((habit) => !habit.archived && habit.hiddenOn !== today &&
    (cadenceOf(habit) === 'daily' || isAnchorDay(habit)) &&
    !isPeriodSatisfied(habit, sessions));

  const taskRow = (task: Task) => <InboxTask key={task.id} task={task} busy={save.isPending || toggle.isPending}
    projectName={task.status === 'in_progress' ? groups.find((project) => project.id === task.projectId)?.name : undefined}
    onOpen={() => setEditing(task)}
    onSettle={() => toggle.mutate({ id: task.id, done: true }, { onSuccess: () => setLastSettled(task) })}
    onStart={() => save.mutate({ id: task.id, status: 'in_progress' })}
    onSnooze={(snoozedUntil) => save.mutate({ id: task.id, snoozedUntil })} />;

  return <div className="today-workspace">
    <header className="today-heading">
      <div><h1>Today</h1><p>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p></div>
      <div className="today-heading-actions"><span className="today-count">{rows.length + dueHabits.length} to handle</span><button className="today-add-project" onClick={() => setAddingProject(true)}><FolderPlus size={16} /> Add project</button></div>
    </header>
    {addingProject && <form className="today-project-form" onSubmit={(event) => { event.preventDefault(); const name = newProject.trim(); if (!name) return; projectSave.mutate(name, { onSuccess: () => { setNewProject(''); setAddingProject(false); } }); }}>
      <label htmlFor="new-project">Project name</label><input id="new-project" autoFocus value={newProject} onChange={(event) => setNewProject(event.target.value)} placeholder="New project" />
      <button type="submit" disabled={!newProject.trim() || projectSave.isPending}>Create project</button><button type="button" onClick={() => setAddingProject(false)}>Cancel</button>
      {projectSave.isError && <p role="alert">Could not create project. Try again.</p>}
    </form>}
    <div className="today-layout">
      <div className="today-list">
        {isLoading && <p role="status" className="today-feedback">Loading your tasks…</p>}
        {isError && <p role="alert" className="today-feedback">Tasks could not be loaded. Refresh to try again.</p>}
        {(save.isError || toggle.isError) && <p role="alert" className="today-feedback">That change could not be saved. Try again.</p>}
        {!isLoading && !isError && <>
          {groups.map((project) => <section className="today-group" key={project.id}>
            <div className="today-group-heading"><h2>{project.name}</h2><span>{readyRows.filter((task) => task.projectId === project.id).length}</span></div>
            {readyRows.filter((task) => task.projectId === project.id).map(taskRow)}
            <div className="today-capture"><QuickAdd date={null} projectId={project.id} placeholder={`Add to ${project.name}…`} compact /></div>
          </section>)}
          <section className="today-group">
            <div className="today-group-heading"><h2>Inbox</h2><span>{ungrouped.length}</span></div>
            {ungrouped.map(taskRow)}
            {ungrouped.length === 0 && groups.length === 0 && <p className="today-empty">A clear start. Capture the next thing that needs your attention.</p>}
            <div className="today-capture"><QuickAdd date={null} placeholder="Add a task…" compact /></div>
          </section>
          {inProgress.length > 0 && <section className="today-group">
            <div className="today-group-heading"><h2>In progress</h2><span>{inProgress.length}</span></div>
            {inProgress.map(taskRow)}
          </section>}
          {dueHabits.length > 0 && <section className="today-group">
            <div className="today-group-heading"><h2>Routines</h2><span>{dueHabits.length}</span></div>
            {dueHabits.map((habit) => <div className="today-row" key={habit.id}>
              <span className="today-habit-icon"><RotateCcw size={15} /></span>
              <Link className="today-task-title" to={`/habits/${habit.id}`}><span>{habit.name}</span><span className="today-task-note">Recurring habit</span></Link>
              <Link className="today-action" to={`/habits/${habit.id}`}>Open <ArrowUpRight size={14} /></Link>
            </div>)}
          </section>}
          {rows.length === 0 && dueHabits.length === 0 && <p className="today-feedback">Everything is settled for today.</p>}
        </>}
        {lastSettled && <div className="today-undo" role="status"><span>Settled “{lastSettled.title}”</span><button type="button" onClick={() => { toggle.mutate({ id: lastSettled.id, done: false }); setLastSettled(null); }}>Undo</button></div>}
      </div>
    </div>
    {editing && <TaskEditor task={editing} onClose={() => setEditing(null)} />}
  </div>;
}
