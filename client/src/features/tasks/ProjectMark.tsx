import { Folder } from 'lucide-react';
import { CATEGORY_COLORS, solid, tint } from '../../lib/palette';
import type { Project } from '../../lib/types';

/** A project's emoji, or a folder in its color. `small` sits inline before the
 *  name and shows nothing until the project has an emoji or color. */
export function ProjectMark({ project, small = false }: { project: Pick<Project, 'emoji' | 'color'>; small?: boolean }) {
  const rgb = CATEGORY_COLORS.find((color) => color.name === project.color)?.rgb;
  if (small) {
    if (project.emoji) return <span className="project-dot" aria-hidden="true">{project.emoji}</span>;
    return rgb ? <span className="project-dot is-color" aria-hidden="true" style={{ background: solid(rgb) }}/> : null;
  }
  return <span className="project-mark" aria-hidden="true" style={rgb ? { color: solid(rgb), background: tint(rgb, .14) } : undefined}>
    {project.emoji || <Folder size={17}/>}
  </span>;
}
