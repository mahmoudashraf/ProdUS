import { useQuery } from '@tanstack/react-query';
import { getJson } from '../api';
import type {
  NormalizedFinding,
  ProductScannerSummary,
  ScannerEvidenceItem,
  ScannerRiskThread,
  ScanRun,
} from '../types';

// A summary contains only the latest runs, evidence and a subset of normalized findings.
export function useFindingRecord(
  summary: ProductScannerSummary | undefined,
  risk: ScannerRiskThread | undefined
) {
  const id = risk?.currentFindingId;
  const product = summary?.product.id;
  const recent = summary?.findings.find(f => f.id === id);
  const previous = summary?.recentRuns.find(r => r.id === risk?.lastSeenScanRunId);
  const saved = useQuery({
    queryKey: ['saved-finding', product, id],
    enabled: !!id && !!product && !recent,
    retry: false,
    queryFn: async () => {
      const result = await getJson<NormalizedFinding>(
        '/scanner/findings/' + encodeURIComponent(id!)
      );
      if (result.id !== id || result.productProfileId !== product)
        throw Error('Finding unavailable');
      return result;
    },
  });
  const evidence = useQuery({
    queryKey: ['saved-evidence', product, id],
    enabled: !!id && !!product,
    retry: false,
    queryFn: async () => {
      const rows = await getJson<ScannerEvidenceItem[]>(
        '/scanner/evidence?findingId=' + encodeURIComponent(id!)
      );
      return rows.filter(item => item.productProfileId === product && item.findingId === id);
    },
  });
  const history = useQuery({
    queryKey: ['review-run', product, risk?.lastSeenScanRunId],
    enabled: !!product && !!risk?.lastSeenScanRunId && !previous,
    retry: false,
    queryFn: async () => {
      const run = await getJson<ScanRun>(
        '/scanner/runs/' + encodeURIComponent(risk!.lastSeenScanRunId!)
      );
      if (run.productProfileId !== product || run.id !== risk?.lastSeenScanRunId)
        throw Error('Report unavailable');
      return run;
    },
  });
  return {
    loading: saved.isLoading || evidence.isLoading || history.isLoading,
    incomplete: saved.isError || history.isError || evidence.isError,
    summary:
      summary && risk
        ? {
            ...summary,
            findings: !recent && saved.data ? [...summary.findings, saved.data] : summary.findings,
            recentRuns:
              !previous && history.data
                ? [...summary.recentRuns, history.data]
                : summary.recentRuns,
            evidence: Array.from(
              new Map([...summary.evidence, ...(evidence.data || [])].map(e => [e.id, e])).values()
            ),
          }
        : summary,
  };
}
