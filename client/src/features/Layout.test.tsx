import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Layout } from './Layout';

function renderApp() {
  return render(<MemoryRouter initialEntries={['/week']}><Routes><Route element={<Layout />}>
    <Route path="/today" element={<div>today page</div>} />
    <Route path="/week" element={<div>week page</div>} />
    <Route path="/projects" element={<div>projects page</div>} />
    <Route path="/habits" element={<div>habits page</div>} />
    <Route path="/timer" element={<div>timer page</div>} />
    <Route path="/notes" element={<div>notes page</div>} />
    <Route path="/settings" element={<div>settings page</div>} />
  </Route></Routes></MemoryRouter>);
}

describe('top navigation', () => {
  it('keeps daily tools in the top bar and secondary tools out of it', () => {
    renderApp();
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(nav.querySelector('a[href="/today"]')).toBeTruthy();
    expect(nav.querySelector('a[href="/week"]')).toBeTruthy();
    expect(nav.querySelector('a[href="/stats"], a[href="/settings/progress"], a[href="/grind/"]')).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'Settings' }));
    expect(screen.getByText('settings page')).toBeDefined();
    expect(nav.querySelector('a[href="/desktops"], a[href="/habits"]')).toBeNull();
  });

  it('maps number shortcuts to visible tab order and ignores typing', () => {
    renderApp();
    fireEvent.keyDown(window, { key: '1' });
    expect(screen.getByText('today page')).toBeDefined();
    fireEvent.keyDown(window, { key: '3' });
    expect(screen.getByText('projects page')).toBeDefined();
    fireEvent.keyDown(window, { key: '4' });
    expect(screen.getByText('timer page')).toBeDefined();
    const input = document.createElement('input');
    document.body.append(input);
    fireEvent.keyDown(input, { key: '2' });
    expect(screen.getByText('timer page')).toBeDefined();
    input.remove();
  });

  it('ignores shortcuts while a dialog is open', () => {
    renderApp();
    const overlay = document.createElement('div');
    overlay.dataset.modal = '';
    document.body.append(overlay);
    fireEvent.keyDown(window, { key: '1' });
    expect(screen.getByText('week page')).toBeDefined();
    overlay.remove();
  });
});
