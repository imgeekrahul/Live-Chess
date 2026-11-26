import { useEffect } from 'react';
import { useGameStore } from './gameStore.ts';
import { keyToAction } from './navigation.ts';

/** ← → step, Home/End first/latest, f flips (KB 09). Active while the game page is mounted. */
export function useGameKeyboard() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = keyToAction(e);
      if (!action) return;
      const s = useGameStore.getState();
      if (!s.game) return;
      e.preventDefault(); // stop arrows/Home/End from scrolling the page
      if (action === 'first') s.setViewPly(0);
      else if (action === 'prev') s.setViewPly(s.viewPly - 1);
      else if (action === 'next') s.setViewPly(s.viewPly + 1);
      else if (action === 'last') s.setViewPly(s.game.ply);
      else s.flip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
