import { useQuery } from '@tanstack/react-query';
import { Navigate, useParams } from 'react-router';
import { roundQueryKey } from '../features/round/useLiveRound.ts';
import { api } from '../lib/api.ts';
import { Empty } from './MatchPage.tsx';

/** Old `/round/:id` links (D-83) now live under their match (D-85): redirect there. */
export function RoundPage() {
  const { roundId = '' } = useParams();
  const { data, isPending } = useQuery({
    queryKey: roundQueryKey(roundId),
    queryFn: ({ signal }) => api.getRound(roundId, signal),
  });
  if (isPending) return null;
  if (!data) return <Empty title="Round not found" body="It may have ended a while ago." />;
  return (
    <Navigate
      replace
      to={`/match/${encodeURIComponent(data.round.eventId)}?round=${encodeURIComponent(roundId)}`}
    />
  );
}
