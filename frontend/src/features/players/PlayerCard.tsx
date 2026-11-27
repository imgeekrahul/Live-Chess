import type { PlayerRef, Standing } from '@chess/shared';
import { ExternalLink } from 'lucide-react';
import { displayName, formatScore, initials, ordinal } from '../matches/matchList.ts';

/** Screen 3 player card (KB 16): who they are and how they stand in the event. */
export function PlayerCard({
  player,
  side,
  standing,
  online,
}: {
  player: PlayerRef;
  side: 'white' | 'black';
  standing?: Standing | undefined;
  /** Lichess TV players: Lichess rating and profile instead of FIDE. */
  online: boolean;
}) {
  const fed = player.federation ?? standing?.fed;
  return (
    <article className="flex flex-col gap-3.5 rounded-[14px] border border-border bg-surface p-[18px]">
      <div className="flex items-center gap-3.5">
        <span
          className={`flex size-[52px] flex-none items-center justify-center rounded-full font-display text-lg font-bold ${
            side === 'white' ? 'bg-accent-tint text-accent' : 'bg-inverse text-on-inverse'
          }`}
          aria-hidden
        >
          {initials(player.name)}
        </span>
        <div className="min-w-0">
          <div className="eyebrow text-xs text-muted">{side}</div>
          <h2 className="mt-0.5 font-display text-xl font-semibold">
            {player.title && <span className="text-accent">{player.title} </span>}
            {displayName(player.name)}
          </h2>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-3">
        <Item label={online ? 'Lichess rating' : 'FIDE rating'} value={player.rating ?? '—'} />
        {!online && <Item label="Federation" value={fed ?? '—'} />}
        {standing && (
          <Item label="Event score" value={`${formatScore(standing.score)} / ${standing.played}`} />
        )}
        {standing && <Item label="Standing" value={ordinal(standing.rank)} />}
        {standing?.performance !== undefined && (
          <Item label="Performance" value={standing.performance} />
        )}
      </dl>
      {player.fideId !== undefined ? (
        <a
          href={`https://ratings.fide.com/profile/${player.fideId}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline"
        >
          FIDE profile · ID {player.fideId} <ExternalLink size={12} aria-hidden />
        </a>
      ) : online ? (
        <a
          href={`https://lichess.org/@/${encodeURIComponent(player.name)}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline"
        >
          Lichess profile <ExternalLink size={12} aria-hidden />
        </a>
      ) : null}
    </article>
  );
}

function Item({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
