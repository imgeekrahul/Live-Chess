import { NavLink, Outlet } from 'react-router';
import { APP_NAME } from '../lib/config.ts';
import { ConnectionBanner } from './ConnectionBanner.tsx';
import { SoundToggle } from './SoundToggle.tsx';
import { ThemeToggle } from './ThemeToggle.tsx';

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-1.5 text-sm ${isActive ? 'text-text font-medium' : 'text-muted hover:text-text'}`;

export function Layout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
          <NavLink to="/" className="font-semibold tracking-tight">
            {APP_NAME}
          </NavLink>
          <nav className="flex items-center gap-1" aria-label="Main">
            <NavLink to="/" end className={navClass}>
              Live
            </NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <SoundToggle />
            <ThemeToggle />
          </div>
        </div>
      </header>
      <ConnectionBanner />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        <Outlet />
      </main>

      <footer className="border-t border-border text-xs text-muted">
        <div className="mx-auto flex max-w-6xl flex-wrap gap-x-4 gap-y-1 px-4 py-4">
          <span>
            Live data via{' '}
            <a
              href="https://lichess.org"
              className="underline hover:text-text"
              target="_blank"
              rel="noreferrer"
            >
              lichess.org
            </a>
          </span>
          <NavLink to="/about" className="underline hover:text-text">
            About
          </NavLink>
        </div>
      </footer>
    </div>
  );
}
