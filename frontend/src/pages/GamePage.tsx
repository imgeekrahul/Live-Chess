import { useParams } from 'react-router';

export function GamePage() {
  const { gameId } = useParams();
  return (
    <section>
      <h1 className="text-lg font-semibold">Game {gameId}</h1>
      {/* Phase 1: board, player bars, clocks, move list, controls. Reserve the square now. */}
      <div className="mt-4 aspect-square w-full max-w-[min(100%,80dvh)] rounded-lg bg-border/40" />
    </section>
  );
}
