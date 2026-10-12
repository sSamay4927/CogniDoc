import React from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext.js';
import { Database, Upload, MessageSquare, LogOut, Terminal } from 'lucide-react';

/**
 * The Master Layout Component for the authenticated application.
 * 
 * Design Philosophy: "Technical Industrial"
 * We intentionally avoid the soft, rounded, pastel aesthetics common in modern SaaS.
 * Instead, this UI is designed to feel like an internal developer tool or a high-end
 * terminal interface. We rely heavily on monospace typography, sharp borders, and 
 * high-contrast CSS variables defined in `index.css`.
 * 
 * Layout Structure:
 * - A fixed 240px left sidebar for global navigation.
 * - A flexible, scrolling main content area (`<Outlet />`) that injects the current route.
 */
export const AppLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const location = useLocation();

  // Define the core navigation links and their associated Lucide icons
  const navItems = [
    { path: '/', label: 'DASHBOARD', icon: Database },
    { path: '/upload', label: 'UPLOAD', icon: Upload },
    { path: '/query', label: 'ASK.DOCS', icon: MessageSquare },
  ];

  return (
    <div style={{ display: 'flex', height: '100vh', width: '100vw', overflow: 'hidden' }}>
      
      {/* ── Sidebar: Technical File Explorer Style ── */}
      <aside style={{ 
        width: '240px', 
        backgroundColor: 'var(--bg-base)', 
        borderRight: '1px solid var(--border-color)',
        display: 'flex',
        flexDirection: 'column'
      }}>
        {/* App Branding / Header */}
        <div style={{ padding: 'var(--space-6)', borderBottom: '1px solid var(--border-color)' }}>
          <h1 className="text-display" style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1.125rem' }}>
            <Terminal size={18} className="text-accent" />
            DOC.INTEL
          </h1>
          <div className="text-mono text-muted" style={{ fontSize: '10px', marginTop: '4px' }}>
            v1.0.0-beta // ADAPTIVE
          </div>
        </div>

        {/* Global Navigation Links */}
        <nav style={{ flex: 1, padding: 'var(--space-4) 0' }}>
          <ul style={{ listStyle: 'none' }}>
            {navItems.map(item => {
              // Active state detection: Highlights the link if the current URL matches or is a sub-route
              const isActive = location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(item.path));
              return (
                <li key={item.path}>
                  <Link 
                    to={item.path}
                    className="text-mono"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      padding: '10px var(--space-6)',
                      fontSize: '0.85rem',
                      color: isActive ? 'var(--text-primary)' : 'var(--text-muted)',
                      borderLeft: isActive ? '2px solid var(--accent-primary)' : '2px solid transparent',
                      backgroundColor: isActive ? 'var(--bg-surface)' : 'transparent',
                    }}
                  >
                    <item.icon size={16} />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* User Session Footer */}
        <div style={{ padding: 'var(--space-4)', borderTop: '1px solid var(--border-color)' }}>
          <div className="text-mono text-secondary" style={{ fontSize: '0.75rem', marginBottom: '12px', wordBreak: 'break-all' }}>
            USR: {user?.email}
          </div>
          <button 
            onClick={logout}
            className="text-mono text-muted"
            style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.75rem' }}
          >
            <LogOut size={14} />
            END_SESSION
          </button>
        </div>
      </aside>

      {/* ── Main Content Area ── */}
      {/* 
        This is where React Router injects the child components (e.g. Dashboard, Query).
        It manages its own independent scrollbar so the sidebar remains fixed. 
      */}
      <main style={{ flex: 1, backgroundColor: 'var(--bg-surface)', overflowY: 'auto' }}>
        <Outlet />
      </main>

    </div>
  );
};
