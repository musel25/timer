import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { QuickAdd } from './QuickAdd';

const { mutate } = vi.hoisted(() => ({ mutate: vi.fn() }));
vi.mock('../../lib/hooks', () => ({ useSaveTask: () => ({ mutate }) }));

describe('QuickAdd', () => {
  it('submits by button and keeps the draft until saving succeeds', () => {
    render(<QuickAdd date={null} />);
    const input = screen.getByRole('textbox', { name: 'Add task without a date' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '  Plan the weekend  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create task without a date' }));
    expect(mutate).toHaveBeenCalledWith({ title: 'Plan the weekend', date: null }, expect.objectContaining({ onSuccess: expect.any(Function) }));
    expect(input.value).toBe('  Plan the weekend  ');
    act(() => mutate.mock.calls.at(-1)![1].onSuccess());
    expect(input.value).toBe('');
  });

  it('uses the destination label when a dated list or project is provided', () => {
    render(<QuickAdd date="2026-12-12" listName="Quick tasks" />);
    const input = screen.getByRole('textbox', { name: 'Add task to Quick tasks' });
    fireEvent.change(input, { target: { value: 'Buy stamps' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create task in Quick tasks' }));
    expect(mutate).toHaveBeenCalledWith({ title: 'Buy stamps', date: '2026-12-12' }, expect.any(Object));
  });
});
