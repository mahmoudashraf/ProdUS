import {
  Alert,
  Button,
  Checkbox,
  Divider,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { citationLabel } from '../review/sourceFindings';

import { FixVerification } from './FixVerification';
import { title, type Context, type Entry, type Journey } from './journey';
import { PlanEditor, type Step } from './PlanEditor';
import { conflictingReviewLinks, WorkEvidence } from './WorkEvidence';
import { baseline, type Task, Verification, verificationStatus } from './WorkProof';

function workspacePath(product: string, workspace: string) {
  return '/products/' + product + '?tab=workspaces&workspace=' + encodeURIComponent(workspace);
}

function ServicePreview({ j, step }: { j: Journey; step: Step }) {
  const milestone = step.expectedMilestone;
  const note =
    step.observation ||
    j.entries.some(e => e.kind === 'finding' && step.evidenceRefs?.includes('e' + e.version));
  return (
    <>
      <Typography>
        {step.createMilestone ? 'One new milestone' : 'Existing service: no new milestone'} ·{' '}
        {step.selected?.map(r => r.title).join(', ') ||
          (note ? 'Review finding included' : 'No findings selected')}
      </Typography>
      {step.createMilestone && (
        <Typography variant="body2">
          {milestone && (milestone.title !== step.title || milestone.proof !== step.proof)
            ? 'Milestone: ' + milestone.title + '. Proof: ' + milestone.proof + '.'
            : 'The new service adds one milestone with this task title and proof.'}{' '}
          No due date will be set.
        </Typography>
      )}
      {j.product && step.workspace && (
        <Button
          component={Link}
          sx={{ alignSelf: 'flex-start' }}
          href={workspacePath(j.product, step.workspace) + '&workspaceView=services'}
        >
          View workspace services
        </Button>
      )}
    </>
  );
}

export function Assignment({ j, task }: { j: Journey; task: Task }) {
  const key = task.entry.version + ':' + task.step.ref;
  const currentLink = j.linkedServices?.[key];
  const note =
    task.step.observation ||
    j.entries.some(e => e.kind === 'finding' && task.step.evidenceRefs?.includes('e' + e.version));
  const { receipt, step, workspace } = task;
  const path = workspace && j.product ? workspacePath(j.product, workspace) : undefined;
  const { milestones, risks } = receipt ?? {};
  return (
    <>
      {receipt?.state === 'brief-ready' && !step.workspace ? (
        <Typography fontWeight={600}>DIY brief ready</Typography>
      ) : receipt?.state === 'assigned' && path && milestones && risks ? (
        <>
          <Typography fontWeight={600}>
            {milestones.length || risks.length
              ? 'Assigned to '
              : 'Brief linked to existing service: '}
            {step.serviceName}
          </Typography>
          <Typography>
            {risks.length
              ? 'Findings linked: ' +
                risks
                  .map(id => step.selected?.[step.risks?.indexOf(id) ?? -1]?.title ?? id)
                  .join(', ')
              : note
                ? 'Review finding included'
                : 'No scanner findings linked'}
          </Typography>
          {j.linkedServices && !currentLink && (
            <Alert severity="warning">
              The original assignment is no longer active. These details are historical.
            </Alert>
          )}
          {currentLink && (
            <Button
              component={Link}
              href={path + '&workspaceView=services&item=' + encodeURIComponent(currentLink.module)}
            >
              {currentLink.lead ? 'Service lead: ' + currentLink.lead : 'Choose the service lead'}
            </Button>
          )}
          <Typography>
            {milestones.length
              ? 'Milestone created: ' + (step.expectedMilestone?.title ?? step.title)
              : 'Existing service: no new milestone'}
          </Typography>
          {!!milestones.length && (
            <>
              <Typography variant="body2" color="text.secondary">
                Milestone ID: {milestones.join(', ')}
              </Typography>
            </>
          )}
          {milestones.map(id => {
            const current = j.milestones?.[id];
            return (
              <Typography key={id} variant="body2">
                {current
                  ? 'Current milestone: ' +
                    current.title +
                    ' · ' +
                    title(current.status.toLowerCase().replaceAll('_', ' '))
                  : 'Current milestone status unavailable.'}
                {current?.changed &&
                  ' The milestone changed. Check against the original agreement.'}
              </Typography>
            );
          })}
          <Stack direction="row" flexWrap="wrap">
            <Button component={Link} href={path}>
              Open workspace
            </Button>
            <Button component={Link} href={path + '&workspaceView=services'}>
              View services
            </Button>
            <Button component={Link} href={path + '&workspaceView=proof&workspaceProofView=steps'}>
              View milestones
            </Button>
            {(!!risks.length || !!(note && currentLink)) && (
              <Button
                component={Link}
                href={path + '&workspaceView=proof&workspaceProofView=findings'}
              >
                View linked findings
              </Button>
            )}
          </Stack>
        </>
      ) : (
        <Alert severity="warning">Receipt unavailable. Check saved work before trying again.</Alert>
      )}
    </>
  );
}

function AppliedStep({
  j,
  go,
  busy,
  save,
  entry,
  step,
}: Pick<Context, 'j' | 'go' | 'busy' | 'save'> & { entry: Entry; step: Step }) {
  const task = baseline(j, entry, step);
  return (
    <>
      <Verification j={j} task={task} />
      <Assignment j={j} task={task} />
      {task.fix && (
        <details open={verificationStatus(task) === 'unverified' || undefined}>
          <summary style={{ cursor: 'pointer' }}>Check a newer code version</summary>
          <FixVerification task={task} busy={busy} save={save} />
        </details>
      )}
      <Button
        sx={{ alignSelf: 'flex-start' }}
        aria-label={'Check this task: ' + step.title}
        onClick={() => go('proof:' + entry.version + ':' + step.ref)}
      >
        Check this task
      </Button>
    </>
  );
}

function ApprovalActions({
  j,
  busy,
  save,
  approval,
  conflict,
}: Pick<Context, 'j' | 'busy' | 'save'> & { approval: Entry; conflict: boolean }) {
  const expires = Number(approval.data.expires);
  const [expired, setExpired] = useState(() => expires <= Date.now());
  useEffect(() => {
    if (!expires || expired) return;
    const timer = setTimeout(() => setExpired(true), expires - Date.now());
    return () => clearTimeout(timer);
  }, [expires, expired]);

  return (
    <>
      {expired ? (
        <Alert severity="warning">Approval expired. Prepare a new preview to continue.</Alert>
      ) : expires ? (
        <Typography>Approval expires {new Date(expires).toLocaleString()}</Typography>
      ) : null}
      <Button
        variant="contained"
        disabled={busy || !j.flags.execution || expired || conflict}
        onClick={() => {
          if (expires <= Date.now()) setExpired(true);
          else save('apply', { approval: approval.version }, 'apply');
        }}
      >
        Apply approved changes
      </Button>
      <Button disabled={busy} onClick={() => save('cancel', {})}>
        Withdraw approval
      </Button>
    </>
  );
}

function SavedPlans({ j, go, version }: Pick<Context, 'j' | 'go'> & { version?: number }) {
  const plans = j.entries.filter(e => e.kind === 'apply');
  if (!plans.some(e => e.version !== version)) return null;
  return (
    <TextField
      select
      label="Saved work"
      value={version ?? ''}
      onChange={e => go('apply:' + e.target.value)}
    >
      {plans.reverse().map(e => (
        <MenuItem key={e.version} value={e.version}>
          {e.version}. {(e.data.steps as Step[])[0]?.title} ·{' '}
          {new Date(e.time).toLocaleDateString()}
        </MenuItem>
      ))}
    </TextField>
  );
}

export function WorkReview(context: Context) {
  const { j, go, save, busy, page, source } = context;
  const [included, setIncluded] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const latest = j.entries.findLast(e =>
    ['preview', 'approve', 'apply', 'cancel'].includes(e.kind)
  );
  const record = source?.kind === page ? source : latest;
  // A reload can land on the previous URL after a successful write. Resume from
  // the journal, never from a similarly named step in an earlier application.
  if (!record || record.kind !== page) {
    return (
      <>
        {record?.kind === 'apply' ? (
          <Alert
            severity="info"
            action={<Button onClick={() => go('apply:' + record.version)}>View saved work</Button>}
          >
            Work was already saved. No changes were repeated.
          </Alert>
        ) : record?.kind === 'approve' || record?.kind === 'preview' ? (
          <Button onClick={() => go(record.kind)}>
            {record.kind === 'approve' ? 'Review approved work' : 'Review changes'}
          </Button>
        ) : (
          <>
            {record?.kind === 'cancel' && (
              <Alert severity="info">Approval withdrawn. No work was applied.</Alert>
            )}
            <Button onClick={() => go('plan')}>Prepare work</Button>
          </>
        )}
        {record?.kind !== 'apply' && <SavedPlans j={j} go={go} />}
      </>
    );
  }

  const steps = record.data.steps as Step[];
  const current = record.version === j.version;
  const previewing = page === 'preview' && current;
  if (editing && previewing) {
    return <PlanEditor {...context} steps={steps} onCancel={() => setEditing(false)} />;
  }

  // JourneyWork applies only the immediately preceding approval.
  const approval =
    page === 'approve'
      ? record
      : page === 'apply'
        ? j.entries.find(e => e.version === record.version - 1 && e.kind === 'approve')
        : undefined;
  const preview =
    page === 'preview'
      ? record
      : j.entries.find(e => e.version === approval?.data.preview && e.kind === 'preview');
  const original = (preview?.data.steps as Step[] | undefined) ?? steps;
  const selected = previewing ? steps.filter(s => included.includes(s.ref)) : steps;
  const conflict =
    current && page !== 'apply' && conflictingReviewLinks(j, context.review, selected);
  const excluded = original.filter(s => !selected.some(item => item.ref === s.ref));
  const missing = excluded.filter(s => selected.some(item => item.dependsOn.includes(s.ref)));
  const checks =
    page === 'apply' ? steps.map(step => verificationStatus(baseline(j, record, step))) : [];
  const codeCount = checks.filter(s => s === 'code').length;
  const observed = checks.filter(s => s === 'observation').length;
  const revision = record.data.revision ?? preview?.data.revision;
  return (
    <>
      {!!checks.length && (
        <Typography variant="h5" role="status">
          {codeCount > 0 &&
            codeCount + (codeCount === 1 ? ' code fix verified' : ' code fixes verified') + ' · '}
          {observed > 0 && observed + ' verified by observation · '}
          {checks.length - codeCount - observed} unverified
        </Typography>
      )}
      {page === 'apply' && <SavedPlans j={j} go={go} version={record.version} />}
      <Typography variant="body2" color="text.secondary">
        {page === 'apply' ? 'Saved work' : page === 'approve' ? 'Approval' : 'Preview'}{' '}
        {record.version}
        {revision ? ' · Version: ' + revision : ''}
      </Typography>
      {steps.map((s, i) => (
        <Stack key={s.ref} spacing={1}>
          {i > 0 && <Divider />}
          <Typography variant="subtitle2">
            Priority {original.findIndex(item => item.ref === s.ref) + 1 || i + 1}
            {s.kind && ' · ' + title(s.kind)}
          </Typography>
          <Typography variant="h4">{s.title}</Typography>
          <Typography>
            {s.assignee} ·{' '}
            {s.serviceName ? s.workspaceName + ' / ' + s.serviceName : 'Do it yourself'}
          </Typography>
          <Typography>Proof: {s.proof}</Typography>
          <WorkEvidence j={j} refs={s.evidenceRefs ?? []} />
          {(!!s.observation || !!s.dependsOn.length) && (
            <details open={page !== 'apply' || undefined}>
              <summary style={{ cursor: 'pointer' }}>Sources and dependencies</summary>
              {s.observation && (
                <Typography>Linked to one saved observation. Not a confirmed incident.</Typography>
              )}
              {Array.isArray(s.observation?.citations) && (
                <Typography variant="body2">{citationLabel(s.observation.citations)}</Typography>
              )}
              {!!s.dependsOn.length && (
                <Typography>
                  Requires:{' '}
                  {s.dependsOn
                    .map(ref => steps.find(item => item.ref === ref)?.title ?? ref)
                    .join(', ')}
                </Typography>
              )}
            </details>
          )}
          {page === 'apply' ? (
            <AppliedStep j={j} go={go} busy={busy} save={save} entry={record} step={s} />
          ) : s.serviceName ? (
            <ServicePreview j={j} step={s} />
          ) : null}
          {previewing && (
            <FormControlLabel
              label={'Include ' + s.ref}
              control={
                <Checkbox
                  disabled={busy}
                  checked={included.includes(s.ref)}
                  onChange={(_, v) =>
                    setIncluded(v ? [...included, s.ref] : included.filter(k => k !== s.ref))
                  }
                />
              }
            />
          )}
        </Stack>
      ))}
      {!!excluded.length && (
        <Typography>Excluded: {excluded.map(s => s.title).join('; ')}</Typography>
      )}
      {!!missing.length && (
        <Alert severity="warning">
          Include the required tasks or exclude their dependent tasks:{' '}
          {missing.map(s => s.title).join('; ')}
        </Alert>
      )}
      <Alert severity="info">No other findings, invitations, charges or release.</Alert>
      {conflict && (
        <Alert severity="warning">
          A selected finding is unavailable or linked more than once. Revise the plan before
          continuing.
        </Alert>
      )}
      {page !== 'apply' && !current && (
        <>
          <Alert severity="warning">
            This plan is no longer current. Review the latest decision before continuing.
          </Alert>
          <Button onClick={() => go('home')}>Review latest decision</Button>
        </>
      )}
      {current && page !== 'apply' && !j.flags.execution && (
        <Alert severity="info">Approval and execution are paused.</Alert>
      )}
      {previewing && (
        <>
          <Button
            variant="contained"
            disabled={
              !selected.length || busy || !j.flags.execution || !!missing.length || conflict
            }
            onClick={() =>
              save(
                'approve',
                { preview: record.version, selected: selected.map(s => s.ref) },
                'approve'
              )
            }
          >
            Approve selected work
          </Button>
          <Button disabled={busy} onClick={() => setEditing(true)}>
            Edit plan
          </Button>
        </>
      )}
      {page === 'approve' && current && (
        <ApprovalActions {...context} approval={record} conflict={conflict} />
      )}
      {page === 'apply' && <Button onClick={() => go('proof')}>Check the result</Button>}
    </>
  );
}
