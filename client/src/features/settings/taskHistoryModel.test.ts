import { describe, expect, it } from 'vitest';
import { restoreToToday } from './taskHistoryModel';

describe('restore settled task', () => {
  it('clears scheduling and snooze so the task returns to Today', () => {
    expect(restoreToToday('task-1', '2026-12-12')).toEqual({
      id: 'task-1', done: false, date: '2026-12-12',
      status: 'ready', snoozedUntil: null, archivedAt: null, hiddenOn: null,
    });
  });
});
