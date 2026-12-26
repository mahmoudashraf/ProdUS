import {
  Button,
  Checkbox,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useContext, useState } from 'react';

import { isInventory, isCommit, isReviewArea, type FixComparison } from '../review/reviewModel';
import type { SourceCitation } from '../review/sourceFindings';

import { FormMemory } from './Controls';
import { FixVerification } from './FixVerification';
import { last, title, today, type Context, type Entry, type Journey } from './journey';
import type { Step } from './PlanEditor';
import { WorkEvidence } from './WorkEvidence';

type Receipt = {
  state: string;
  workspace?: string;
  milestones?: string[];
  risks?: string[];
};

// Match the task/evidence pairs in ValidationRules.proof, never the wording of a note.
const topicsByKind: Record<string, string[]> = {
  test: ['demand', 'retention'],
  operations: ['operations', 'recovery'],
  fix: ['delivery', 'recovery'],
};

export function proofTopics(
  entries: Entry[],
  step: Pick<Step, 'kind' | 'observation' | 'evidenceRefs' | 'technicalCheck'>
) {
  const technical =
    step.kind === 'test' &&
    (step.technicalCheck ||
      step.observation ||
      entries.some(e => e.kind === 'finding' && step.evidenceRefs?.includes('e' + e.version)));
  return topicsByKind[technical ? 'fix' : step.kind] ?? [];
}

function utcDate(time: number) {
  const date = new Date(time);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : '';
}

// A single source check must account for the entire issue assigned to this task.
// Planning eligibility can lapse after application; the journal retains the original citation.
type Issue = Omit<FixComparison, 'target'> & { originalReview: unknown };

function fixIssue(j: Journey, entry: Entry, step: Step): Issue | undefined {
  const label = entry.data.revision;
  const goal = last(j, 'goal');
  const refs = step.evidenceRefs;
  if (
    !j.id ||
    !j.product ||
    entry.kind !== 'apply' ||
    step.kind !== 'fix' ||
    'observation' in step ||
    !goal ||
    entry.data.scope !== goal.version ||
    !Array.isArray(refs) ||
    typeof label !== 'string' ||
    label !== goal.data.revision
  )
    return;
  const linked = j.entries.filter(e => e.version < entry.version && refs.includes('e' + e.version));
  const findings = linked.filter(e => e.kind === 'finding');
  const note = findings[0];
  if (
    linked.length !== refs.length ||
    findings.length !== 1 ||
    !note ||
    note.version <= goal.version
  )
    return;
  const { repository, revision, text, citations, basis } = note.data;
  const matches =
    'findingRevision' in entry.data
      ? entry.data.findingRevision === revision &&
        typeof note.data.identity === 'string' &&
        entry.data.findingIdentity === note.data.identity
      : /^[a-f0-9]{7,40}$/.test(label) &&
        typeof revision === 'string' &&
        revision.startsWith(label);
  const citation: SourceCitation | undefined = Array.isArray(citations) ? citations[0] : undefined;
  if (
    (basis != null && basis !== 'owner') ||
    !isCommit(revision) ||
    !matches ||
    typeof repository !== 'string' ||
    !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(repository) ||
    typeof text !== 'string' ||
    !text.trim() ||
    !citation ||
    !Number.isSafeInteger(citation.step) ||
    citation.step < 0 ||
    !Number.isSafeInteger(citation.index) ||
    citation.index < 0 ||
    !Number.isSafeInteger(citation.line) ||
    citation.line < 1 ||
    typeof citation.path !== 'string' ||
    !citation.path.trim() ||
    isInventory(citation.topic) ||
    citation.topic === 'OVERVIEW' ||
    !isReviewArea(citation.topic)
  )
    return;
  return {
    originalReview: note.data.review,
    journey: j.id,
    work: entry.version,
    step: step.ref,
    note: note.version,
    baseline: revision,
    repository,
    text,
    title: step.title,
    proof: step.proof,
    topic: citation.topic,
    path: citation.path,
    line: citation.line,
  };
}

export function baseline(j: Journey, entry: Entry, step: Step) {
  const receipt = (entry.data.receipts as Record<string, Receipt> | undefined)?.[step.ref];
  const workspace =
    receipt?.state === 'assigned' && receipt.workspace === step.workspace && j.product
      ? receipt.workspace
      : undefined;
  const ready = workspace
    ? Array.isArray(receipt?.milestones) && Array.isArray(receipt?.risks)
    : receipt?.state === 'brief-ready' && !step.workspace;
  const revision = typeof entry.data.revision === 'string' ? entry.data.revision : '';
  const assigned = utcDate(entry.time);
  const original = j.entries.findLast(e => e.kind === 'goal' && e.version < entry.version);
  const goal = String(original?.data.goal ?? '');
  const scope = entry.data.scope ?? original?.version;
  const topics = proofTopics(j.entries, step);
  let issue = '';
  if (!ready || !assigned || !revision || !original || !topics.length)
    issue = 'The original assignment or version is unavailable. This task remains unverified.';
  else if (
    original.version !== scope ||
    original !== last(j, 'goal') ||
    original.data.revision !== revision
  )
    issue = 'The goal or version has changed. This review only applies to the earlier decision.';

  const end = today();
  const facts = issue
    ? []
    : j.entries
        .filter(e => {
          if (e.kind !== 'fact' || e.version <= entry.version) return false;
          const { date, kind, topic, scope: factScope, revision: factRevision } = e.data;
          return (
            kind === 'observed' &&
            (!j.releaseScope || !e.data.code || j.releaseScope.code === e.data.code) &&
            topics.includes(String(topic)) &&
            (factScope == null || factScope === scope) &&
            (factRevision == null || factRevision === revision) &&
            typeof date === 'string' &&
            date >= assigned &&
            date <= end &&
            utcDate(Date.parse(date)) === date
          );
        })
        .reverse();
  const reviews = j.entries
    .filter(
      e =>
        e.kind === 'proof' &&
        e.version > entry.version &&
        e.data.work === entry.version &&
        e.data.step === step.ref
    )
    .reverse();
  return {
    entry,
    step,
    product: j.product,
    fix:
      !issue && j.flags.enabled && j.flags.drafts && j.flags.execution && !j.closed && !j.optedOut
        ? fixIssue(j, entry, step)
        : undefined,
    receipt,
    workspace,
    revision,
    pins: j.releaseScope?.revisions,
    assigned,
    stale: j.readiness?.staleChecks.includes(entry.version + ':' + step.ref) ?? false,
    goal,
    topics,
    issue,
    facts,
    reviews,
  };
}
export type Task = ReturnType<typeof baseline>;

export function Observation({ fact }: { fact: Entry }) {
  const { topic, date, source, direction, limits } = fact.data;
  return (
    <Typography variant="body2" color="text.secondary">
      {title(String(topic))} · {String(date)} · {String(source || 'Source unavailable')} ·{' '}
      {title(String(direction || 'unknown'))}
      {limits ? ' · Limits: ' + limits : ''}
    </Typography>
  );
}

export function verificationStatus(task: Task, review = task.reviews[0]) {
  if (
    !review ||
    task.issue ||
    task.stale ||
    review.data.status !== 'fixed' ||
    review.data.comparable !== true
  )
    return 'unverified';
  const { baseline, target, accept, fact } = review.data;
  if (review.data.review != null) {
    return task.step.kind === 'fix' &&
      accept === true &&
      isCommit(baseline) &&
      (baseline === task.entry.data.findingRevision ||
        baseline === task.revision ||
        (task.revision.length >= 7 && baseline.startsWith(task.revision))) &&
      isCommit(target) &&
      target !== baseline
      ? 'code'
      : 'unverified';
  }
  return task.revision &&
    task.facts.some(
      e =>
        e.version === fact &&
        e.version < review.version &&
        e.data.direction === 'supports' &&
        (target === task.revision ||
          (isCommit(target) && e.data.checkedRevision === target && !!e.data.code))
    )
    ? 'observation'
    : 'unverified';
}

export function Verification({
  j,
  task,
  detailed,
}: {
  j: Journey;
  task: Task;
  detailed?: boolean;
}) {
  const { reviews, facts } = task;
  const verified = verificationStatus(task);
  if (!reviews.length) return <Typography variant="body2">Verification: Unverified</Typography>;
  return (
    <>
      {verified === 'code' && (
        <Typography fontWeight={600}>Code fix verified. Live behavior was not checked.</Typography>
      )}
      {verified === 'observation' && (
        <Typography fontWeight={600}>Verified by observation for this version.</Typography>
      )}
      {(detailed ? reviews : reviews.slice(0, 1)).map((review, i) => {
        const { fact, coverage, status, target, comparable, baseline, path, line, reviewer } =
          review.data;
        const evidence = facts.find(e => e.version === fact && e.version < review.version);
        const source = review.data.review;
        const historical = status === 'fixed' && verificationStatus(task, review) === 'unverified';
        return (
          <Stack key={review.version} spacing={0.5}>
            {detailed && (
              <Typography variant="subtitle2">
                {i ? 'Earlier review' : 'Latest review'} · {utcDate(review.time)} · Version:{' '}
                {String(target || 'Not recorded')}
              </Typography>
            )}
            {historical && (
              <Typography fontWeight={600} variant="body2">
                Unverified for this decision. The earlier result no longer applies.
              </Typography>
            )}
            <Typography variant="body2" color={historical ? 'text.secondary' : 'text.primary'}>
              {historical && (detailed || source != null)
                ? 'Previously recorded: '
                : 'Verification: '}
              {title(String(status || 'unverified'))}. {String(coverage || 'No checks recorded')}
            </Typography>
            {source != null && (
              <Stack spacing={0.5}>
                <Typography variant="body2">
                  Source only · {String(path)}:{String(line)} ·{' '}
                  {comparable === true ? 'Comparable' : 'Not comparable'}
                </Typography>
                <Typography variant="body2">Baseline: {String(baseline)}</Typography>
                <Typography variant="body2">Checked commit: {String(target)}</Typography>
                {detailed && (
                  <Typography variant="body2" color="text.secondary">
                    Review: {String(source)} · Reviewer: {String(reviewer)}
                  </Typography>
                )}
              </Stack>
            )}
            {fact != null && <WorkEvidence j={j} refs={['e' + fact]} />}
            {detailed && evidence && <Observation fact={evidence} />}
          </Stack>
        );
      })}
    </>
  );
}

type ProofProps = Pick<Context, 'save' | 'busy'> & {
  task: Task;
  fact: Entry | undefined;
};

export function ProofForm(props: ProofProps) {
  return (
    <>
      <FixVerification task={props.task} save={props.save} busy={props.busy} />
      <details open={verificationStatus(props.task) === 'unverified' || undefined}>
        <summary style={{ cursor: 'pointer' }}>Record a manual check</summary>
        <Typography variant="body2" sx={{ my: 2 }}>
          This is a new check. Confirm the version before saving your result.
        </Typography>
        <ManualProof {...props} />
      </details>
    </>
  );
}

function ManualProof({ task, fact, save, busy }: ProofProps) {
  const memory = useContext(FormMemory);
  const key = memory?.step + ':review:' + task.entry.version + ':' + task.step.ref;
  const previous = memory?.drafts.get(key);
  const checked = fact?.data.checkedRevision;
  const current = isCommit(checked) && task.pins?.includes(checked) ? checked : undefined;
  const [target, setTarget] = useState(String(previous?.target ?? current ?? task.revision));
  const [coverage, setCoverage] = useState(String(previous?.coverage ?? ''));
  const [status, setStatus] = useState('unverified');
  const [agree, setAgree] = useState(false);
  const oldCommit =
    /^[a-f0-9]{7,40}$/.test(task.revision) &&
    !!task.pins?.length &&
    !task.pins.some(pin => pin.startsWith(task.revision));
  const same = target.trim() === current || (!oldCommit && target.trim() === task.revision);
  const missingCommit = !!task.product && isCommit(target.trim()) && task.pins?.length === 0;
  const supports = fact?.data.direction === 'supports';
  const fixed = status === 'fixed';
  const blocked =
    busy ||
    !fact ||
    !coverage.trim() ||
    !target.trim() ||
    (!same && status !== 'unverified') ||
    (fixed && (missingCommit || !supports || !agree));
  return (
    <Stack
      component="form"
      spacing={2}
      onSubmit={event => {
        event.preventDefault();
        if (blocked || !fact) return;
        save('proof', {
          work: task.entry.version,
          step: task.step.ref,
          fact: fact.version,
          target: target.trim(),
          coverage: coverage.trim(),
          status,
          accept: fixed && agree,
        });
      }}
    >
      <TextField
        required
        label="Version checked"
        name="target"
        value={target}
        onChange={e => {
          setAgree(false);
          setTarget(e.target.value);
          memory?.drafts.set(key, { target: e.target.value, coverage });
        }}
        helperText={
          missingCommit
            ? 'Reconnect this commit before confirming a fix.'
            : !same && 'A different version can only be recorded as unverified.'
        }
        slotProps={{ htmlInput: { maxLength: 120 } }}
      />
      <TextField
        required
        multiline
        minRows={3}
        label="What did you verify?"
        name="coverage"
        value={coverage}
        onChange={e => {
          setCoverage(e.target.value);
          memory?.drafts.set(key, { target, coverage: e.target.value });
        }}
        slotProps={{ htmlInput: { maxLength: 600 } }}
      />
      <TextField
        required
        select
        label="Outcome"
        name="status"
        value={status}
        onChange={e => {
          setStatus(e.target.value);
          setAgree(false);
        }}
        helperText={
          !fact
            ? 'Add or select an observation above to record a result.'
            : !supports && 'Only a supporting observation can confirm a fix.'
        }
      >
        {['unverified', 'still-open', 'fixed', 'new', 'reopened'].map(value => (
          <MenuItem key={value} value={value}>
            {title(value)}
          </MenuItem>
        ))}
      </TextField>
      <FormControlLabel
        label="I checked the same version and accept this evidence as proof of the fix"
        control={
          <Checkbox
            disabled={!fixed || !same || missingCommit || !supports}
            checked={agree}
            onChange={(_, v) => setAgree(v)}
          />
        }
      />
      <Button type="submit" variant="contained" disabled={blocked} sx={{ alignSelf: 'flex-start' }}>
        Record my review
      </Button>
    </Stack>
  );
}
