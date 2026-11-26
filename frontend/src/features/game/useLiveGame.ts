import type { GameEndEvent, GameMetaEvent, GameMoveEvent, GameResetEvent } from '@chess/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from '../../lib/api.ts';
import { getSocket } from '../../lib/socket.ts';
import { useGameStore } from './gameStore.ts';

export const gameQueryKey = (gameId: string) => ['game', gameId] as const;

/**
 * REST snapshot + live socket events for one game (KB 09 `useLiveGame`). The snapshot is
 * refetched whenever we may have missed moves: on (re)subscribe if the server's ply differs,
 * and when a move arrives out of sequence.
 */
export function useLiveGame(gameId: string) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: gameQueryKey(gameId),
    queryFn: ({ signal }) => api.getGame(gameId, signal),
    // Live events keep it fresh; refetching on focus would only cause a useless request.
    refetchOnWindowFocus: false,
  });
  const load = useGameStore((s) => s.load);

  useEffect(() => {
    if (query.data) load(query.data);
  }, [query.data, load]);

  useEffect(() => () => useGameStore.getState().clear(), [gameId]);

  useEffect(() => {
    const socket = getSocket();
    const store = useGameStore.getState;
    const resync = () => void queryClient.refetchQueries({ queryKey: gameQueryKey(gameId) });

    const subscribe = () =>
      socket.emit('game:subscribe', { gameId }, (ack) => {
        if (ack.ok && ack.ply !== store().game?.ply) resync();
      });
    const onMove = (e: GameMoveEvent) => {
      if (e.gameId === gameId && store().applyMove(e) === 'gap') resync();
    };
    const onReset = (e: GameResetEvent) => {
      if (e.gameId === gameId) store().reset(e.state);
    };
    const onEnd = (e: GameEndEvent) => store().end(e);
    const onMeta = (e: GameMetaEvent) => store().meta(e);

    socket.on('game:move', onMove);
    socket.on('game:reset', onReset);
    socket.on('game:end', onEnd);
    socket.on('game:meta', onMeta);
    socket.on('connect', subscribe);
    if (socket.connected) subscribe();
    return () => {
      socket.emit('game:unsubscribe', { gameId });
      socket.off('game:move', onMove);
      socket.off('game:reset', onReset);
      socket.off('game:end', onEnd);
      socket.off('game:meta', onMeta);
      socket.off('connect', subscribe);
    };
  }, [gameId, queryClient]);

  return { isPending: query.isPending, error: query.error };
}
