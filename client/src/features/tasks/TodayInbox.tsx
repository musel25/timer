import { queryAvailability } from '../../lib/queryAvailability';
import { useEffect, useRef, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { DndContext, DragOverlay, MouseSensor, TouchSensor, closestCorners, pointerWithin, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import type { DragEndEvent } from '@dnd-kit/core';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Check, CheckCheck, CircleDashed, CircleDot, Clock3, CornerUpLeft, Folder, FolderPlus, Inbox, Plus, X } from 'lucide-react';
import { useCalendarEvents, useDeleteProject, useProjects, useSaveProject, useSaveTask, useTasks, useToggleTask } from '../../lib/hooks';
import { eventsByDay } from '../../lib/calendar';
import { EventChip } from '../../components/EventChip';
import type { Project, Task } from '../../lib/types';
import { cadenceOf } from '../../lib/cadence';
import { useRoutines, type Routines } from '../habits/useRoutines';
import { HabitCard } from '../habits/HabitCard';
import { cadenceRows } from '../habits/cadenceRows';
import { TodayTimer } from '../timer/TodayTimer';
import { dateToKey, todayKey } from '../../lib/date';
import { TODAY_PROGRESS_DROP, TODAY_QUICK_DROP, todayDropUpdate, todayProjectDrop, visibleTodayTasks } from './todayModel';
import { useTaskClock } from './useTaskClock';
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

function DroppableGroup({ id, ariaLabelledBy, children }: { id: string; ariaLabelledBy?: string; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return <section ref={setNodeRef} className={`today-group${isOver ? ' is-drop-target' : ''}`} aria-labelledby={ariaLabelledBy}>{children}</section>;
}

function InboxTask({ task, onOpen, onSettle, onStart, onSnooze, busy, projectName, dragHappened }: {
  task: Task; onOpen: () => void; onSettle: () => void; onStart: () => void;
  onSnooze: (until: number) => void; busy: boolean; projectName?: string;
  dragHappened: React.MutableRefObject<boolean>;
}) {
  const { listeners, setNodeRef, isDragging } = useDraggable({ id: task.id, disabled: busy });
  const started = task.status === 'in_progress';
  const destination = projectName ?? 'Quick tasks';
  return <div ref={setNodeRef} {...listeners} className={`today-row today-draggable${isDragging ? ' is-dragging' : ''}`}>
    <button className="today-settle" type="button" title="Settle task" aria-label={`Settle ${task.title}`} disabled={busy} onClick={() => { if (!dragHappened.current) onSettle(); }}><Check size={16} /></button>
    <button className="today-task-title" type="button" onClick={() => { if (!dragHappened.current) onOpen(); }}>
      <span title={task.title}>{task.title}</span>
      {task.notes && <span className="today-task-note">{task.notes}</span>}
    </button>
    {projectName && <span className="today-project-tag">{projectName}</span>}
    {task.date && task.date < todayKey() && <span className="today-overdue">Overdue</span>}
    <button className="today-action" type="button" disabled={busy} onClick={() => { if (!dragHappened.current) onStart(); }}
      title={started ? `Move back to ${destination}` : 'Mark in progress'} aria-label={started ? `Move ${task.title} back to ${destination}` : `Mark ${task.title} in progress`}>
      {started ? <><CornerUpLeft size={15}/><span>Move back</span></> : <><CircleDashed size={15}/><span className="today-action-label">Mark in progress</span><span className="short-status">Start task</span></>}
    </button>
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="today-action today-snooze-trigger" aria-label={`Snooze ${task.title}`} disabled={busy}><Clock3 size={15} /><span className="today-action-label"> Snooze</span></DropdownMenu.Trigger>
      <DropdownMenu.Portal><DropdownMenu.Content className="today-snooze-menu" align="end" sideOffset={5}>{snoozeOptions.map((option) => <DropdownMenu.Item className="today-snooze-option" key={option.label} onSelect={() => onSnooze(option.until())}>{option.label}</DropdownMenu.Item>)}</DropdownMenu.Content></DropdownMenu.Portal>
    </DropdownMenu.Root>
  </div>;
}

function ProjectGroup({ project, rows, renderRow, today, onDelete, busy, newProject = false }: {
  project: Project; rows: Task[]; renderRow: (task: Task) => React.ReactNode; today: string; onDelete: () => void; busy: boolean; newProject?: boolean;
}) {
  const [adding, setAdding] = useState(newProject);
  const trigger = useRef<HTMLButtonElement>(null);
  return <DroppableGroup id={todayProjectDrop(project.id)}>
    <div className="today-group-heading">
      <Folder size={17}/><h2 title={project.name}>{project.name}</h2><span>{rows.length}</span>
      <div className="today-group-actions">
        <button type="button" aria-label={`Add task to ${project.name}`} title={`Add task to ${project.name}`}
          ref={trigger} aria-expanded={adding} onClick={() => setAdding(!adding)}><Plus size={17}/></button>
        <button type="button" className="today-group-delete" aria-label={`Delete project ${project.name}`} title={`Delete project ${project.name}`}
          disabled={busy} onClick={onDelete}><X size={16}/></button>
      </div>
    </div>
    {rows.map(renderRow)}
    {adding && <div className="today-capture"><QuickAdd date={today} projectId={project.id} projectName={project.name}
      onDismiss={() => { setAdding(false); trigger.current?.focus(); }} placeholder={`Add to ${project.name}…`} compact /></div>}
  </DroppableGroup>;
}

function QuickRoutines({ routines }: { routines: Routines }) {
  const fixed = routines.due.filter(h => !h.template && !routines.optional(h));
  if (!fixed.length || routines.error || routines.loading) return null;
  return <div className="quick-routines" role="group" aria-label="Quick log routines">
    {fixed.map(h => {
      const done = routines.done(h);
      const amount = routines.amount(h);
      const label = amount ? `${h.name} · ${+amount.toFixed(2)} min` : `${h.name} · Done`;
      return <button key={h.id} type="button" disabled={routines.saving} className={done ? 'is-done' : ''}
        aria-label={done ? `Undo quick log ${h.name}` : `Quick log ${label}`}
        onClick={() => done ? routines.undo(h) : routines.complete(h)}>
        <span className="routine-mark">{done && <Check size={14}/>}</span>
        <span>{done ? `${h.name} · Undo` : label}</span>
      </button>;
    })}
  </div>;
}

type UndoItem =
  | { kind: 'task'; task: Task; action: 'settled' | 'snoozed' }
  | { kind: 'project'; project: Project; taskIds: string[] };

export function TodayInbox() {
  const taskQuery = useTasks();
  const tasks = taskQuery.data ?? [];
  const taskAvailability = queryAvailability(taskQuery);
  const { data: projects = [] } = useProjects();
  const routines = useRoutines();
  const save = useSaveTask();
  const toggle = useToggleTask();
  const projectSave = useSaveProject();
  const projectDelete = useDeleteProject();
  const [editing, setEditing] = useState<Task | null>(null);
  const [newProject, setNewProject] = useState('');
  const [createdProject, setCreatedProject] = useState<string>();
  const [addingProject, setAddingProject] = useState(false);
  const [feedback, setFeedback] = useState<UndoItem[]>([]);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const dragHappened = useRef(false);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 12 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );
  function clearDragSoon() {
    setActiveTaskId(null);
    setTimeout(() => { dragHappened.current = false; }, 0);
  }
  const { key: locationKey, search } = useLocation();
  const focus = new URLSearchParams(search).get('focus');
  const focusMode = focus === 'countdown' || focus === 'pomodoro' ? focus : undefined;
  const [panelChoice, setPanelChoice] = useState<{ key: string; panel: string }>();
  const panel = panelChoice?.key === locationKey ? panelChoice.panel : focusMode ? 'Focus' : 'Tasks';
  const setPanel = (panel: string) => setPanelChoice({ key: locationKey, panel });
  const { now, today } = useTaskClock(tasks);
  const { data: events = [] } = useCalendarEvents(today, today);
  const agenda = eventsByDay(events).get(today) ?? [];
  const rows = visibleTodayTasks(tasks, today, now);
  const snoozed = tasks.filter(t => !t.done && t.archivedAt == null && t.hiddenOn !== today &&
    t.date != null && t.date <= today && t.snoozedUntil != null && t.snoozedUntil > now)
    .sort((a, b) => a.snoozedUntil! - b.snoozedUntil!);
  const finishedWork = tasks.some(task => task.done && task.completedAt != null && dateToKey(new Date(task.completedAt)) === today);
  const deferredWork = snoozed.length > 0;
  const groups = [...projects].sort((a, b) => a.sortOrder - b.sortOrder);
  const byProject = new Map(groups.map(project => [project.id, [] as Task[]]));
  const ungrouped: Task[] = [];
  for (const task of rows) {
    if (task.status !== 'in_progress') (byProject.get(task.projectId ?? '') ?? ungrouped).push(task);
  }
  const inProgress = rows.filter((task) => task.status === 'in_progress');
  const targets = routines.due.filter(h => !routines.optional(h));
  const completed = targets.filter(routines.done).length;
  const busy = save.isPending || toggle.isPending || projectSave.isPending || projectDelete.isPending;
  const last = feedback.at(-1);
  useEffect(() => {
    if (!last || busy || save.isError || toggle.isError || projectSave.isError || projectDelete.isError) return;
    const timer = window.setTimeout(() => setFeedback([]), 10000);
    return () => window.clearTimeout(timer);
  }, [last, busy, save.isError, toggle.isError, projectSave.isError, projectDelete.isError]);
  function remember(item: UndoItem) {
    setFeedback(prev => [
      ...prev.filter(f => (item.kind === 'task' ? f.kind !== 'task' || f.task.id !== item.task.id : f.kind !== 'project' || f.project.id !== item.project.id)),
      item,
    ]);
  }
  function undo() {
    if (!last || busy) return;
    const onSuccess = () => setFeedback(prev => prev.filter(f => f !== last));
    if (last.kind === 'project') {
      projectSave.mutate({ name: last.project.name, sortOrder: last.project.sortOrder }, {
        onSuccess: (restored) => {
          for (const id of last.taskIds) save.mutate({ id, projectId: restored.id });
          onSuccess();
        },
      });
      return;
    }
    if (last.action === 'settled') toggle.mutate({ id: last.task.id, done: false }, { onSuccess });
    else save.mutate({ id: last.task.id, snoozedUntil: last.task.snoozedUntil ?? null }, { onSuccess });
  }
  const undoRef = useRef(undo);
  undoRef.current = undo;
  useEffect(() => {
    if (!last || editing) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== 'z') return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      event.preventDefault();
      undoRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [last, editing]);

  const activeTask = activeTaskId ? rows.find((t) => t.id === activeTaskId) ?? null : null;
  function onDragEnd(event: DragEndEvent) {
    clearDragSoon();
    const overId = event.over ? String(event.over.id) : null;
    if (!overId) return;
    const dragged = rows.find((t) => t.id === String(event.active.id));
    if (!dragged) return;
    const patch = todayDropUpdate(dragged, overId);
    if (patch) save.mutate({ id: dragged.id, ...patch });
  }

  const taskRow = (task: Task) => <InboxTask key={task.id} task={task} busy={save.isPending || toggle.isPending}
    dragHappened={dragHappened}
    projectName={task.status === 'in_progress' ? groups.find((project) => project.id === task.projectId)?.name : undefined}
    onOpen={() => setEditing(task)}
    onSettle={() => toggle.mutate({ id: task.id, done: true }, { onSuccess: () => remember({ kind: 'task', task, action: 'settled' }) })}
    onStart={() => save.mutate({ id: task.id, status: task.status === 'in_progress' ? 'ready' : 'in_progress' })}
    onSnooze={(snoozedUntil) => save.mutate({ id: task.id, snoozedUntil }, { onSuccess: () => remember({ kind: 'task', task, action: 'snoozed' }) })} />;

  return <div className="today-workspace">
    <header className="today-heading">
      <div><h1 className="page-title">Today</h1><p>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}{taskAvailability === 'ready' && rows.length > 0 && <span>{rows.length} {rows.length === 1 ? 'task' : 'tasks'} open</span>}</p></div>
      <div className="today-heading-actions"><button className="today-add-project" onClick={() => setAddingProject(true)}><FolderPlus size={16} /> Add project</button></div>
    </header>
    {addingProject && <form className="today-project-form" onSubmit={(event) => {
      event.preventDefault();
      const name = newProject.trim();
      if (!name || projectSave.isPending) return;
      projectSave.mutate(name, { onSuccess: project => {
        setNewProject(''); setAddingProject(false); setPanel('Tasks'); setCreatedProject(project.id);
      } });
    }}>
      <label htmlFor="new-project">Project name</label><input id="new-project" autoFocus value={newProject} onChange={(event) => setNewProject(event.target.value)} placeholder="New project" />
      <button type="submit" disabled={!newProject.trim() || projectSave.isPending}>Create project</button><button type="button" onClick={() => setAddingProject(false)}>Cancel</button>
      {projectSave.isError && <p role="alert">Could not create project. Try again.</p>}
    </form>}
    <div className="today-switch" role="group" aria-label="Today view">
      {['Tasks', 'Routines', 'Focus'].map(name => <button key={name} type="button" aria-pressed={name === panel} onClick={() => setPanel(name)}>
        {name}{name === 'Routines' && targets.length > 0 && <span> {completed}/{targets.length}</span>}
      </button>)}
    </div>
    {routines.feedback}
    <div className="today-layout" data-panel={panel}>
      <section className="today-work" aria-label="Tasks and routines">
        <div className="today-list">
          {(taskAvailability === 'loading' || taskAvailability === 'offline') && <p role="status" className="today-feedback">{taskAvailability === 'offline' ? 'Reconnect to load your tasks.' : 'Loading your tasks…'}</p>}
          {taskAvailability === 'error' && <p role="alert" className="today-feedback">Tasks could not be loaded. Refresh to try again.</p>}
          {(save.isError || toggle.isError || projectDelete.isError) && <p role="alert" className="today-feedback">That change could not be saved. Try again.</p>}
          {taskAvailability === 'ready' && <DndContext
            sensors={sensors}
            collisionDetection={(args) => args.pointerCoordinates ? pointerWithin(args) : closestCorners(args)}
            onDragStart={(event) => { dragHappened.current = true; setActiveTaskId(String(event.active.id)); }}
            onDragCancel={clearDragSoon}
            onDragEnd={onDragEnd}
          >
            {rows.length === 0 && <ClearInbox finishedWork={finishedWork} deferredWork={deferredWork} />}
            {groups.map(project =>
              <ProjectGroup key={project.id} project={project} today={today} newProject={project.id === createdProject} rows={byProject.get(project.id)!} renderRow={taskRow} busy={busy}
                onDelete={() => {
                  const taskIds = tasks.filter(t => t.projectId === project.id).map(t => t.id);
                  projectDelete.mutate(project.id, { onSuccess: () => {
                    if (createdProject === project.id) setCreatedProject(undefined);
                    remember({ kind: 'project', project, taskIds });
                  } });
                }}/>)}
            <DroppableGroup id={TODAY_QUICK_DROP} ariaLabelledBy="today-quick-tasks">
              <div className="today-group-heading">
                <Inbox size={17} aria-hidden="true" />
                <div><h2 id="today-quick-tasks">Quick tasks</h2><p className="task-list-description">Tasks without a project.</p></div>
                <span>{ungrouped.length}</span>
              </div>
              {ungrouped.map(taskRow)}
              <div className="today-capture"><QuickAdd date={today} listName="Quick tasks" placeholder="Add a quick task…" compact /></div>
            </DroppableGroup>
            {inProgress.length > 0 && <DroppableGroup id={TODAY_PROGRESS_DROP}>
              <div className="today-group-heading"><CircleDot size={17}/><h2>In progress</h2><span>{inProgress.length}</span></div>
              {inProgress.map(taskRow)}
            </DroppableGroup>}
            {snoozed.length > 0 && <details className="quiet-projects">
              <summary>Snoozed ({snoozed.length})</summary>
              <div className="today-group">
                {snoozed.map(task => <div key={task.id} className="today-row snoozed-row">
                  <button className="today-task-title" type="button" onClick={() => setEditing(task)}>
                    <span>{task.title}</span><span className="today-task-note">Returns {new Date(task.snoozedUntil!).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
                  </button>
                  <button className="today-action" type="button" disabled={busy} aria-label={`Bring ${task.title} back now`}
                    onClick={() => save.mutate({ id: task.id, snoozedUntil: null }, {
                      onSuccess: () => setFeedback(prev => prev.filter(f => f.kind !== 'task' || f.task.id !== task.id)),
                    })}>Bring back now</button>
                </div>)}
              </div>
            </details>}
            <DragOverlay dropAnimation={null}>
              {activeTask && <div className="today-drag-overlay"><span>{activeTask.title}</span></div>}
            </DragOverlay>
          </DndContext>}
          {last && <div className="today-undo" role="status">
            <span>{last.kind === 'project' ? `Deleted project “${last.project.name}”` : `${last.action === 'settled' ? 'Settled' : 'Snoozed'} “${last.task.title}”`}</span>
            <button type="button" disabled={busy} onClick={undo}>Undo</button>
            <button type="button" aria-label="Dismiss" onClick={() => setFeedback([])}><X size={15}/></button>
          </div>}
          <QuickRoutines routines={routines}/>
        </div>
        <section className="routine-panel" aria-labelledby="today-routines">
          <div className="routine-heading"><h2 id="today-routines">Routines</h2>
            {!routines.loading && !routines.error && targets.length > 0 && <span role="status">{completed} of {targets.length} done</span>}
            <Link to="/habits">Manage habits <ArrowRight size={14}/></Link>
          </div>
          {routines.error ? <p className="routine-feedback" role="alert">Could not load routines. Refresh to try again.</p>
            : routines.loading ? <p className="routine-feedback" role="status">Loading routines…</p>
            : routines.due.length === 0 ? <p className="routine-feedback">{routines.rest ? 'Rest day. No daily targets.' : 'No routines due today.'} <Link to="/habits/new">Add a habit</Link></p>
            : routines.due.map(habit => {
              const period = cadenceOf(habit) !== 'daily' && cadenceRows([habit], routines.sessions)[0];
              return <HabitCard key={habit.id} habit={habit} routines={routines}
                detail={period ? `${period.done} of ${period.target} this ${cadenceOf(habit) === 'weekly' ? 'week' : 'month'}` : routines.optional(habit) ? 'Optional' : undefined}/>;
            })}
        </section>
      </section>
      <aside className="today-rail" aria-label="Focus and overview">
        <TodayTimer key={focusMode ? locationKey : undefined} initialMode={focusMode} tasks={rows} />
        {agenda.length > 0 && <section className="today-agenda">
          <div className="routine-heading"><h2>Calendar</h2><Link to="/week">Week <ArrowRight size={14}/></Link></div>
          {agenda.map(event => <EventChip key={event.id} event={event}/>)}
        </section>}
      </aside>
    </div>
    {editing && <TaskEditor task={editing} onClose={() => setEditing(null)} />}
  </div>;
}

function ClearInbox({ finishedWork, deferredWork }: { finishedWork: boolean; deferredWork: boolean }) {
  const cleared = finishedWork && !deferredWork;
  const Icon = cleared ? CheckCheck : deferredWork ? Clock3 : Inbox;
  const title = cleared ? 'All caught up' : deferredWork ? 'Nothing due right now' : 'Nothing on your list';
  const detail = cleared ? 'You finished everything on your list. Enjoy the breathing room.'
    : deferredWork ? 'Snoozed tasks will return when they’re due.' : 'You have no open tasks for today.';
  return <div className={`today-clear${cleared ? ' today-clear-done' : ''}`} role="status">
    <span className="today-clear-icon" aria-hidden="true"><Icon size={24} /></span>
    <div><h2>{title}</h2><p>{detail}</p></div>
  </div>;
}
