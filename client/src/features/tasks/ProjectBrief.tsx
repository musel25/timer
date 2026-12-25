import { useEffect, useRef, useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { useSaveProject } from '../../lib/hooks';
import type { Project } from '../../lib/types';

const AUTOSAVE_MS = 800;

/** Turn web addresses into links. Closing punctuation belongs to the sentence. */
function withLinks(text: string) {
  return text.split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]'])/g).map((part, index) => index % 2
    ? <a key={index} href={part} target="_blank" rel="noreferrer">{part}</a> : part);
}

/** One free-text area per project. It saves by itself while you type. */
export function ProjectBrief({ project }: { project: Project }) {
  const saved = project.brief ?? '';
  const save = useSaveProject();
  const [editing, setEditing] = useState(false);
  // null = nothing unsaved, so the text follows the server.
  const [draft, setDraft] = useState<string | null>(null);
  const sent = useRef(saved);
  const text = draft ?? saved;

  function flush() {
    if (draft === null) return;
    if (draft === sent.current) {
      // Typed back to what is stored: nothing left to save.
      if (!save.isPending) setDraft(null);
      return;
    }
    const value = draft;
    sent.current = value;
    save.mutate({ id: project.id, brief: value.trim() ? value : null }, {
      onSuccess: () => setDraft((current) => current === value ? null : current),
      onError: () => { sent.current = saved; },
    });
  }
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => { if (draft === null) sent.current = saved; }, [draft, saved]);
  useEffect(() => {
    if (draft === null) return;
    const timer = window.setTimeout(() => flushRef.current(), AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [draft]);
  // Leaving the project, or the app on a phone, must not lose the last words.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flushRef.current(); };
    document.addEventListener('visibilitychange', onHide);
    return () => { document.removeEventListener('visibilitychange', onHide); flushRef.current(); };
  }, []);

  if (!editing && !text.trim()) return <button className="project-add" onClick={() => setEditing(true)}><Plus size={15}/>Add a brief</button>;
  return <div className="project-brief">
    {editing ? <textarea autoFocus aria-label="Project brief" maxLength={20_000} value={text}
      rows={Math.min(16, Math.max(3, text.split('\n').length + 1))}
      placeholder="Goal, links, where things stand…"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => { flush(); setEditing(false); }}
      onKeyDown={(event) => { if (event.key === 'Escape') event.currentTarget.blur(); }}/>
      : <><p>{withLinks(text)}</p>
        <button aria-label="Edit brief" title="Edit brief" onClick={() => setEditing(true)}><Pencil size={15}/></button></>}
    {save.isError && draft !== null
      ? <small role="alert">Could not save the brief. <button onClick={flush}>Try again</button></small>
      : draft !== null && <small role="status">Saving…</small>}
  </div>;
}
