import type { HomeUpdateEvent, LiveResponse } from '@chess/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from '../../lib/api.ts';
import { getSocket } from '../../lib/socket.ts';

export const liveQueryKey = ['live'] as const;

/**
 * Featured games for the home grid: `GET /api/live` for the first paint, then every
 * `home:update` replaces the list (it always carries the full list, D-33).
 */
export function useLiveFeatured() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const socket = getSocket();
    const subscribe = () => socket.emit('home:subscribe', {}, () => {});
    const onUpdate = (e: HomeUpdateEvent) =>
      queryClient.setQueryData<LiveResponse>(liveQueryKey, { featured: e.featured });
    // Updates may have been missed while disconnected; the next home:update would fix it
    // within seconds, but refetching makes the reconnect visibly correct straight away.
    const onReconnect = () => void queryClient.invalidateQueries({ queryKey: liveQueryKey });

    socket.on('home:update', onUpdate);
    socket.on('connect', subscribe);
    socket.io.on('reconnect', onReconnect);
    if (socket.connected) subscribe();
    return () => {
      socket.emit('home:unsubscribe', {});
      socket.off('home:update', onUpdate);
      socket.off('connect', subscribe);
      socket.io.off('reconnect', onReconnect);
    };
  }, [queryClient]);

  return useQuery({
    queryKey: liveQueryKey,
    queryFn: ({ signal }) => api.getLive(signal),
    // The socket keeps it fresh; refetch only on mount/focus after a while.
    staleTime: 30_000,
  });
}
