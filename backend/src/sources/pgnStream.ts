/**
 * Splits a streamed multi-game PGN into complete games. Lichess broadcast streams end every
 * game with a blank line pair (`…*\n\n\n`), so a game is complete once that terminator
 * arrives; anything after it waits for more data. Handles chunks cut anywhere, CRLF too.
 */
export class PgnGameSplitter {
  #buf = '';
  /** Refuse to buffer an unterminated "game" forever (KB 06 MAX_PGN_LENGTH is 1 MB). */
  readonly #maxBuffer: number;

  constructor(maxBuffer = 2_000_000) {
    this.#maxBuffer = maxBuffer;
  }

  push(chunk: string): string[] {
    this.#buf += chunk.replace(/\r\n?/g, '\n');
    const games: string[] = [];
    let end: number;
    while ((end = this.#buf.search(/\n\s*\n\s*\n/)) >= 0) {
      const m = /\n\s*\n\s*\n/.exec(this.#buf.slice(end))!;
      const game = this.#buf.slice(0, end).trim();
      this.#buf = this.#buf.slice(end + m[0].length);
      if (game.startsWith('[')) games.push(game);
    }
    if (this.#buf.length > this.#maxBuffer) {
      throw new Error(`PGN stream buffer exceeded ${this.#maxBuffer} bytes without a game end`);
    }
    return games;
  }

  /** The remaining text when the stream closes (a last game without the terminator). */
  flush(): string[] {
    const rest = this.#buf.trim();
    this.#buf = '';
    return rest.startsWith('[') ? [rest] : [];
  }
}
