/**
 * Single owner of `document.title`.
 *
 * Features that badge the tab register a count under a key so they do not
 * overwrite each other when they rerender.
 */
const BASE_TITLE = 'Planner';

const counts = new Map<string, number>();

export function setTitleCount(key: string, n: number): void {
  if (n > 0) counts.set(key, n);
  else counts.delete(key);
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  document.title = total > 0 ? `(${total}) ${BASE_TITLE}` : BASE_TITLE;
}

/** Drop a contributor entirely (on unmount). */
export const clearTitleCount = (key: string): void => setTitleCount(key, 0);
