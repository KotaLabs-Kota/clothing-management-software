import { useQueries } from '@tanstack/react-query';
import * as api from './repository';

// Pages are shared with imperative readers; hidden drafts don't mount active queries.
export function useHistory<T>(
  table: 'measurements' | 'orders' | 'bills',
  id: string | undefined,
  page: number,
  enabled: boolean,
) {
  const results = useQueries({
    queries: Array.from({ length: page + 1 }, (_, p) => ({
      ...api.historyOptions<T>(table, id || '', p),
      enabled: api.configured && !!id && enabled,
    })),
  });
  const rows = results.flatMap((result) => result.data || []);
  return {
    rows,
    loading: results.some((r) => r.isFetching),
    error: results.find((r) => r.error)?.error?.message || '',
    hasMore: results.at(-1)?.data?.length === 20,
  };
}
