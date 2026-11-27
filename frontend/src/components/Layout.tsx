import { NavLink, Outlet } from 'react-router';
import { APP_NAME } from '../lib/config.ts';
import { ConnectionBanner } from './ConnectionBanner.tsx';
import { LogoMark } from './LogoMark.tsx';
import { SoundToggle } from './SoundToggle.tsx';
import { ThemeToggle } from './ThemeToggle.tsx';

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-lg px-3 py-2 text-sm ${isActive ? 'bg-accent-tint font-semibold text-accent' : 'text-muted hover:text-text'}`;

export function Layout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-4 px-4 sm:gap-8 sm:px-6">
          <NavLink to="/" className="flex items-center gap-2.5 font-display text-xl font-bold">
            <LogoMark />
            {APP_NAME}
          </NavLink>
          <nav className="flex items-center gap-1" aria-label="Main">
            <NavLink to="/" end className={navClass}>
              Live
            </NavLink>
            <NavLink to="/about" className={navClass}>
              About
            </NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <SoundToggle />
            <ThemeToggle />
          </div>
        </div>
      </header>
      <ConnectionBanner />

      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 pt-8 pb-16 sm:px-6">
        <Outlet />
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-[1200px] flex-wrap gap-4 px-4 py-6 text-[13px] text-muted sm:px-6">
          <span>
            Live data via{' '}
            <a
              href="https://lichess.org"
              className="text-accent hover:underline"
              target="_blank"
              rel="noreferrer"
            >
              lichess.org
            </a>
          </span>
          <NavLink to="/about" className="text-accent hover:underline">
            About
          </NavLink>
        </div>
      </footer>
    </div>
  );
}
