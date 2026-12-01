import { useState } from 'react';
import { Logo } from '@/components/Logo';
import type { View } from '@/lib/DataContext';

interface HeaderProps {
  view: View;
  onNavigate: (view: View) => void;
}

const navItems: { id: View; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'team', label: 'Team' },
  { id: 'directory', label: 'Directory' },
];

export function Header({ view, onNavigate }: HeaderProps) {
  const [open, setOpen] = useState(false);

  const linkClass = (id: View) =>
    `text-sm transition-colors ${
      view === id
        ? 'text-red-600 font-semibold'
        : 'text-neutral-500 hover:text-orange-600'
    }`;

  return (
    <header className="sticky top-0 z-50 bg-white/80 backdrop-blur-lg border-b border-amber-100">
      <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
        <button onClick={() => onNavigate('home')}>
          <Logo size="sm" />
        </button>

        <nav className="hidden md:flex items-center gap-8">
          {navItems.map(({ id, label }) => (
            <button key={id} onClick={() => onNavigate(id)} className={linkClass(id)}>
              {label}
            </button>
          ))}
        </nav>

        <button
          className="md:hidden px-3 py-1.5 rounded-lg text-sm font-semibold text-white"
          style={{ background: 'linear-gradient(135deg, #F97316, #DC2626)' }}
          onClick={() => setOpen(!open)}
          aria-label="Toggle menu"
        >
          {open ? 'Close' : 'Menu'}
        </button>
      </div>

      {open && (
        <nav className="md:hidden border-t border-neutral-200 bg-white px-6 py-4 space-y-4">
          {navItems.map(({ id, label }) => (
            <button
              key={id}
              onClick={() => {
                onNavigate(id);
                setOpen(false);
              }}
              className={`block text-sm ${view === id ? 'text-red-600 font-semibold' : 'text-neutral-500'}`}
            >
              {label}
            </button>
          ))}
        </nav>
      )}
    </header>
  );
}
