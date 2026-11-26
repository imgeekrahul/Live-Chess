import { parseInfo, type EngineInfo } from './uci.ts';

export const ENGINE_URL = '/engine/stockfish-19-lite-single.js';
const SEARCH_DEPTH = 18;

type Listener = (fen: string, info: EngineInfo) => void;

/**
 * Talks UCI to Stockfish running in a Web Worker (KB 09 "Engine"). Only one search at a
 * time: a new position sends `stop` and waits for `bestmove` before starting, so info lines
 * are never attributed to the wrong position.
 */
export class StockfishEngine {
  readonly #worker: Worker;
  readonly #onInfo: Listener;
  #ready: Promise<void>;
  /** Position being searched, or null when idle. */
  #searching: string | null = null;
  #stopping = false;
  /** Next position to search once the current search has stopped. */
  #pending: string | null = null;

  constructor(onInfo: Listener, onError: (e: unknown) => void, url = ENGINE_URL) {
    this.#onInfo = onInfo;
    this.#worker = new Worker(url);
    this.#worker.onerror = (e) => onError(e);
    let resolveReady!: () => void;
    this.#ready = new Promise((r) => (resolveReady = r));
    this.#worker.onmessage = (e: MessageEvent<string>) => {
      const line = String(e.data);
      if (line === 'readyok') resolveReady();
      else if (line.startsWith('bestmove')) this.#onBestMove();
      else if (this.#searching && !this.#stopping) {
        const info = parseInfo(line);
        if (info && info.multipv === 1) this.#onInfo(this.#searching, info);
      }
    };
    this.#send('uci');
    this.#send('setoption name Hash value 32');
    this.#send('isready');
  }

  get ready(): Promise<void> {
    return this.#ready;
  }

  /** Analyse `fen`, replacing any current search. */
  analyse(fen: string): void {
    if (this.#searching === fen && !this.#stopping) return;
    this.#pending = fen;
    if (this.#searching) this.stop();
    else void this.#ready.then(() => this.#startPending());
  }

  /** Stop searching (e.g. tab hidden). Keeps the engine loaded. */
  stop(): void {
    if (this.#searching && !this.#stopping) {
      this.#stopping = true;
      this.#send('stop');
    }
  }

  /** Forget any queued position (e.g. engine switched off or tab hidden). */
  cancel(): void {
    this.#pending = null;
    this.stop();
  }

  terminate(): void {
    this.#worker.terminate();
  }

  #onBestMove(): void {
    this.#searching = null;
    this.#stopping = false;
    this.#startPending();
  }

  #startPending(): void {
    const fen = this.#pending;
    if (!fen || this.#searching) return;
    this.#pending = null;
    this.#searching = fen;
    this.#send(`position fen ${fen}`);
    this.#send(`go depth ${SEARCH_DEPTH}`);
  }

  #send(cmd: string): void {
    this.#worker.postMessage(cmd);
  }
}
