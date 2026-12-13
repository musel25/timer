interface QueryState {
  isError?: boolean;
  isPending?: boolean;
  isLoading?: boolean;
  fetchStatus?: string;
}

/** A first fetch paused offline is pending but isn't reported as loading. */
export function queryAvailability(...queries: QueryState[]) {
  const pending = queries.filter(query => query.isPending || query.isLoading);
  if (queries.some(query => query.isError)) return 'error';
  if (pending.some(query => query.fetchStatus === 'paused')) return 'offline';
  return pending.length ? 'loading' : 'ready';
}
