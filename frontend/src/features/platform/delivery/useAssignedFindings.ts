import { useQuery } from '@tanstack/react-query';

import { getJson } from '../api';
import type { ScannerRiskSummary } from '../types';

import { assigned } from './model';
export function useAssignedFindings(product: string, id: string) {
  return useQuery({
    queryKey: ['workspace-current-risks', id],
    enabled: !!product && !!id,
    retry: false,
    staleTime: 15000,
    queryFn: async () => {
      const payload = await getJson<ScannerRiskSummary>(
        '/workspaces/' + id + '/scanner/risks/current'
      );
      if (!assigned(payload, product, id)) throw Error('Incomplete workspace findings');
      return payload;
    },
  });
}
