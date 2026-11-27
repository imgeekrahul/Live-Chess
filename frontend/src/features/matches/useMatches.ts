import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api.ts';

/**
 * Screen 1's list. Counts change slowly (boards start and finish), so polling every 15 s
 * is enough; no socket needed (D-94).
 */
export function useMatches() {
  return useQuery({
    queryKey: ['matches'],
    queryFn: ({ signal }) => api.getMatches(signal),
    refetchInterval: 15_000,
    staleTime: 10_000,
  });
}

export function useMatch(matchId: string | undefined) {
  return useQuery({
    queryKey: ['match', matchId],
    queryFn: ({ signal }) => api.getMatch(matchId!, signal),
    enabled: !!matchId,
    refetchInterval: 30_000,
    staleTime: 10_000,
  });
}

export function useStandings(matchId: string | undefined) {
  return useQuery({
    queryKey: ['standings', matchId],
    queryFn: ({ signal }) => api.getStandings(matchId!, signal),
    enabled: !!matchId && matchId !== 'lichess-tv',
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: false,
  });
}
