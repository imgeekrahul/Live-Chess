import type { RoundBoardEvent, RoundResponse } from '@chess/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from '../../lib/api.ts';
import { getSocket } from '../../lib/socket.ts';
import { mergeBoards } from './roundBoards.ts';

export const roundQueryKey = (roundId: string) => ['round', roundId] as const;

/** `GET /api/rounds/:id` + batched `round:board` updates (KB 07, KB 09 "BoardsGrid"). */
export function useLiveRound(roundId: string) {
  const queryClient = useQueryClient();

  useEffect(() => {
    const socket = getSocket();
    const key = roundQueryKey(roundId);
    const refetch = () => void queryClient.invalidateQueries({ queryKey: key });
    const subscribe = () => socket.emit('round:subscribe', { roundId }, () => {});
    const onBoards = (e: RoundBoardEvent) => {
      if (e.roundId !== roundId) return;
      const current = queryClient.getQueryData<RoundResponse>(key);
      if (!current) return;
      const { next, stale } = mergeBoards(current, e.boards);
      queryClient.setQueryData(key, next);
      if (stale) refetch();
    };

    socket.on('round:board', onBoards);
    socket.on('connect', subscribe);
    socket.io.on('reconnect', refetch);
    if (socket.connected) subscribe();
    return () => {
      socket.emit('round:unsubscribe', { roundId });
      socket.off('round:board', onBoards);
      socket.off('connect', subscribe);
      socket.io.off('reconnect', refetch);
    };
  }, [roundId, queryClient]);

  return useQuery({
    queryKey: roundQueryKey(roundId),
    queryFn: ({ signal }) => api.getRound(roundId, signal),
    staleTime: 30_000,
  });
}
