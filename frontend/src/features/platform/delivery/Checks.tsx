import {
  Alert,
  Button,
  Checkbox,
  FormControlLabel,
  Stack,
  Typography,
  LinearProgress,
} from '@mui/material';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import { demoCapabilities } from '../../../config/demoCapabilities';
import { postJson } from '../api';
import { formatLabel } from '../PlatformComponents';
import { ReviewPage, Split, Next, Focus } from '../technical/ReviewLayout';
import SavedSecurityFix from '../technical/SavedSecurityFix';
import { fixed, open, reviewsFor, when } from '../technical/reviews';
import type { ScannerRiskThread, CheckFixesResponse } from '../types';

import { ErrorNotice } from './Controls';
import { proves, withoutTask } from './model';
import { RiskRow } from './Rows';
import type { Work, Props } from './useDelivery';

export default function Checks({
  w,
  targets,
  back,
}: {
  w: Work;
  targets: ScannerRiskThread[];
  back: string;
}) {
  const { links: l, progress, params: p } = w;
  const id = p.get('finding');
  const [allowed, set] = useState(false);
  const [full, choose] = useState(false);
  const active = targets.filter(open);
  const eligible = active.filter(
    r =>
      r.currentState !== 'NEEDS_PROOF' &&
      (r.sourceTool || r.currentFindingId || r.lastSeenScanRunId)
  );
  const rows = full ? active : eligible;
  const submit = useMutation({
    retry: false,
    mutationFn: async () => {
      if (!demoCapabilities.repeatChecks || !w.check || !allowed || w.checking || !rows.length)
        throw Error('Check not available.');
      const result = await postJson<CheckFixesResponse, object>(w.path + '/scanner/check-fixes', {
        authorizationConfirmed: true,
        riskThreadIds: rows.map(r => r.id),
        mode: full ? 'FULL_SUITE' : 'RELEVANT_TO_FIXES',
      });
      if (
        result.workspaceId !== w.workspace.id ||
        result.productProfileId !== w.product.id ||
        !Array.isArray(result.queuedRuns) ||
        !Array.isArray(result.skippedTargets)
      )
        throw Error('Start not confirmed. Review check history.');
      return result;
    },
    onSuccess: async () => {
      await Promise.all([progress.refetch(), w.refresh()]);
    },
  });
  const history = p.get('task') === 'progress';
  const runs = progress.data?.runs || [];
  const selected = submit.data?.queuedRuns.map(r => r.id);
  const confirmed = runs.filter(r => selected?.includes(r.runId));
  const fixedHere =
    selected?.length === confirmed.length &&
    !submit.data?.skippedTargets.length &&
    confirmed.every(
      run =>
        run.status === 'COMPLETED' &&
        run.completedTools === run.totalTools &&
        run.totalTools > 0 &&
        !run.failedTools &&
        !run.skippedTools &&
        !run.canceledTools
    ) &&
    rows.length === 0 &&
    !!id &&
    targets.some(r => fixed(r) && confirmed.some(run => proves(run, r)));
  const base = id ? withoutTask(l.home, p) : back;
  return (
    <ReviewPage
      parent={base}
      back={id ? 'Finding' : 'Findings'}
      title={
        history ? 'Check history' : submit.data ? 'Check result' : id ? 'Check fix' : 'Check fixes'
      }
      sub={w.workspace.name}
    >
      {id && !history && active[0] && <SavedSecurityFix risk={active[0]} />}
      {history ? (
        <History w={w} />
      ) : w.unavailable('check progress') ? (
        <Typography>Check history is unavailable. Retry before starting another check.</Typography>
      ) : submit.data ? (
        <>
          {submit.data.skippedTargets?.map(t => (
            <Alert severity="warning" key={t.depth + t.toolKeys.join(',') + t.reason}>
              {t.reason}
            </Alert>
          ))}
          {!fixedHere && submit.data.preview?.summary && (
            <Typography>{submit.data.preview.summary}</Typography>
          )}
          {!selected?.length ? (
            <Alert severity="warning">No check started. No fix was verified.</Alert>
          ) : (
            <>
              {confirmed.length !== selected.length && (
                <Alert
                  severity="info"
                  action={<Button onClick={() => void progress.refetch()}>Refresh</Button>}
                >
                  Requested. Waiting for the check record.
                </Alert>
              )}
              {fixedHere && (
                <Focus kicker="Fix verified" tone="success" title={targets[0]!.title}>
                  <Typography>
                    The issue no longer appeared in this check. Delivery still requires a separate
                    decision.
                  </Typography>
                  <Stack direction="row" flexWrap="wrap" gap={1}>
                    <Next href={l.proof('acceptance')}>Review delivery</Next>
                    <Button component={Link} href={l.home}>
                      Return to {w.workspace.name}
                    </Button>
                  </Stack>
                </Focus>
              )}
              <History w={w} ids={selected} summarized={!!fixedHere} />
            </>
          )}
          <Button component={Link} href={l.progress}>
            All checks
          </Button>
        </>
      ) : w.checking ? (
        <Next href={l.progress}>Follow progress</Next>
      ) : !active.length ? (
        <Typography>No open finding selected.</Typography>
      ) : (
        <Split
          aside={
            <>
              <Typography variant="h4">What changes</Typography>
              <Typography>
                Only comparable results can verify a fix. Accepting delivery is a separate decision.
              </Typography>
              <Button component={Link} href={l.proof('proof')}>
                Review proof
              </Button>
              <Button component={Link} href={l.progress}>
                Check history
              </Button>
            </>
          }
        >
          <Focus
            title={active.length === 1 ? active[0]!.title : rows.length + ' findings selected'}
            kicker={!demoCapabilities.repeatChecks ? 'Not verified' : full ? 'Full review' : 'Relevant checks only'}
          >
            {active.map(r => (
              <Typography key={r.id}>
                {[
                  active.length > 1 && r.title,
                  r.sourceTool,
                  r.affectedComponent,
                  r.sourceRuleId,
                  r.evidenceRequired,
                  !full && !eligible.includes(r) && 'Needs separate proof',
                ]
                  .filter(Boolean)
                  .join(' · ')}
                {r.lastSeenScanRunId && (
                  <Button component={Link} href={reviewsFor(w.product.id).run(r.lastSeenScanRunId)}>
                    Previous report
                  </Button>
                )}
              </Typography>
            ))}
          </Focus>
          {!demoCapabilities.repeatChecks && (
            <>
              <Alert severity="info">
                This demo cannot repeat the original check. Importing findings does not verify a fix.
              </Alert>
              <Next href={reviewsFor(w.product.id).importReport}>Import report</Next>
            </>
          )}
          {w.check && demoCapabilities.repeatChecks && (
            <>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={full}
                    onChange={(_, value) => {
                      choose(value);
                      set(false);
                    }}
                  />
                }
                label="Run the full suite instead"
              />
              <Typography color="text.secondary">
                {full
                  ? 'This runs broader checks on the connected source, not just the selected issues.'
                  : 'A tool may need to review more than the affected component.'}
              </Typography>
              <FormControlLabel
                control={<Checkbox checked={allowed} onChange={(_, value) => set(value)} />}
                label="I’m authorized to repeat these checks on this source."
              />
              <ErrorNotice error={submit.error} />
              <Button
                variant="contained"
                onClick={() => submit.mutate()}
                disabled={!rows.length || !allowed || submit.isPending}
              >
                {submit.isPending ? 'Starting…' : full ? 'Start full review' : 'Start check'}
              </Button>
            </>
          )}
        </Split>
      )}
    </ReviewPage>
  );
}

function History({ w, ids, summarized }: Props & { ids?: string[]; summarized?: boolean }) {
  const { progress, links: l } = w;
  const runs = progress.data?.runs.filter(r => !ids || ids.includes(r.runId));
  if (progress.isError) return null;
  return (
    <Stack gap={2}>
      {w.checking && <LinearProgress aria-label="Checking fixes" />}
      {!runs?.length && !ids && <Typography>No checks recorded yet.</Typography>}
      {runs?.map(run => {
        const findings = w.risks.filter(r => run.riskThreadIds.includes(r.id));
        return (
          <Stack key={run.runId} gap={1} borderTop={1} borderColor="divider" pt={2}>
            <Typography variant="h4">
              {run.mode === 'FULL_SUITE' ? 'Full review' : 'Targeted check'} ·{' '}
              {formatLabel(run.status)}
            </Typography>
            <Typography>
              {when(run.completedAt || run.startedAt || run.createdAt)} · {run.completedTools} of{' '}
              {run.totalTools} checks completed
            </Typography>
            {run.failureSummary && <Alert severity="warning">{run.failureSummary}</Alert>}
            {findings
              .filter(r => !summarized || !proves(run, r))
              .map(r => (
                <Stack key={r.id}>
                  {proves(run, r) ? (
                    <Alert severity="success">Fix verified by this check.</Alert>
                  ) : (
                    run.status === 'COMPLETED' && (
                      <Typography>
                        {open(r) && r.lastSeenScanRunId === run.runId
                          ? 'The check still found this issue.'
                          : 'This check does not confirm a fix.'}
                      </Typography>
                    )
                  )}
                  <RiskRow risk={r} href={l.finding(r.id)} />
                </Stack>
              ))}
            <details open={!!ids}>
              <summary>Check details</summary>
              {run.toolRuns?.map(t => (
                <Typography key={t.toolKey}>
                  {t.toolName || t.toolKey} · {formatLabel(t.status)}
                </Typography>
              ))}
              {Array.from(new Set([...run.hints, ...run.limitations])).map(v => (
                <Typography key={v}>{v}</Typography>
              ))}
              <Button component={Link} href={reviewsFor(w.product.id).run(run.runId)}>
                Open report
              </Button>
              {run.comparisonBaseRunId && (
                <Button
                  component={Link}
                  href={reviewsFor(w.product.id).run(run.comparisonBaseRunId)}
                >
                  Comparison report
                </Button>
              )}
            </details>
          </Stack>
        );
      })}
    </Stack>
  );
}
