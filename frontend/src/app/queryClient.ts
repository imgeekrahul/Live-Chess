import { QueryClient } from '@tanstack/react-query';
import { ApiRequestError } from '../lib/api.ts';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // A 4xx won't change on retry (e.g. unknown game id); network/5xx errors might.
      retry: (failures, error) =>
        !(error instanceof ApiRequestError && error.status < 500) && failures < 3,
    },
  },
});
