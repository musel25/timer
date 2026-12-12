import { useEffect } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { CalendarDays, CheckCheck, Timer, Repeat, BarChart3, StickyNote, Settings, Bot, Code2, type LucideIcon } from 'lucide-react';
import { isTypingTarget } from '../lib/dom';
import { useAgentsOptional } from './agents/AgentsContext';
import { askingCount } from './agents/sessionView';
import { CC_DASH_ENABLED } from './agents/enabled';
import { Brand } from '../components/Brand';
import { RouteContent } from './RouteContent';

const tabs: { to: string; label: string; icon: LucideIcon }[] = [
  { to: '/today', label: 'Today', icon: CheckCheck },
  { to: '/week', label: 'Week', icon: CalendarDays },
  { to: '/stats', label: 'Progress', icon: BarChart3 },
  { to: '/habits', label: 'Habits', icon: Repeat },
  { to: '/timer', label: 'Timer', icon: Timer },
  { to: '/notes', label: 'Notes', icon: StickyNote },
  { to: '/settings', label: 'Settings', icon: Settings },
  ...(CC_DASH_ENABLED ? [{ to: '/agents', label: 'Agents', icon: Bot }] : []),
];

export function Layout() {
  const navigate = useNavigate();
  const agents = useAgentsOptional();
  const waiting = agents ? askingCount(agents.cards) : 0;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || !/^[1-8]$/.test(event.key)) return;
      if (isTypingTarget(event.target) || document.querySelector('[data-modal]')) return;
      const tab = tabs[Number(event.key) - 1];
      if (!tab) return;
      event.preventDefault();
      navigate(tab.to);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  return <div className="app-shell app-shell-top">
    <header className="app-topbar">
      <NavLink to="/today" aria-label="Planner home" className="topbar-brand"><Brand /></NavLink>
      <nav className="topbar-nav" aria-label="Main navigation">
        {tabs.map((tab) => <NavLink key={tab.to} to={tab.to} className={({ isActive }) => `topbar-link${isActive ? ' is-active' : ''}`}>
          <tab.icon size={16} strokeWidth={1.8} /><span>{tab.label}</span>
          {tab.to === '/agents' && waiting > 0 && <span className="topbar-badge">{waiting}</span>}
        </NavLink>)}
        <a href="/grind/" className="topbar-link"><Code2 size={16} strokeWidth={1.8} /><span>Grind Recall</span></a>
      </nav>
    </header>
    <main className="app-main"><div className="app-content"><RouteContent><Outlet /></RouteContent></div></main>
  </div>;
}
