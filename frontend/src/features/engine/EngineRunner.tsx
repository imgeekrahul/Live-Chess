import { useEffect, useRef } from 'react';
import { turnFromFen } from '../../lib/chess.ts';
import { useEngineStore } from './engineStore.ts';
import { pvToSan, terminalState } from './pv.ts';
import { StockfishEngine } from './stockfish.ts';
import { toWhitePov } from './uci.ts';

/**
 * Runs Stockfish on `fen` and publishes evals to useEngineStore. Renders nothing. Loaded with
 * React.lazy, so the engine client and chess.js download only when the eval is switched on;
 * the engine itself (~1.9 MB) is fetched by the Worker on first use.
 */
export default function EngineRunner({ fen }: { fen: string }) {
  const engine = useRef<StockfishEngine | null>(null);

  useEffect(() => {
    const { setStatus, setEval } = useEngineStore.getState();
    setStatus('loading');
    const sf = new StockfishEngine(
      (analysedFen, info) => {
        const score = toWhitePov(info.score, turnFromFen(analysedFen));
        setEval({
          fen: analysedFen,
          depth: info.depth,
          score,
          line: pvToSan(analysedFen, info.pv),
        });
      },
      () => setStatus('error'),
    );
    void sf.ready.then(() => {
      if (useEngineStore.getState().status === 'loading') setStatus('running');
    });
    engine.current = sf;
    return () => {
      sf.terminate();
      engine.current = null;
      setStatus('off');
      setEval(null);
    };
  }, []);

  useEffect(() => {
    const sf = engine.current;
    if (!sf) return;
    const terminal = terminalState(fen);
    if (terminal) {
      sf.cancel();
      // `mate 0`: the side to move (from the FEN) is mated. Stalemate is level.
      useEngineStore.getState().setEval({
        fen,
        depth: 0,
        score: terminal === 'checkmate' ? { kind: 'mate', value: 0 } : { kind: 'cp', value: 0 },
        line: [],
        terminal,
      });
      return;
    }
    // Pause while the tab is hidden to save battery (KB 09).
    const sync = () => (document.hidden ? sf.cancel() : sf.analyse(fen));
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [fen]);

  return null;
}
