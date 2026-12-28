import { useState } from 'react';
import { Archive, Pin, Search, Send } from 'lucide-react';
import { useNotes, useProjects, useSaveNote } from '../../lib/hooks';
import { addDaysKey, dateToKey, todayKey } from '../../lib/date';
import type { Note, Project } from '../../lib/types';
import { NoteCard } from './NoteCard';
import { extractTags } from './noteTags';
import { isArchived } from '../../lib/archive';

function dayLabel(ts: number): string {
  const key = dateToKey(new Date(ts));
  const today = todayKey();
  if (key === today) return 'Today';
  if (key === addDaysKey(today, -1)) return 'Yesterday';
  const d = new Date(ts);
  const sameYear = key.slice(0, 4) === today.slice(0, 4);
  return d.toLocaleDateString(undefined, {
    weekday: 'short', month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }),
  });
}

export const Notes = () => <NotesPanel/>;

/** Every note, or only one project's when `project` is given. */
export function NotesPanel({ project, filter }: { project?: Project; filter?: { tag: string | null; change: (tag: string | null) => void } }) {
  const { data: allNotes = [], isLoading, isError } = useNotes();
  const { data: projects = [] } = useProjects();
  const [projectFilter, setProjectFilter] = useState(''); // '' = all, 'none' = no project
  const [notice, setNotice] = useState<string | null>(null);
  const known = new Set(projects.map((p) => p.id));
  const scope = project?.id ?? (projectFilter === 'none' || known.has(projectFilter) ? projectFilter : '');
  const notes = allNotes.filter((n) => !scope || (scope === 'none' ? !known.has(n.projectId ?? '') : n.projectId === scope));
  const save = useSaveNote();
  const [draft, setDraft] = useState('');
  const [localTag, setLocalTag] = useState<string | null>(null);
  const tagFilter = filter ? filter.tag : localTag;
  const setTagFilter = filter?.change ?? setLocalTag;
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'inbox' | 'archive'>('inbox');

  const archivedCount = notes.filter(isArchived).length;
  // Falls back to the inbox on its own once the archive empties out.
  const inArchive = view === 'archive' && archivedCount > 0;
  const scoped = notes.filter((n) => isArchived(n) === inArchive);

  function submit() {
    const t = draft.trim();
    if (!t || save.isPending) return;
    // A note written while a project is filtered belongs to that project.
    const projectId = scope && scope !== 'none' ? scope : null;
    save.mutate({ text: t, tags: extractTags(t), ...(projectId ? { projectId } : {}) }, {
      onSuccess: () => setDraft((current) => current.trim() === t ? '' : current),
    });
  }

  // Tags, counts and search all scope to the view you're in — an archived note
  // contributes nothing to the inbox, which is the point of archiving it.
  const tagCounts = (() => {
    const m = new Map<string, number>();
    for (const n of notes) {
      if (isArchived(n) !== inArchive) continue;
      for (const t of n.tags) m.set(t, (m.get(t) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  })();

  const q = query.trim().toLowerCase();
  const filtered = scoped.filter(
    (n) => (!tagFilter || n.tags.includes(tagFilter)) && (!q || n.text.toLowerCase().includes(q)),
  );
  const pinned = filtered.filter((n) => n.pinned);

  // Server returns newest first; walk the unpinned rest into consecutive day groups.
  const dayGroups: { label: string; notes: Note[] }[] = [];
  for (const n of filtered.filter((n) => !n.pinned)) {
    const label = dayLabel(n.createdAt);
    const last = dayGroups[dayGroups.length - 1];
    if (last?.label === label) last.notes.push(n);
    else dayGroups.push({ label, notes: [n] });
  }

  const card = (n: Note) => <NoteCard key={n.id} note={n} projects={projects} showProject={!project}
    onTagClick={setTagFilter} onNotice={setNotice}/>;
  const filtering = scope !== (project?.id ?? '') || tagFilter !== null || q !== '';

  return (
    <div className={project ? 'space-y-5' : 'mx-auto max-w-3xl space-y-6'}>
      {!project && <header className="hero">
        <h1 className="page-title">{inArchive ? 'Archive' : 'Notes'}</h1>
        <div className="mt-1 text-sm text-slate-300">
          {inArchive
            ? `${scoped.length} note${scoped.length === 1 ? '' : 's'} kept out of the way`
            : scoped.length > 0
              ? `${scoped.length} note${scoped.length === 1 ? '' : 's'}${tagCounts.length > 0 ? ` · ${tagCounts.length} tag${tagCounts.length === 1 ? '' : 's'}` : ''}`
              : 'Capture ideas before they slip away'}
        </div>
      </header>}

      {/* The archive is read-and-restore only — a new note always lands in the inbox. */}
      {!inArchive && (
        <form
          onSubmit={(e) => { e.preventDefault(); submit(); }}
          className="flex items-end gap-2 rounded-[20px] border border-dashed border-ink-600 px-4 py-3 transition focus-within:border-accent/70"
        >
          <textarea
            className="max-h-48 w-full resize-none bg-transparent text-sm leading-relaxed outline-none placeholder:text-slate-500"
            aria-label={project ? `Add note to ${project.name}` : 'New note'}
            placeholder={project ? `Add a note to ${project.name}…` : "What's on your mind? Use #tags to organize — e.g. drink water after coffee #habits"}
            rows={draft.includes('\n') ? 3 : 1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
            }}
          />
          <button
            type="submit"
            className="btn-accent shrink-0 px-3 py-2"
            disabled={!draft.trim() || save.isPending}
            title="Save note (Enter)"
            aria-label="Save note"
          >
            <Send size={15} />
          </button>
        </form>
      )}

      {save.isError && <p role="alert" className="text-sm text-rose-400">Could not save the note. Your text is still here.</p>}
      {notice && <p role="status" className="text-sm text-slate-300">{notice}</p>}

      {!project && projects.length > 0 && (
        <select
          className="input w-auto max-w-full py-1.5 text-sm"
          aria-label="Filter notes by project"
          value={scope}
          onChange={(e) => { setProjectFilter(e.target.value); setTagFilter(null); }}
        >
          <option value="">All projects</option>
          <option value="none">No project</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.emoji ? `${p.emoji} ` : ''}{p.name}</option>)}
        </select>
      )}

      {(tagFilter || tagCounts.length > 0 || archivedCount > 0 || notes.length > 3) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {(tagFilter || tagCounts.length > 0) && (
            <>
              <button
                className={`chip min-w-0 px-2.5 py-1 text-xs ${tagFilter === null ? 'chip-active' : ''}`}
                onClick={() => setTagFilter(null)}
              >
                All
              </button>
              {tagCounts.map(([tag, count]) => (
                <button
                  key={tag}
                  className={`chip min-w-0 px-2.5 py-1 text-xs ${tagFilter === tag ? 'chip-active' : ''}`}
                  onClick={() => setTagFilter(tagFilter === tag ? null : tag)}
                >
                  #{tag} <span className="ml-1 opacity-60">{count}</span>
                </button>
              ))}
            </>
          )}
          {/* Archive toggle + search travel together on the right edge. */}
          <div className="ml-auto flex items-center gap-1.5">
            {archivedCount > 0 && (
              <button
                className={`chip min-w-0 gap-1 px-2.5 py-1 text-xs ${inArchive ? 'chip-active' : ''}`}
                title={inArchive ? 'Back to the inbox' : 'Show archived notes'}
                // Tags differ between the two lists, so a carried-over filter would
                // match nothing; the search term is worth keeping.
                onClick={() => { setView(inArchive ? 'inbox' : 'archive'); setTagFilter(null); }}
              >
                <Archive size={12} /> Archived <span className="opacity-60">{archivedCount}</span>
              </button>
            )}
            <label className="flex min-w-[8rem] items-center gap-1.5 rounded-lg border border-ink-600 px-2.5 py-1.5 transition focus-within:border-accent/70">
              <Search size={13} className="shrink-0 text-slate-500" />
              <input
                className="w-full min-w-0 bg-transparent text-xs outline-none placeholder:text-slate-500"
                placeholder="Search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          </div>
        </div>
      )}

      {pinned.length > 0 && (
        <section>
          <h2 className="label mb-2 flex items-center gap-1.5"><Pin size={12} /> Pinned</h2>
          <div className="space-y-2">
            {pinned.map(card)}
          </div>
        </section>
      )}

      {dayGroups.map((g) => (
        <section key={g.label}>
          <h2 className="label mb-2">{g.label}</h2>
          <div className="space-y-2">
            {g.notes.map(card)}
          </div>
        </section>
      ))}

      {isError && allNotes.length === 0 && <p role="alert">Could not load notes. Refresh to try again.</p>}
      {!isLoading && !isError && filtered.length === 0 && (
        <p className="py-8 text-center text-slate-500">
          {filtering
            ? 'No notes match this filter.'
            : inArchive
              ? 'Nothing archived.'
              : 'No notes yet — jot down your first thought above.'}
        </p>
      )}
    </div>
  );
}
