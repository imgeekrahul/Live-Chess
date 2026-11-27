import type { AdminMatchesResponse, MatchSettingsPatch } from '@chess/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminApi } from './adminApi.ts';

export const adminMatchesKey = ['admin', 'matches'] as const;

export function useAdminMatches() {
  return useQuery({
    queryKey: adminMatchesKey,
    queryFn: ({ signal }) => adminApi.matches(signal),
    refetchInterval: 15_000,
    retry: false,
  });
}

/**
 * Save settings for one match. Switches and the star update the table at once (optimistic),
 * then the list is refetched so derived values (visibility defaults, featured) are exact.
 */
export function usePatchMatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ matchId, patch }: { matchId: string; patch: MatchSettingsPatch }) =>
      adminApi.patch(matchId, patch),
    onMutate: async ({ matchId, patch }) => {
      await qc.cancelQueries({ queryKey: adminMatchesKey });
      const before = qc.getQueryData<AdminMatchesResponse>(adminMatchesKey);
      if (before) {
        qc.setQueryData<AdminMatchesResponse>(adminMatchesKey, {
          ...before,
          matches: before.matches.map((m) => {
            if (m.entry.id === matchId) {
              return {
                ...m,
                visible: patch.featured
                  ? true
                  : typeof patch.visible === 'boolean'
                    ? patch.visible
                    : m.visible,
                settings: {
                  ...m.settings,
                  ...(patch.featured !== undefined && { featured: patch.featured }),
                },
              };
            }
            return patch.featured ? { ...m, settings: { ...m.settings, featured: false } } : m;
          }),
        });
      }
      return { before };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.before) qc.setQueryData(adminMatchesKey, ctx.before);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: adminMatchesKey });
      void qc.invalidateQueries({ queryKey: ['matches'] });
    },
  });
}
