import { create } from 'zustand';
import type { Score } from './uci.ts';

export interface EngineEval {
  /** Position the eval belongs to (ignore it if the board shows something else). */
  fen: string;
  depth: number;
  /** White's point of view. */
  score: Score;
  /** Best line in SAN, from the analysed position. */
  line: string[];
  /** Side to move is checkmated / stalemated: no search possible. */
  terminal?: 'checkmate' | 'stalemate';
}

export type EngineStatus = 'off' | 'loading' | 'running' | 'error';

interface EngineStore {
  status: EngineStatus;
  eval: EngineEval | null;
  setStatus: (status: EngineStatus) => void;
  setEval: (e: EngineEval | null) => void;
}

/** Written by the lazily loaded EngineRunner; read by the eval bar and engine panel. */
export const useEngineStore = create<EngineStore>()((set) => ({
  status: 'off',
  eval: null,
  setStatus: (status) => set({ status }),
  setEval: (e) => set({ eval: e }),
}));
