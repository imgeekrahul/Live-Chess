import { Volume2, VolumeX } from 'lucide-react';
import { useSettings } from '../lib/settings.ts';
import { unlockAudio } from '../lib/sound.ts';

export function SoundToggle() {
  const sound = useSettings((s) => s.sound);
  const toggle = useSettings((s) => s.toggle);
  const label = sound ? 'Move sounds on' : 'Move sounds off';
  return (
    <button
      type="button"
      onClick={() => {
        if (!sound) unlockAudio();
        toggle('sound');
      }}
      aria-pressed={sound}
      aria-label={`${label} (click to change)`}
      title={label}
      className="flex size-11 items-center justify-center rounded-[10px] border border-border bg-surface text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
    >
      {sound ? <Volume2 size={18} aria-hidden /> : <VolumeX size={18} aria-hidden />}
    </button>
  );
}
