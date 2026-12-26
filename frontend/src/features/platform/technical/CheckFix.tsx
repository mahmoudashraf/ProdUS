import { Alert, Button, Checkbox, FormControlLabel, Typography } from '@mui/material';
import { useQueryClient, useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { demoCapabilities } from '../../../config/demoCapabilities';
import { getJson, postJson } from '../api';
import type { ScanRun, CheckFixesResponse } from '../types';
import type { DetailProps } from './FindingDetails';
import { ReviewPage, Split, Focus, Next } from './ReviewLayout';
import { RunStatus } from './ReviewHistory';
import SavedSecurityFix from './SavedSecurityFix';
import { fixed, open, isActive, partial, runTitle, when, statuses } from './reviews';

export default function CheckFix({
  risk,
  summary,
  links,
  href,
  runId,
}: DetailProps & { runId: string }) {
  const [confirmed, setConfirmed] = useState(false);
  const router = useRouter();
  const client = useQueryClient();
  const productId = summary.product.id;
  const source = summary.recentRuns.find(r => r.id === risk.lastSeenScanRunId);
  const tool = source?.toolRuns.find(
    t =>
      t.toolKey?.toLowerCase() === risk.sourceTool?.toLowerCase() ||
      t.toolName?.toLowerCase() === risk.sourceTool?.toLowerCase()
  );
  const canCheck =
    demoCapabilities.repeatChecks &&
    !!risk.sourceTool &&
    risk.currentState !== 'NEEDS_PROOF' &&
    !!(
      risk.workspaceId ||
      (source?.triggerType === 'HOSTED_SCAN' && !source.workspaceId && tool?.toolKey)
    );
  const active = summary.recentRuns.find(isActive);
  const report = useQuery({
    queryKey: ['review-run', productId, runId],
    enabled: !!runId,
    retry: false,
    queryFn: async () => {
      const run = await getJson<ScanRun>('/scanner/runs/' + encodeURIComponent(runId));
      if (run.productProfileId !== productId || run.id !== runId) throw Error('Check unavailable');
      return run;
    },
    refetchInterval: q => (q.state.data && isActive(q.state.data) ? 5000 : false),
  });
  const run = report.data;
  useEffect(() => {
    if (!run || isActive(run)) return;
    void client.invalidateQueries({ queryKey: ['scanner-current-risks', productId] });
    void client.invalidateQueries({ queryKey: ['scanner-summary', productId] });
    if (risk.workspaceId)
      void client.invalidateQueries({ queryKey: ['workspace-current-risks', risk.workspaceId] });
  }, [client, run, productId, risk.workspaceId]);
  const check = useMutation({
    retry: false,
    mutationFn: async () => {
      if (!confirmed || !canCheck || !open(risk) || active) throw Error('Check unavailable');
      if (risk.workspaceId)
        return postJson<CheckFixesResponse, object>(
          '/workspaces/' + risk.workspaceId + '/scanner/check-fixes',
          { riskThreadIds: [risk.id], mode: 'RELEVANT_TO_FIXES', authorizationConfirmed: true }
        );
      if (!source || !tool) throw Error('Missing check');
      const result = await postJson<ScanRun, object>('/scanner/runs/' + source.id + '/rescan', {
        toolKeys: [tool.toolKey],
        reason: 'Verify a fix for ' + risk.id,
      });
      return { queuedRuns: [result], skippedTargets: [] };
    },
    onSuccess: result => {
      void client.invalidateQueries({ queryKey: ['scanner-summary', productId] });
      if (result.queuedRuns.length === 1)
        router.replace(href + '&task=check&run=' + encodeURIComponent(result.queuedRuns[0]!.id));
    },
  });
  const complete =
    run && !isActive(run) && !partial(run) && run.toolRuns.some(t => t.status === 'COMPLETED');
  const proved = complete && fixed(risk) && risk.lastFixedScanRunId === run.id;
  const unresolved = complete && open(risk) && risk.lastSeenScanRunId === run.id;
  return (
    <ReviewPage title="Check a fix" parent={href} back="Finding" sub={risk.title}>
      <Split
        aside={
          <>
            <Typography component="h2" variant="h4">
              Last recorded result
            </Typography>
            <Typography>{statuses[risk.currentState]}</Typography>
            <Typography>
              {[
                risk.sourceTool,
                risk.affectedComponent,
                source && when(source.completedAt || source.createdAt),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Typography>
            {source && (
              <Button component={Link} href={links.run(source.id)}>
                Previous report
              </Button>
            )}
          </>
        }
      >
        {open(risk) && <SavedSecurityFix risk={risk} />}
        {runId ? (
          run ? (
            <>
              <RunStatus run={run} />
              {!isActive(run) && (
                <Alert severity={proved ? 'success' : unresolved ? 'warning' : 'info'}>
                  {proved
                    ? 'Fix verified.'
                    : unresolved
                      ? 'The check still found this issue.'
                      : 'This run has not confirmed a fix.'}
                </Alert>
              )}
              <Button component={Link} href={links.run(runId)}>
                Open report
              </Button>
            </>
          ) : (
            <Alert severity="info">
              {report.isError ? 'This check is unavailable.' : 'Loading check...'}
            </Alert>
          )
        ) : !open(risk) ? (
          <Typography>This finding is no longer open.</Typography>
        ) : active ? (
          <Focus kicker="Review in progress" title="Wait for the current results">
            <Next href={links.run(active.id)}>Follow progress</Next>
          </Focus>
        ) : !demoCapabilities.repeatChecks ? (
          <Focus title="Fix not verified" kicker="New evidence needed">
            <Typography>
              This demo cannot repeat the original check. Imported findings are recorded separately
              and do not prove that a fix worked.
            </Typography>
            <Next href={links.importReport}>Import report</Next>
            <Next href={links.history}>Review history</Next>
          </Focus>
        ) : !canCheck ? (
          <Focus title="A new report is needed" kicker="No repeatable check">
            <Typography>
              The original check cannot be repeated from this finding. Compare fresh evidence before
              marking it fixed.
            </Typography>
            <Next href={links.settings}>Choose a source or import a report</Next>
          </Focus>
        ) : (
          <Focus
            title={source ? runTitle(source, summary) : 'Assigned workspace'}
            kicker="Repeat the relevant check"
          >
            <Typography>
              {[risk.sourceTool, source?.runtimeTargetUrl || source?.containerImageRef]
                .filter(Boolean)
                .join(' · ')}{' '}
              may check more than the affected component. Only comparable results can verify this
              fix.
            </Typography>
            {risk.evidenceRequired && <Typography>{risk.evidenceRequired}</Typography>}
            <FormControlLabel
              control={
                <Checkbox checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
              }
              label="I’m authorized to repeat these checks on this source."
            />
            <Button
              variant="contained"
              disabled={!confirmed || check.isPending || !!check.data?.queuedRuns.length}
              onClick={() => check.mutate()}
            >
              Start check
            </Button>
          </Focus>
        )}
        {check.isError && (
          <Alert severity="warning">
            Start not confirmed. Check review history before trying again.
          </Alert>
        )}
        {check.data?.skippedTargets.map(t => (
          <Alert key={t.depth} severity="warning">
            {t.reason}
          </Alert>
        ))}
        {check.data && !check.data.queuedRuns.length && (
          <Alert severity="info">No check started. The finding remains open.</Alert>
        )}
        {check.data && check.data.queuedRuns.length > 1 && (
          <Next href={links.history}>Follow checks</Next>
        )}
      </Split>
    </ReviewPage>
  );
}
