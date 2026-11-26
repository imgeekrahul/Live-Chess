/**
 * Move sounds synthesized with Web Audio — no audio files to license or download.
 * Browsers only allow audio after a user gesture, so the context is created lazily and
 * resumed on the next gesture if it starts suspended.
 */

export type MoveSound = 'move' | 'capture' | 'check' | 'castle';

/** Which sound a SAN move makes (check wins over capture). */
export function soundForSan(san: string): MoveSound {
  if (/[+#]$/.test(san)) return 'check';
  if (san.includes('x')) return 'capture';
  if (san.startsWith('O-O')) return 'castle';
  return 'move';
}

let ctx: AudioContext | undefined;

function context(): AudioContext | undefined {
  if (typeof AudioContext === 'undefined') return undefined;
  if (!ctx) {
    ctx = new AudioContext();
    const resume = () => void ctx?.resume();
    window.addEventListener('pointerdown', resume, { once: true });
    window.addEventListener('keydown', resume, { once: true });
  }
  return ctx;
}

/** Call from a click handler (e.g. turning sound on) so audio is unlocked immediately. */
export function unlockAudio(): void {
  void context()?.resume();
}

/** A short percussive "tock": a pitch-dropping sine with a fast decay. */
function tock(ac: AudioContext, at: number, freq: number, gain: number, length = 0.09) {
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, at);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.55, at + length);
  amp.gain.setValueAtTime(0.0001, at);
  amp.gain.exponentialRampToValueAtTime(gain, at + 0.004);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(amp).connect(ac.destination);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

export function playMoveSound(kind: MoveSound): void {
  const ac = context();
  if (!ac || ac.state !== 'running') return;
  const t = ac.currentTime;
  if (kind === 'move') tock(ac, t, 520, 0.25);
  else if (kind === 'capture') {
    tock(ac, t, 340, 0.35, 0.12);
    tock(ac, t + 0.03, 680, 0.12, 0.06);
  } else if (kind === 'castle') {
    tock(ac, t, 520, 0.22);
    tock(ac, t + 0.08, 470, 0.22);
  } else {
    tock(ac, t, 520, 0.25);
    tock(ac, t + 0.09, 880, 0.18, 0.12);
  }
}
