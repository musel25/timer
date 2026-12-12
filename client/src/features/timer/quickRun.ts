export const DEFAULT_QUICK_MINUTES = 10;

export function quickRunSpec(minutes: number, label = 'Timer') {
  return {
    type: 'simple' as const,
    label,
    plannedSeconds: minutes * 60,
    config: { totalSeconds: minutes * 60, prepSeconds: 0 },
  };
}
