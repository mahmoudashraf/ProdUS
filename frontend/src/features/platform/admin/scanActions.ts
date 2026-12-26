import type { ScannerJobHealth, ScanRun } from '../types';

export function allowedAction(run: ScanRun | undefined, others: ScannerJobHealth[]) {
  if (!run) return null;
  if (['QUEUED', 'RUNNING'].includes(run.status) && !run.cancelRequested) return 'cancel';
  if (run.triggerType !== 'HOSTED_SCAN' || !['FAILED', 'CANCELED'].includes(run.status))
    return null;
  if (
    others.some(
      j =>
        j.scanRun?.comparisonBaseRunId === run.id &&
        ['QUEUED', 'RUNNING'].includes(j.scanRun.status)
    )
  )
    return null;
  return 'rescan';
}
