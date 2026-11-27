import type { AdminMatch, MatchCategory } from '@chess/shared';
import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Breadcrumb } from '../../components/Breadcrumb.tsx';
import { LiveBadge } from '../../components/LiveBadge.tsx';
import { Switch } from '../../components/Switch.tsx';
import { diffForm, formFrom, orderError, type MatchForm } from '../../features/admin/adminView.ts';
import { useAdminMatches, usePatchMatch } from '../../features/admin/useAdmin.ts';
import { CATEGORY_LABEL } from '../../features/matches/matchList.ts';
import { adminApi } from '../../features/admin/adminApi.ts';

const CATEGORIES: MatchCategory[] = ['elite', 'open', 'team', 'youth', 'online'];

/** A2 (KB 16): how a match appears, and which of its boards are shown/featured. */
export function AdminMatchPage() {
  const { matchId = '' } = useParams();
  const { data, isPending } = useAdminMatches();
  const row = data?.matches.find((m) => m.entry.id === matchId);

  if (isPending) return <p className="text-muted">Loading…</p>;
  if (!row) {
    return (
      <div className="flex flex-col gap-4">
        <Breadcrumb items={[{ label: 'Live matches', to: '/admin' }, { label: 'Not found' }]} />
        <p className="text-muted">This match isn’t listed by Lichess any more.</p>
      </div>
    );
  }
  // Re-mount the form when the saved settings change, so it starts from what's stored.
  return <MatchSettingsForm key={JSON.stringify(row.settings)} row={row} />;
}

function MatchSettingsForm({ row }: { row: AdminMatch }) {
  const [form, setForm] = useState<MatchForm>(() => formFrom(row));
  const patch = usePatchMatch();
  const navigate = useNavigate();
  const set = <K extends keyof MatchForm>(k: K, v: MatchForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const round = useQuery({
    queryKey: ['admin', 'round', row.entry.round.id],
    queryFn: ({ signal }) => adminApi.round(row.entry.round.id, signal),
    retry: false,
  });
  // Every board, hidden ones included (admin endpoint).
  const boards = round.data?.games ?? [];
  const hiddenSet = new Set(form.hiddenBoards);
  const changes = diffForm(row, form);
  const dirty = Object.keys(changes).length > 0;
  const badOrder = orderError(form.order);

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (badOrder || !dirty) return;
    patch.mutate(
      { matchId: row.entry.id, patch: changes },
      { onSuccess: () => void navigate('/admin') },
    );
  };

  const toggleBoard = (board: number, visible: boolean) =>
    set(
      'hiddenBoards',
      visible ? form.hiddenBoards.filter((b) => b !== board) : [...form.hiddenBoards, board],
    );

  const shownCount = boards.filter((b) => b.board === undefined || !hiddenSet.has(b.board)).length;
  const name = form.displayName.trim() || row.entry.name;

  return (
    <form onSubmit={save} className="flex flex-col gap-6">
      <Breadcrumb items={[{ label: 'Live matches', to: '/admin' }, { label: row.entry.name }]} />

      <div className="flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-[999_1_360px]">
          <h1 className="font-display text-[28px] font-bold">{row.entry.name}</h1>
          <p className="mt-1.5 text-muted">
            {row.entry.source === 'lichess-tv' ? 'Lichess TV' : 'Lichess broadcast'} ·{' '}
            {row.entry.round.name} · {row.entry.round.ongoing ? 'live' : 'not live'} ·{' '}
            {row.boards ?? 'no'} boards
          </p>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-2.5">
          <span id="site-label" className="font-semibold">
            Show on site
          </span>
          <Switch
            checked={form.visible}
            onChange={(v) => set('visible', v)}
            labelledBy="site-label"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <section
          aria-labelledby="details-h"
          className="flex min-w-0 flex-[1_1_360px] flex-col gap-4.5 rounded-[14px] border border-border bg-surface p-6"
        >
          <h2 id="details-h" className="font-display text-[19px] font-semibold">
            How it appears on the site
          </h2>
          <Field id="name" label="Display name" hint="Leave empty to use the name from Lichess.">
            <input
              id="name"
              type="text"
              maxLength={200}
              value={form.displayName}
              placeholder={row.entry.name}
              onChange={(e) => set('displayName', e.target.value)}
              aria-describedby="name-hint"
              className="min-h-11 rounded-[10px] border border-[#c9ced6] bg-surface px-3 dark:border-border"
            />
          </Field>
          <Field id="category" label="Category">
            <select
              id="category"
              value={form.category}
              onChange={(e) => set('category', e.target.value as MatchCategory)}
              className="min-h-11 rounded-[10px] border border-[#c9ced6] bg-surface px-3 dark:border-border"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c]}
                </option>
              ))}
            </select>
          </Field>
          <Field
            id="order"
            label="Position in the list"
            hint="1 = first. Empty = automatic (featured, then live, then tier)."
            error={badOrder}
          >
            <input
              id="order"
              type="number"
              inputMode="numeric"
              min={1}
              max={999}
              value={form.order}
              onChange={(e) => set('order', e.target.value)}
              aria-invalid={!!badOrder}
              aria-describedby={badOrder ? 'order-error' : 'order-hint'}
              className="min-h-11 w-32 rounded-[10px] border border-[#c9ced6] bg-surface px-3 dark:border-border"
            />
          </Field>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold">Preview</span>
            <div className="flex flex-col gap-1 rounded-xl border border-border bg-surface-2 px-4 py-3.5">
              <span className="flex items-center gap-2">
                {row.entry.round.ongoing ? (
                  <LiveBadge size="sm" label={`LIVE · ${row.entry.round.name}`} />
                ) : (
                  <span className="text-xs font-semibold text-muted">{row.entry.round.name}</span>
                )}
                <span className="rounded-full border border-border px-2 py-0.5 text-xs font-semibold text-muted">
                  {CATEGORY_LABEL[form.category]}
                </span>
              </span>
              <span className="font-display text-[17px] font-semibold">{name}</span>
              <span className="text-[13px] text-muted">
                {form.visible ? `${shownCount} boards shown` : 'Hidden from the site'}
                {form.featuredBoard !== null && ` · featured: Board ${form.featuredBoard}`}
              </span>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="boards-h"
          className="flex min-w-0 flex-[1.3_1_420px] flex-col gap-3 rounded-[14px] border border-border bg-surface p-6"
        >
          <div>
            <h2 id="boards-h" className="font-display text-[19px] font-semibold">
              Boards
            </h2>
            <p className="mt-1 text-sm text-muted">
              Hide boards you don’t want shown. The featured board is the one highlighted for this
              match.
            </p>
          </div>
          {round.isPending ? (
            <p className="text-muted">Loading boards…</p>
          ) : boards.length === 0 ? (
            <p className="text-muted">
              No boards yet — they appear once the worker follows this round (switch it on and wait
              a few seconds).
            </p>
          ) : (
            <fieldset className="flex flex-col">
              <legend className="sr-only">Board visibility and featured board</legend>
              {[
                ...boards,
                ...form.hiddenBoards
                  .filter((b) => !boards.some((g) => g.board === b))
                  .map((b) => ({ board: b, gameId: `hidden-${b}`, white: null, black: null })),
              ]
                .sort((a, b) => (a.board ?? 0) - (b.board ?? 0))
                .map((g) => {
                  const no = g.board ?? 0;
                  const visible = !hiddenSet.has(no);
                  return (
                    <div
                      key={g.gameId}
                      className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-border py-3"
                    >
                      <span className="w-16 flex-none font-semibold text-muted">Board {no}</span>
                      <span className="min-w-0 flex-[999_1_220px]">
                        {g.white && g.black
                          ? `${g.white.title ? `${g.white.title} ` : ''}${g.white.name} – ${g.black.title ? `${g.black.title} ` : ''}${g.black.name}`
                          : 'Hidden board'}
                      </span>
                      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                        <input
                          type="radio"
                          name="featured"
                          checked={form.featuredBoard === no}
                          onChange={() =>
                            setForm((f) => ({
                              ...f,
                              featuredBoard: no,
                              hiddenBoards: f.hiddenBoards.filter((b) => b !== no),
                            }))
                          }
                          className="size-[18px] accent-[var(--accent)]"
                        />
                        Featured
                      </label>
                      <Switch
                        checked={visible}
                        onChange={(v) => toggleBoard(no, v)}
                        label={`Show board ${no} on site`}
                      />
                    </div>
                  );
                })}
            </fieldset>
          )}
          {form.featuredBoard !== null && (
            <button
              type="button"
              onClick={() => set('featuredBoard', null)}
              className="self-start text-sm text-accent hover:underline"
            >
              Clear featured board (pick automatically)
            </button>
          )}
        </section>
      </div>

      {patch.error && (
        <p role="alert" className="rounded-[10px] bg-live-tint px-4 py-3 text-sm text-live-text">
          Couldn’t save: {patch.error.message}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-3 pt-2">
        <Link
          to="/admin"
          className="inline-flex min-h-11 items-center rounded-[10px] border border-border bg-surface px-4.5 font-medium hover:border-accent"
        >
          Cancel
        </Link>
        <button
          type="submit"
          disabled={!dirty || !!badOrder || patch.isPending}
          className="min-h-11 rounded-[10px] bg-accent px-4.5 font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
        >
          {patch.isPending ? 'Saving…' : dirty ? 'Save changes' : 'No changes'}
        </button>
      </div>
    </form>
  );
}

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      {children}
      {error ? (
        <span id={`${id}-error`} className="text-[13px] text-live-text">
          {error}
        </span>
      ) : (
        hint && (
          <span id={`${id}-hint`} className="text-[13px] text-muted">
            {hint}
          </span>
        )
      )}
    </div>
  );
}
