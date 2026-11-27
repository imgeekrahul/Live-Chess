import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { LogoMark } from '../../components/LogoMark.tsx';
import { adminApi } from '../../features/admin/adminApi.ts';
import { ApiRequestError } from '../../lib/api.ts';
import { APP_NAME } from '../../lib/config.ts';

export function AdminLoginPage() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const next = params.get('next')?.startsWith('/admin') ? params.get('next')! : '/admin';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await adminApi.login(password);
      await qc.invalidateQueries({ queryKey: ['admin'] });
      void navigate(next, { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiRequestError
          ? err.status === 401
            ? 'Wrong password.'
            : err.status === 429
              ? 'Too many attempts. Wait 15 minutes and try again.'
              : err.status === 503
                ? 'Admin is turned off on the server.'
                : err.message
          : 'Can’t reach the server.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg p-4">
      <title>{`Sign in · Admin · ${APP_NAME}`}</title>
      <form
        onSubmit={(e) => void submit(e)}
        className="flex w-full max-w-sm flex-col gap-5 rounded-[14px] border border-border bg-surface p-7"
      >
        <div className="flex items-center gap-2.5">
          <LogoMark />
          <span className="font-display text-lg font-bold">{APP_NAME}</span>
          <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-muted">
            ADMIN
          </span>
        </div>
        <h1 className="font-display text-2xl font-bold">Sign in</h1>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="password" className="text-sm font-semibold">
            Admin password
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={!!error}
            aria-describedby={error ? 'login-error' : undefined}
            className="min-h-11 rounded-[10px] border border-[#c9ced6] bg-surface px-3 dark:border-border"
          />
          {error && (
            <p id="login-error" role="alert" className="text-sm text-live-text">
              {error}
            </p>
          )}
        </div>
        <button
          type="submit"
          disabled={busy || password === ''}
          className="min-h-11 rounded-[10px] bg-accent font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60"
        >
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}
