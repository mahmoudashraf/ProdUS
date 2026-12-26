import {
  Button,
  Alert,
  Checkbox,
  FormControlLabel,
  TextField,
  MenuItem,
  Stack,
  Typography,
} from '@mui/material';
import { IconClipboardCheck, IconFileCheck } from '@tabler/icons-react';
import Link from 'next/link';
import { useState } from 'react';

import { formatLabel } from '../PlatformComponents';
import { Next, ReviewPage, Row, Split } from '../technical/ReviewLayout';
import { when, open } from '../technical/reviews';
import type { AcceptanceCriterion, AutomatedCheck, EvidenceRequirement } from '../types';

import { Blocked } from './Controls';
import { missing } from './model';
import { Section, RiskRow } from './Rows';
import type { Props, Work } from './useDelivery';

export default function Acceptance({ w }: Props) {
  const { data: d, links: l, params: p, summary: s, actions: a } = w;
  const m = d.selectedMilestone;
  const id = p.get('criterion');
  const criteria = s.selectedMilestoneCriteria;
  const c = criteria.find(c => c.id === id);
  if (w.unavailable('acceptance criteria', 'milestones')) return <Blocked w={w} />;
  if (!p.has('milestone'))
    return (
      <ReviewPage parent={l.delivery} back="Delivery" title="Acceptance" sub={w.workspace.name}>
        {d.milestoneList.map(item => (
          <Row
            key={item.id}
            icon={<IconClipboardCheck />}
            title={item.title}
            hint={formatLabel(item.status)}
            href={l.accept(item.id)}
          />
        ))}
        {!d.milestoneList.length && <Next href={l.proof('steps')}>Open milestones</Next>}
      </ReviewPage>
    );
  if (!m || (id && !c))
    return (
      <ReviewPage parent={l.proof('acceptance')} back="Acceptance" title="Review unavailable">
        <Typography>Choose a current milestone.</Typography>
      </ReviewPage>
    );
  if (c) return <Decision w={w} c={c} />;
  return (
    <ReviewPage
      title="Review delivery"
      sub={m.title + ' · ' + formatLabel(m.status)}
      parent={l.milestone(m.id)}
      back={m.title}
    >
      <Split
        aside={
          <>
            <Row
              icon={<IconFileCheck />}
              href={l.milestone(m.id)}
              title="Outputs and files"
              hint={
                w.unavailable('deliverables')
                  ? 'Unavailable'
                  : d.deliverableList.map(o => o.title).join(' · ') || 'No outputs yet'
              }
            />
            <Row icon={<IconClipboardCheck />} href={l.decisions} title="Decisions" />
          </>
        }
      >
        {m.status === 'ACCEPTED' && (
          <>
            <Alert severity="success">Milestone accepted. This does not approve a launch.</Alert>
            <Next href={l.finish}>Review handoff</Next>
          </>
        )}
        {criteria.map(item => (
          <Row
            key={item.id}
            href={l.accept(m.id) + '&criterion=' + item.id}
            title={item.description || item.title}
            icon={<IconClipboardCheck />}
            hint={[
              item.title,
              item.serviceName,
              formatLabel(item.status),
              missing(item) && 'Missing proof',
            ]
              .filter(Boolean)
              .join(' · ')}
          />
        ))}
        {!criteria.length && <Typography>No acceptance criteria have been recorded.</Typography>}
        {w.manage && !criteria.length && (
          <Button
            variant="contained"
            disabled={a.generateCriteria.isPending}
            onClick={() => a.generateCriteria.mutate()}
          >
            Generate checklist
          </Button>
        )}
      </Split>
    </ReviewPage>
  );
}

function Decision({ w, c }: { w: Work; c: AcceptanceCriterion }) {
  const { links: l, data: d, actions: a } = w;
  const m = d.selectedMilestone!;
  const [confirmed, set] = useState(false);
  const [note, describe] = useState('');
  const last = w.summary.selectedMilestoneCriteria.every(
    item =>
      item.id === c.id || !item.required || item.status === 'PASSED' || item.status === 'WAIVED'
  );
  const service = d.packageModuleList.find(i => i.id === c.packageModuleId);
  const linked = service
    ? w.risks.filter(r => r.recommendedModule?.id === service.serviceModule.id)
    : [];
  const busy =
    a.reviewCriterion.isPending || a.updateEvidenceRequirement.isPending || a.createCheck.isPending;
  const approved = c.status === 'PASSED' || c.status === 'WAIVED';
  const unavailable =
    w.unavailable(
      'findings',
      'check progress',
      'check results',
      'deliverables',
      'services',
      'files'
    ) || w.checking;
  const canReview = w.manage && !approved;
  return (
    <ReviewPage
      parent={l.accept(m.id)}
      back="Review delivery"
      title={m.title}
      sub={[c.title, c.serviceName, formatLabel(c.status)].filter(Boolean).join(' · ')}
    >
      <Split
        aside={
          <>
            <Typography variant="h4">What you’re deciding</Typography>
            <Typography>
              {last
                ? 'Approving this check accepts the milestone.'
                : 'Approval covers this check only.'}{' '}
              It does not launch your product or make a payment.
            </Typography>
            {linked.map(r => (
              <RiskRow key={r.id} risk={r} href={l.finding(r.id)} />
            ))}
            <Row title="Outputs and files" icon={<IconFileCheck />} href={l.milestone(m.id)} />
            <Row title="Workspace proof" icon={<IconFileCheck />} href={l.proof('proof')} />
            <Button component={Link} href={l.chat}>
              Discussion
            </Button>
          </>
        }
      >
        {linked.some(open) && (
          <Alert severity="warning">
            Some linked findings remain open. Accepting work does not verify a fix.
          </Alert>
        )}
        <Typography variant="h4">{c.description || c.title}</Typography>
        {c.evidenceRequirements.map(e => (
          <Evidence key={e.id + e.status} w={w} item={e} />
        ))}
        {c.automatedChecks.map(t => (
          <Typography key={t.id}>
            {t.provider} · {formatLabel(t.status)} · {t.summary || t.checkType}
          </Typography>
        ))}
        {canReview && <ManualCheck w={w} criterion={c.id} />}
        {c.reviews.map(r => (
          <Typography key={r.id}>
            {r.reviewerEmail} · {formatLabel(r.decision)} · {when(r.createdAt)}
            <br />
            {r.note}
          </Typography>
        ))}
        {m.status === 'ACCEPTED' ? (
          <>
            <Alert severity="success">Milestone accepted.</Alert>
            <Next href={l.finish}>Review handoff</Next>
          </>
        ) : approved ? (
          <Next href={l.accept(m.id)}>Remaining checks</Next>
        ) : (
          canReview && (
            <>
              {missing(c) || unavailable ? (
                <Alert severity="info">
                  {missing(c)
                    ? 'Required evidence is missing.'
                    : 'Wait for complete records before approving.'}
                </Alert>
              ) : (
                <FormControlLabel
                  control={<Checkbox checked={confirmed} onChange={(_, on) => set(on)} />}
                  label={
                    last
                      ? 'I accept this milestone based on the evidence.'
                      : 'I approve this check based on the evidence.'
                  }
                />
              )}
              <TextField
                label="Decision note (required for changes)"
                multiline
                value={note}
                onChange={e => describe(e.target.value)}
              />
              <Stack direction="row" gap={1} flexWrap="wrap">
                <Button
                  variant="contained"
                  disabled={!confirmed || busy || missing(c) || unavailable}
                  onClick={() =>
                    a.reviewCriterion.mutate({
                      criterionId: c.id,
                      payload: {
                        decision: 'APPROVE',
                        note: note.trim() || 'Approved after reviewing the evidence.',
                      },
                    })
                  }
                >
                  {last ? 'Accept delivery' : 'Approve check'}
                </Button>
                <Button
                  disabled={busy || !note.trim()}
                  onClick={() =>
                    a.reviewCriterion.mutate(
                      {
                        criterionId: c.id,
                        payload: { decision: 'REQUEST_CHANGES', note: note.trim() },
                      },
                      {
                        onSuccess: () => {
                          set(false);
                          describe('');
                        },
                      }
                    )
                  }
                >
                  Request changes
                </Button>
              </Stack>
            </>
          )
        )}
      </Split>
    </ReviewPage>
  );
}

function Evidence({ w, item: e }: { w: Work; item: EvidenceRequirement }) {
  const [value, set] = useState(e.evidenceReference || '');
  const update = w.actions.updateEvidenceRequirement;
  return (
    <Section title={formatLabel(e.evidenceType)}>
      <Typography>
        {e.description && e.description + ' · '}
        {e.required ? 'Required' : 'Optional'} · {formatLabel(e.status)}
      </Typography>
      {e.evidenceReference && <Typography>{e.evidenceReference}</Typography>}
      {w.manage && (
        <details>
          <summary>Update evidence</summary>
          <TextField
            fullWidth
            label="Proof reference or reason for waiver"
            value={value}
            onChange={e => set(e.target.value)}
          />
          <Stack direction="row" flexWrap="wrap">
            {(['ATTACHED', 'VERIFIED', 'WAIVED'] as const).map((status, i) => (
              <Button
                key={status}
                disabled={update.isPending || !value.trim()}
                onClick={() =>
                  update.mutate({ id: e.id, payload: { status, evidenceReference: value.trim() } })
                }
              >
                {['Attach', 'Verify', 'Waive'][i]}
              </Button>
            ))}
          </Stack>
        </details>
      )}
    </Section>
  );
}
function ManualCheck({ w, criterion }: { w: Work; criterion: string }) {
  const [summary, set] = useState('');
  const [status, choose] = useState<AutomatedCheck['status']>('PENDING');
  return (
    <details>
      <summary>Record a manual check</summary>
      <Stack spacing={1.5}>
        <TextField
          select
          label="Result"
          value={status}
          onChange={e => choose(e.target.value as AutomatedCheck['status'])}
        >
          {['PENDING', 'PASSED', 'WARNING', 'FAILED'].map(v => (
            <MenuItem key={v} value={v}>
              {formatLabel(v)}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          label="What did you check?"
          value={summary}
          onChange={e => set(e.target.value)}
        />
        <Button
          disabled={!summary.trim() || w.actions.createCheck.isPending}
          onClick={() =>
            w.actions.createCheck.mutate(
              {
                criterionId: criterion,
                payload: {
                  checkType: 'manual-evidence-review',
                  provider: 'ProdUS Workspace',
                  status,
                  summary: summary.trim(),
                },
              },
              { onSuccess: () => set('') }
            )
          }
        >
          Record check
        </Button>
      </Stack>
    </details>
  );
}
