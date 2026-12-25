import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useSaveTask } from '../../lib/hooks';

/** Title input that creates a task with the given date (null = unscheduled).
 *  `compact` is used in tight spaces like the week board's day columns. */
export function QuickAdd({
  date,
  placeholder = 'Add a task…',
  compact = false,
  projectId,
  sectionId,
  projectName,
  listName,
  onDismiss,
}: {
  date: string | null;
  placeholder?: string;
  compact?: boolean;
  projectId?: string | null;
  sectionId?: string | null;
  projectName?: string;
  listName?: string;
  onDismiss?: () => void;
}) {
  const [title, setTitle] = useState('');
  const save = useSaveTask();
  const destination = projectName ?? listName;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const t = title.trim();
    if (!t || save.isPending) return;
    save.mutate({ title: t, date, ...(projectId ? { projectId } : {}), ...(sectionId ? { sectionId } : {}) }, { onSuccess: () => setTitle((current) => current.trim() === t ? '' : current) });
  }

  return (
    <form
      onSubmit={submit}
      className={`quick-add flex items-center rounded-lg border border-dashed border-ink-600 transition focus-within:border-accent/70 ${
        compact ? 'gap-1.5 px-2 py-1.5' : 'gap-2 px-3 py-2'
      }`}
    >

      <input
        className="w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-slate-500"
        aria-label={destination ? `Add task to ${destination}` : date ? `Add task for ${date}` : 'Add task without a date'}
        autoFocus={!!onDismiss}
        onKeyDown={(e) => { if (e.key === 'Escape') onDismiss?.(); }}
        placeholder={placeholder}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <button type="submit" aria-label={destination ? `Create task in ${destination}` : date ? `Create task for ${date}` : 'Create task without a date'} disabled={!title.trim() || save.isPending} className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-ink-700 hover:text-accent disabled:opacity-30"><Plus size={16} /></button>
      {save.isError && <span role="alert" className="text-xs text-rose-400">Could not save</span>}
    </form>
  );
}
