import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import { Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router';
import { LogoMark } from '../../components/LogoMark.tsx';
import { adminApi, isUnauthorized } from '../../features/admin/adminApi.ts';
import { useAdminMatches } from '../../features/admin/useAdmin.ts';
import { APP_NAME } from '../../lib/config.ts';
import { AdminLoginPage } from './AdminLoginPage.tsx';
import { AdminMatchesPage } from './AdminMatchesPage.tsx';
import { AdminMatchPage } from './AdminMatchPage.tsx';

/**
 * The admin area (KB 16 A1/A2), loaded as its own chunk so viewers never download it.
 * Mounted at `/admin/*` with its own routes and layout.
 */
export default function AdminApp() {
  return (
    <Routes>
      <Route path="login" element={<AdminLoginPage />} />
      <Route element={<AdminLayout />}>
        <Route index element={<AdminMatchesPage />} />
        <Route path="matches/:matchId" element={<AdminMatchPage />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
    </Routes>
  );
}

function AdminLayout() {
  const location = useLocation();
  const session = useQuery({
    queryKey: ['admin', 'session'],
    queryFn: ({ signal }) => adminApi.session(signal),
    retry: false,
    staleTime: 60_000,
  });

  if (session.isPending) return <div className="min-h-dvh bg-bg" aria-busy="true" />;
  if (session.error) {
    if (isUnauthorized(session.error)) {
      return <Navigate to={`/admin/login?next=${encodeURIComponent(location.pathname)}`} replace />;
    }
    const disabled = (session.error as { code?: string }).code === 'ADMIN_DISABLED';
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg p-6 text-center">
        <div className="max-w-md">
          <h1 className="font-display text-2xl font-bold">
            {disabled ? 'Admin is turned off' : 'Can’t reach the server'}
          </h1>
          <p className="mt-2 text-muted">
            {disabled
              ? 'Set ADMIN_PASSWORD and ADMIN_SESSION_SECRET for the backend to enable it.'
              : 'Check that the backend is running, then reload.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-wrap bg-bg">
      <title>{`Admin · ${APP_NAME}`}</title>
      <Sidebar />
      <main className="min-w-0 flex-[999_1_640px] p-5 sm:p-8">
        <Outlet />
      </main>
    </div>
  );
}

function Sidebar() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data, dataUpdatedAt } = useAdminMatches();
  const worker = data?.worker;
  // Fresh if the worker's heartbeat was recent when we fetched it (it writes every 30 s).
  const online = !!worker && dataUpdatedAt - Date.parse(worker.at) < 90_000;
  const link = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-2.5 ${isActive ? 'bg-[#2a3038] font-semibold text-white' : 'text-[#c9ced6] hover:text-white'}`;

  const logout = async () => {
    await adminApi.logout().catch(() => {});
    qc.removeQueries({ queryKey: ['admin'] });
    void navigate('/admin/login', { replace: true });
  };

  return (
    <aside className="flex max-w-full flex-[1_1_240px] flex-col gap-6 bg-[#101418] px-4 py-5 text-[#e7eaee]">
      <div className="flex items-center gap-2.5 px-2">
        <LogoMark inverted />
        <span className="font-display text-lg font-bold text-white">{APP_NAME}</span>
        <span className="ml-auto rounded-md bg-[#2a3038] px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-[#c9ced6]">
          ADMIN
        </span>
      </div>
      <nav aria-label="Admin" className="flex flex-col gap-1">
        <NavLink to="/admin" end className={link}>
          Live matches
        </NavLink>
        <a href="/" className="rounded-lg px-3 py-2.5 text-[#c9ced6] hover:text-white">
          View site
        </a>
      </nav>
      <div className="mt-auto flex flex-col gap-3">
        <div className="flex flex-col gap-1.5 rounded-[10px] bg-[#1b2027] p-3 text-[13px] text-[#c9ced6]">
          <span className="flex items-center gap-2 font-semibold text-white">
            <span
              className={`size-2 rounded-full ${online ? 'bg-[#3dd68c]' : 'bg-[#ff6b5e]'}`}
              aria-hidden
            />
            {online ? 'Worker online' : 'Worker not reporting'}
          </span>
          {worker && (
            <span>
              Lichess: {worker.openStreams} of {worker.maxStreams} streams open
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-[#c9ced6] hover:text-white"
        >
          <LogOut size={16} aria-hidden /> Sign out
        </button>
      </div>
    </aside>
  );
}
