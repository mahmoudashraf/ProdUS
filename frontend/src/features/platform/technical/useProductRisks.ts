import { useQuery } from '@tanstack/react-query';
import { getJson } from '../api';
import type { ScannerRiskSummary } from '../types';
import { rank } from './reviews';

export function useProductRisks(id?: string) {
  return useQuery({
    queryKey: ['scanner-current-risks', id],
    enabled: !!id,
    retry: false,
    queryFn: async () => {
      const data = await getJson<ScannerRiskSummary>('/scanner/products/' + id + '/risks/current');
      if (
        !data ||
        data.productProfileId !== id ||
        !Array.isArray(data.groups) ||
        data.groups.some(
          g => !Array.isArray(g.risks) || g.risks.some(r => r.productProfileId !== id)
        )
      ) {
        throw new Error('Current findings unavailable');
      }
      return data;
    },
    select: sortedRisks,
  });
}
function sortedRisks(data: ScannerRiskSummary) {
  return data.groups.flatMap(g => g.risks).sort(rank);
}
