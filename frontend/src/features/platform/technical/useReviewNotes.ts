import { useQuery, useQueries } from '@tanstack/react-query';
import { useContext, useEffect, useState } from 'react';

import { SupabaseAuthContext } from '@/contexts/SupabaseAuthContext';

import { getJson } from '../api';
import { type Journey, apiFor, type Flags } from '../journey/journey';
import { reviewPath, type ReviewReport } from '../review/reviewModel';
import useReviewOptions from '../review/useReviewOptions';

import { reviewNotes } from './reviewNotes';

export function useReviewNotes(product: string, withReports = false) {
  const user = useContext(SupabaseAuthContext)?.user;
  const owner = !!product && user?.role === 'PRODUCT_OWNER';
  const flags = useQuery({
    queryKey: ['journey-capabilities', user?.id],
    queryFn: () => getJson<Flags>('/journeys/capabilities'),
    enabled: owner,
    retry: false,
    staleTime: 60000,
  });
  const enabled = owner && !flags.isError && !!flags.data?.enabled;
  const query = useQuery({
    queryKey: ['journey', user?.id, product],
    queryFn: () => getJson<Journey>(apiFor(product)),
    enabled,
    refetchInterval: q => q.state.data?.improvement?.advice?.status === 'pending'
      ? 3000
      : q.state.data?.savedReviews?.some(r => r.result === 'pending') ? 8000 : false,
    retry: false,
    gcTime: 0,
  });
  const j =
    enabled && !query.isError && query.data?.product === product && query.data.flags.enabled
      ? query.data
      : undefined;
  const options = useReviewOptions(product, withReports && !!j);
  const recent =
    withReports && j && !options.isError
      ? (options.data?.recent?.filter(
          r =>
            r.outcome === 'completed' &&
            !r.archived &&
            r.expiresAt > Date.now() &&
            !j.savedReviews?.some(saved => saved.ref === r.ref)
        ) ?? [])
      : [];
  const [, refresh] = useState(0);
  const expires = Math.min(...recent.map(r => r.expiresAt));
  useEffect(() => {
    if (!Number.isFinite(expires)) return;
    const timer = setTimeout(
      () => {
        refresh(n => n + 1);
        void query.refetch();
      },
      Math.min(2147483647, Math.max(1, expires - Date.now() + 1))
    );
    return () => clearTimeout(timer);
  }, [expires, query.refetch]);
  const reports = useQueries({
    queries: recent.map(r => ({
      queryKey: ['journey-review', user?.id, product, r.ref],
      queryFn: () => getJson<ReviewReport>(reviewPath + '/' + encodeURIComponent(r.ref)),
      gcTime: 0,
      retry: false,
    })),
  });
  const rows = reports.flatMap((q, i) =>
    !q.isError && q.data && q.data.ref === recent[i]?.ref ? [q.data] : []
  );
  return {
    j,
    notes: j ? reviewNotes(j, rows) : [],
    loading:
      flags.isLoading ||
      query.isLoading ||
      (withReports && (options.isLoading || reports.some(q => q.isLoading))),
    error: owner && (flags.isError || (enabled && query.isError)),
    partial: withReports && (options.isError || reports.some(q => q.isError)),
    reload: async () => {
      if (!owner) return;
      if (flags.isError || !enabled) return flags.refetch();
      if (withReports && j) {
        await options.refetch();
        await Promise.all(reports.filter(q => q.isError).map(q => q.refetch()));
      }
      return query.refetch();
    },
  };
}
