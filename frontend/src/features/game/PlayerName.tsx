import type { PlayerRef } from '@chess/shared';

/** `GM Name 2790` — title in the accent colour, rating muted. */
export function PlayerName({ player }: { player: PlayerRef }) {
  return (
    <span className="flex min-w-0 items-baseline gap-1.5 text-sm">
      {player.title && <span className="font-semibold text-accent">{player.title}</span>}
      <span className="truncate font-medium">{player.name}</span>
      {player.rating !== undefined && (
        <span className="shrink-0 text-xs text-muted tabular-nums">{player.rating}</span>
      )}
    </span>
  );
}
