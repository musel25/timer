import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, RotateCcw, Search } from 'lucide-react';
import { useSaveTask, useTasks } from '../../lib/hooks';
import type { Task } from '../../lib/types';
import { todayKey } from '../../lib/date';
import { TaskEditor } from '../tasks/TaskEditor';
import { restoreToToday } from './taskHistoryModel';

export function TaskHistory() {
  const { data: tasks = [], isLoading, isError } = useTasks();
  const restore = useSaveTask();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Task | null>(null);
  const settled = tasks.filter((task) => task.done && `${task.title} ${task.notes ?? ''}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
    .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));

  return <div className="mx-auto max-w-2xl space-y-5">
    <Link className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-100" to="/settings"><ArrowLeft size={14} /> Settings</Link>
    <header><h1 className="page-title">Settled tasks</h1><p className="mt-2 text-sm text-slate-400">Search what you finished, or return a task to Today.</p></header>
    <label className="flex items-center gap-2 rounded-lg border border-ink-600 bg-ink-800 px-3"><Search size={16} className="text-slate-400" /><input className="min-h-10 w-full bg-transparent text-sm outline-none" aria-label="Search settled tasks" placeholder="Search settled tasks" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
    {isLoading && <p role="status" className="text-sm text-slate-400">Loading history…</p>}
    {isError && <p role="alert" className="text-sm text-rose-400">History could not be loaded. Refresh to try again.</p>}
    {!isLoading && !isError && <div className="overflow-hidden rounded-xl border border-ink-600 bg-ink-800">
      {settled.length === 0 && <p className="p-5 text-sm text-slate-400">{query ? 'No settled tasks match your search.' : 'Settled tasks will appear here.'}</p>}
      {settled.map((task) => <div key={task.id} className="flex items-center gap-3 border-b border-ink-600 px-4 py-3 last:border-b-0">
        <button className="min-w-0 flex-1 truncate text-left text-sm" onClick={() => setEditing(task)}>{task.title}</button>
        <time className="shrink-0 text-xs text-slate-400" dateTime={task.completedAt ? new Date(task.completedAt).toISOString() : undefined}>{task.completedAt ? new Date(task.completedAt).toLocaleDateString() : '—'}</time>
        <button className="rounded-md p-1.5 text-slate-400 hover:bg-ink-700 hover:text-slate-100" aria-label={`Restore ${task.title}`} disabled={restore.isPending} onClick={() => restore.mutate(restoreToToday(task.id, todayKey()))}><RotateCcw size={15} /></button>
      </div>)}
    </div>}
    {restore.isError && <p role="alert" className="text-sm text-rose-400">Could not restore that task. Try again.</p>}
    {editing && <TaskEditor task={editing} onClose={() => setEditing(null)} />}
  </div>;
}
