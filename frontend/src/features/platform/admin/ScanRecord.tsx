import { Alert, Button, Stack } from '@mui/material';
import { IconRotateClockwise, IconCircleX } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { postJson } from '../api';
import type { ScannerJobHealth, ScanRun, ScannerImportRun } from '../types';

import { ref } from './data';
import { useAdminPath } from './Records';
import { allowedAction } from './scanActions';
import { Note, Confirm, Facts, Section, More, Next, toneFor, date, human } from './UI';

type Operation = 'cancel' | 'rescan';
export function Job({
  job,
  product,
  others,
}: {
  job: ScannerJobHealth;
  product: string;
  others: ScannerJobHealth[];
}) {
  const client = useQueryClient();
  const { detail } = useAdminPath();
  const [review, setReview] = useState<Operation | null>(null);
  const mutation = useMutation({
    mutationFn: ({ op, id }: { op: Operation; id: string }) =>
      postJson<ScanRun, { reason: string }>('/scanner/runs/' + encodeURIComponent(id) + '/' + op, {
        reason:
          op === 'cancel'
            ? 'Admin requested cancellation from scanner operations.'
            : 'Admin requested a comparison from scanner operations.',
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['scanner-admin-health'] }),
    onSettled: () => setReview(null),
  });
  const original = job.scanRun;
  const response = mutation.data;
  const run =
    response &&
    mutation.variables?.op === 'cancel' &&
    original?.status !== 'CANCELED' &&
    ['QUEUED', 'RUNNING'].includes(original?.status || '')
      ? response
      : original;
  const retry = mutation.variables?.op === 'rescan' ? response : null;
  const linked = others.find(j =>
    retry
      ? j.scanRunId === retry.id
      : run &&
        j.scanRun?.comparisonBaseRunId === run.id &&
        ['QUEUED', 'RUNNING'].includes(j.scanRun.status)
  );
  const next = linked?.scanRun || retry;
  const op = allowedAction(run, others);
  const status = run?.status || job.status;
  const reason = run?.failureSummary || job.failureSummary;
  const stop = review === 'cancel';
  return (
    <>
      {mutation.error && (
        <Alert sx={{ mb: 2 }} severity="error">
          The request could not be confirmed. Check recent runs before trying again.
        </Alert>
      )}
      {next && (
        <Note
          title={(retry ? 'New run ' : 'Related run ') + ref(next.id)}
          status={next.status}
          tone={toneFor(next.status)}
          action={linked ? <Next href={detail(linked.id)}>Open run</Next> : null}
        >
          {next.status === 'QUEUED' ? 'Waiting for a worker. ' : ''}The original run remains in
          history.
        </Note>
      )}
      <Section title={product}>
        <Note
          title={run ? human(run.depth) + ' · ' + ref(run.id) : 'Scanner job ' + ref(job.id)}
          status={status}
          tone={toneFor(status)}
          action={
            run && op && !retry ? (
              <Button
                startIcon={op === 'cancel' ? <IconCircleX /> : <IconRotateClockwise />}
                disabled={mutation.isPending}
                variant={op === 'cancel' ? 'outlined' : 'contained'}
                onClick={() => setReview(op)}
              >
                {op === 'cancel' ? 'Review cancellation' : 'Review retry'}
              </Button>
            ) : null
          }
        >
          {run?.cancelRequested && ['QUEUED', 'RUNNING'].includes(status)
            ? 'Cancellation requested. Waiting for confirmation.'
            : reason ||
              (!run
                ? 'No linked run is available.'
                : status === 'FAILED'
                  ? 'No failure summary was recorded.'
                  : human(run.triggerType))}
        </Note>
        <Facts
          items={{
            'Job status': job.status,
            Trigger: run?.triggerType,
            Branch: run?.branchRef,
            Attempts: job.attemptCount + ' / ' + job.maxAttempts,
            'Requested by': run?.requestedByEmail,
            Started: date(job.startedAt || run?.startedAt),
            Finished: date(job.completedAt || run?.completedAt),
            'Next attempt': date(job.nextRunAt),
          }}
        />
        <More title="Technical details">
          <Facts
            items={{
              'Run ID': job.scanRunId,
              'Job ID': job.id,
              'Source ID': run?.scanSourceId,
              'Product ID': job.productProfileId,
              'Workspace ID': job.workspaceId,
              'Comparison run': run?.comparisonBaseRunId,
              'Job message': job.failureSummary,
              'Run message': run?.failureSummary,
              Worker: job.lockOwner,
              'Locked at': date(job.lockedAt),
            }}
          />
          {run?.toolRuns?.map(t => (
            <Facts
              key={t.id}
              items={{
                Tool: t.toolName,
                Status: t.status,
                Results: t.normalizedCount,
                Reason: t.errorSummary,
              }}
            />
          ))}
        </More>
      </Section>
      {review && (
        <Confirm
          title={stop ? 'Cancel this review?' : 'Compare with the original review?'}
          pending={mutation.isPending}
          disabled={op !== review}
          onClose={() => setReview(null)}
          action={stop ? 'Request cancellation' : 'Queue retry'}
          onAccept={() => {
            if (run && op === review) mutation.mutate({ op, id: run.id });
          }}
        >
          {op !== review ? (
            'This run has changed. Close this window to check its status.'
          ) : (
            <>
              {stop
                ? 'A running worker may take time to stop.'
                : 'This queues the original checks against the current source. The code may have changed. The original result stays in history.'}
              <Facts
                items={{
                  Product: product,
                  Run: ref(run?.id),
                  Status: status,
                  Branch: run?.branchRef,
                  Depth: run?.depth,
                  Checks: run?.toolRuns?.map(t => t.toolName).join(', '),
                }}
              />
            </>
          )}
        </Confirm>
      )}
    </>
  );
}
export function ExternalImport({ item: i, product }: { item: ScannerImportRun; product: string }) {
  return (
    <Stack spacing={2}>
      <Note status={i.status} tone={toneFor(i.status)} title={product}>
        {i.errorSummary || human(i.provider)}
      </Note>
      {i.status === 'FAILED' && (
        <Alert severity="info">
          Resend a corrected report from the original provider or workflow. An external import
          cannot be retried as a hosted review.
        </Alert>
      )}
      <Facts
        items={{
          Provider: i.provider,
          Method: i.importMethod,
          Imported: i.importedCount,
          Skipped: i.skippedCount,
          'Requested by': i.requestedByEmail,
          Started: date(i.startedAt),
          Finished: date(i.completedAt),
          'Import ID': i.id,
          'Source ID': i.scanSourceId,
          'Run ID': i.scanRunId,
          Reference: i.externalReference,
        }}
      />
    </Stack>
  );
}
