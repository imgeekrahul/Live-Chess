import { Cpu } from 'lucide-react';
import { useSettings } from '../../lib/settings.ts';
import { useEngineStore } from './engineStore.ts';
import { formatScore } from './uci.ts';

/** Engine on/off switch, eval, depth and best line (side panel of the game page). */
export function EnginePanel({ fen }: { fen: string }) {
  const enabled = useSettings((s) => s.engine);
  const toggle = useSettings((s) => s.toggle);
  const status = useEngineStore((s) => s.status);
  const ev = useEngineStore((s) => s.eval);
  const current = ev?.fen === fen ? ev : null;

  let body: string;
  if (!enabled) body = 'Off — turn on to analyse in your browser (downloads ~2 MB once).';
  else if (status === 'error') body = 'The engine failed to load in this browser.';
  else if (status === 'loading') body = 'Loading Stockfish…';
  else if (current?.terminal) body = current.terminal === 'checkmate' ? 'Checkmate' : 'Stalemate';
  else if (current) body = current.line.join(' ');
  else body = 'Analysing…';

  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2 text-sm">
      <div className="flex items-center gap-2">
        <Cpu size={16} className="text-muted" aria-hidden />
        <span className="font-medium">Stockfish 19</span>
        {enabled && current && !current.terminal && (
          <>
            <span className="font-mono font-semibold tabular-nums">
              {formatScore(current.score)}
            </span>
            <span className="text-xs text-muted">depth {current.depth}</span>
          </>
        )}
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Engine evaluation"
          onClick={() => toggle('engine')}
          className={`relative ml-auto h-5 w-9 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
            enabled ? 'bg-accent' : 'bg-border'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform ${
              enabled ? 'translate-x-4' : ''
            }`}
          />
        </button>
      </div>
      <p className="mt-1 truncate text-muted" title={body}>
        {body}
      </p>
    </div>
  );
}
