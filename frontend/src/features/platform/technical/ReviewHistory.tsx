import { Alert, Box, Button, LinearProgress, Stack, Typography } from '@mui/material';
import { IconClock, IconFileDescription, IconSparkles } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { getJson } from '../api';
import { formatLabel } from '../PlatformComponents';
import { reviewAreaLabels } from '../review/reviewModel';
import useReviewOptions from '../review/useReviewOptions';
import type {
  ProductScannerSummary,
  ScanRun,
  ScannerRiskThread,
  ScanComparison,
  NormalizedFinding,
} from '../types';
import { ReviewPage, Row, Split } from './ReviewLayout';
import { isActive, partial, runTitle, when, type ReviewLinks } from './reviews';

type Props = {
  summary: ProductScannerSummary;
  links: ReviewLinks;
  risks: ScannerRiskThread[];
  runId: string;
  cancel: (id: string) => void;
  busy: boolean;
};
export function RunStatus({ run }: { run: ScanRun }) {
  const tools = run.toolRuns;
  const imported = run.triggerType === 'EXTERNAL_IMPORT';
  const complete = tools.filter(t => t.status === 'COMPLETED').length;
  return (
    <Stack spacing={1} role="status">
      <Typography fontWeight={600}>
        {run.cancelRequested && isActive(run)
          ? 'Stopping'
          : partial(run) && run.status === 'COMPLETED'
            ? 'Partial results'
            : imported && run.status === 'COMPLETED' ? 'Report imported' : formatLabel(run.status)}
        {!imported && tools.length > 0 ? ' · ' + complete + ' of ' + tools.length + ' checks complete' : ''}
      </Typography>
      {imported && <Typography variant="body2">ProdUS did not run a scan or verify a fix during this import.</Typography>}
      {isActive(run) && <LinearProgress aria-label={imported ? 'Import in progress' : 'Checks in progress'} />}
      {run.failureSummary && <Alert severity="warning">{run.failureSummary}</Alert>}
      {tools.map(t => (
        <Box key={t.id}>
          <Stack direction="row" justifyContent="space-between" flexWrap="wrap" gap={1}>
            <Typography>{t.toolName || t.toolKey}</Typography>
            <Typography
              variant="body2"
              color={t.status === 'FAILED' ? 'error.main' : 'text.secondary'}
            >
              {imported && t.status === 'COMPLETED' ? 'Imported' : formatLabel(t.status)}
              {t.status === 'COMPLETED' ? ' · ' + t.normalizedCount + (t.normalizedCount === 1 ? ' result' : ' results') : ''}
            </Typography>
          </Stack>
          {t.errorSummary && (
            <Typography variant="body2" color="text.secondary">
              {t.errorSummary}
            </Typography>
          )}
        </Box>
      ))}
    </Stack>
  );
}

export default function ReviewHistory(props: Props) {
  const { summary, links, runId } = props;
  const reviews = useReviewOptions(
    summary.product.id,
    !!summary.ownerReviewEnabled,
    undefined,
    !runId
  );
  const reports = reviews.data?.recent.filter(r => r.archived || r.expiresAt > Date.now()) || [];
  const selected = summary.recentRuns.find(r => r.id === runId);
  const older = useQuery({
    queryKey: ['review-run', summary.product.id, runId],
    enabled: !!runId && !selected,
    retry: false,
    queryFn: async () => {
      const run = await getJson<ScanRun>('/scanner/runs/' + encodeURIComponent(runId));
      if (run.productProfileId !== summary.product.id || run.id !== runId)
        throw Error('Report unavailable');
      return run;
    },
    refetchInterval: q => (q.state.data && isActive(q.state.data) ? 5000 : false),
  });
  if (runId) {
    const run = selected || older.data;
    if (run) return <Report {...props} run={run} />;
    return (
      <ReviewPage parent={links.history} back="Review history" title="Saved report">
        {older.isLoading ? (
          <LinearProgress />
        ) : (
          <Alert severity="warning">This report is unavailable.</Alert>
        )}
      </ReviewPage>
    );
  }
  return (
    <ReviewPage
      parent={links.home}
      back="Technical reviews"
      title="Review history"
      sub="Open a report to see what was checked at the time."
    >
      <Split
        aside={
          <>
            <Typography component="h2" variant="h4">
              AI reviews
            </Typography>
            {reviews.isError ? (
              <Alert
                severity="warning"
                action={<Button onClick={() => void reviews.refetch()}>Retry</Button>}
              >
                Reports unavailable.
              </Alert>
            ) : reviews.isLoading ? (
              <LinearProgress />
            ) : reports.length ? (
              <Box>
                {reports.map(report => (
                  <Row
                    key={report.ref}
                    href={links.aiReport(report.ref) + '&origin=history'}
                    icon={<IconSparkles size={18} />}
                    title={
                      report.reviewAreas?.map(area => reviewAreaLabels[area]).join(', ') ||
                      (report.mode === 'SOURCE' ? 'Code review' : 'Saved findings')
                    }
                    hint={[
                      report.outcome || (report.started ? 'In progress' : 'Start not confirmed'),
                      report.archived ? 'Archived' : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  />
                ))}
              </Box>
            ) : (
              <Typography>No saved AI reviews.</Typography>
            )}
            <Button component={Link} href={links.list()}>
              Current findings
            </Button>
          </>
        }
      >
        <Typography variant="h4" component="h2">
          Recent checks
        </Typography>
        <Box>
          {summary.recentRuns.length ? (
            summary.recentRuns.map(run => (
              <Row
                key={run.id}
                href={links.run(run.id)}
                icon={isActive(run) ? <IconClock size={19} /> : <IconFileDescription size={19} />}
                title={runTitle(run, summary)}
                hint={[
                  when(run.completedAt || run.startedAt || run.createdAt),
                  partial(run) && run.status === 'COMPLETED'
                    ? 'Partial results'
                    : formatLabel(run.status),
                  run.toolRuns.map(t => t.toolName).join(', '),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              />
            ))
          ) : (
            <Typography>No completed or active checks yet.</Typography>
          )}
        </Box>
      </Split>
    </ReviewPage>
  );
}
function Report({ run, links, summary, risks, cancel, busy }: Props & { run: ScanRun }) {
  const running = isActive(run);
  const url = '/scanner/runs/' + encodeURIComponent(run.id);
  const comparison = useQuery({
    queryKey: ['run-comparison', summary.product.id, run.id],
    enabled: !running && run.status === 'COMPLETED',
    retry: false,
    queryFn: () => getJson<ScanComparison>(url + '/comparison'),
  });
  const results = useQuery({
    queryKey: ['review-results', summary.product.id, run.id],
    enabled: !running,
    retry: false,
    queryFn: () => getJson<NormalizedFinding[]>(url + '/findings'),
  });
  const change = comparison.data;
  const trusted =
    change?.scanRunId === run.id &&
    change.productProfileId === summary.product.id &&
    change.complete &&
    change.baselineScanRunId &&
    !partial(run);
  const groups: [string, NormalizedFinding[]][] = trusted
    ? [
        ['New', change.newlySeen],
        ['Still open', change.stillOpen],
        ['Returned', change.returned],
        ['Fixed', change.fixed],
      ]
    : [['Results', results.data || []]];
  return (
    <ReviewPage
      parent={links.history}
      back="Review history"
      title={runTitle(run, summary)}
      sub={when(run.startedAt || run.createdAt)}
    >
      <Split
        aside={
          <>
            <RunStatus run={run} />
            {running && !run.cancelRequested && (
              <Button color="error" disabled={busy} onClick={() => cancel(run.id)}>
                Cancel review
              </Button>
            )}
            <Button component={Link} href={links.list()}>
              Current findings
            </Button>
            {!running && (
              <Button component={Link} href={links.setup}>
                Choose new checks
              </Button>
            )}
          </>
        }
      >
        {running ? (
          <Alert severity="info">
            Checks are still in progress. You can leave and return to this report.
          </Alert>
        ) : (
          <>
            <Typography component="h2" variant="h4">
              {trusted ? 'Changes since the previous review' : 'Saved results'}
            </Typography>
            {trusted && (
              <Button
                component={Link}
                href={links.run(change.baselineScanRunId!)}
                sx={{ alignSelf: 'start' }}
              >
                Open comparison baseline
              </Button>
            )}
            {partial(run) || (change && !change.complete) || comparison.isError ? (
              <Alert severity="warning">
                {change?.incompleteReason || 'No reliable comparison available.'} Missing results do
                not verify fixes.
              </Alert>
            ) : null}
            {results.isError && !trusted ? (
              <Alert
                severity="warning"
                action={<Button onClick={() => void results.refetch()}>Retry</Button>}
              >
                Saved results unavailable.
              </Alert>
            ) : results.isLoading || comparison.isLoading ? (
              <LinearProgress />
            ) : groups.every(([, items]) => !items.length) ? (
              <Typography>No findings recorded for these checks.</Typography>
            ) : (
              groups.map(
                ([label, items]) =>
                  items.length > 0 && (
                    <Box key={label}>
                      <Typography variant="h5" mb={1}>
                        {label} · {items.length}
                      </Typography>
                      {items.map(f => {
                        const risk = risks.find(
                          r =>
                            r.currentFindingId === f.id ||
                            (!!f.fingerprint &&
                              r.fingerprint === f.fingerprint &&
                              r.sourceTool === f.sourceTool)
                        );
                        return (
                          <Box key={f.id} sx={{ borderTop: 1, borderColor: 'divider', py: 1.25 }}>
                            <Typography fontWeight={600}>{f.title}</Typography>
                            <Typography variant="body2" color="text.secondary">
                              {f.sourceTool} · {formatLabel(f.severity)}
                            </Typography>
                            <Typography variant="body2">
                              {f.businessRisk || f.description}
                            </Typography>
                            {risk && (
                              <Button
                                component={Link}
                                href={
                                  links.finding(risk.id) + '&fromRun=' + encodeURIComponent(run.id)
                                }
                              >
                                Open current finding
                              </Button>
                            )}
                          </Box>
                        );
                      })}
                    </Box>
                  )
              )
            )}
          </>
        )}
      </Split>
    </ReviewPage>
  );
}
