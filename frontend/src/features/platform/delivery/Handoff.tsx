import { Alert, Button, Stack, TextField, Typography } from '@mui/material';
import {
  IconFileCheck,
  IconHeart,
  IconPlug,
  IconSparkles,
  IconPackage,
  IconUsers,
  IconClipboardCheck,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { postJson } from '../api';
import { formatLabel } from '../PlatformComponents';
import { Row, ReviewPage, Split, Next } from '../technical/ReviewLayout';
import { open } from '../technical/reviews';
import type { HandoffDocument, ProductHealthReview } from '../types';
import type { HandoffPayload, HealthPayload } from '../workspaceCommandActionTypes';
import WorkspaceHandoffAssistantPanel from '../WorkspaceHandoffAssistantPanel';
import WorkspaceIntegrationSignalsPanel from '../WorkspaceIntegrationSignalsPanel';

import { ErrorNotice, Blocked } from './Controls';
import { concerns } from './model';
import { Section } from './Rows';
import type { Props } from './useDelivery';

export default function Handoff({ w }: Props) {
  const { links: l, workspace, data: d, actions: a, ui, summary: s, handoffView: view } = w;
  const doc = s.latestHandoff;
  const base = { parent: l.finish, back: 'Handoff' };
  if (w.params.get('mode') === 'health') return <Health w={w} />;
  if (view === 'signals')
    return (
      <ReviewPage {...base} title="Integration records">
        {w.unavailable('acceptance criteria') ? (
          <Blocked w={w} />
        ) : (
          <WorkspaceIntegrationSignalsPanel
            canCoordinate={w.manage}
            integrationList={s.integrationList}
            latestIntegration={s.latestIntegration}
            integrationProvider={ui.integrationProvider}
            onIntegrationProviderChange={ui.setIntegrationProvider}
            isCreatingIntegration={a.createIntegration.isPending}
            isRecordingSignal={a.createIntegrationSignal.isPending}
            onCreateIntegration={providerType =>
              a.createIntegration.mutate({
                providerType,
                name: formatLabel(providerType) + ' workspace connection',
                externalRef: workspace.name + '-' + providerType.toLowerCase(),
                scopedAccessNote: 'Workspace-scoped record',
                status: 'CONFIGURED',
              })
            }
            onRecordIntegrationSignal={connectionId =>
              a.createIntegrationSignal.mutate({
                connectionId,
                payload: {
                  ...(d.selectedMilestone ? { milestoneId: d.selectedMilestone.id } : {}),
                  ...(s.selectedMilestoneCriteria[0]
                    ? { criterionId: s.selectedMilestoneCriteria[0].id }
                    : {}),
                  signalType: 'workspace-readiness-signal',
                  status: s.missingEvidenceCount ? 'WARNING' : 'INFO',
                  summary:
                    s.missingEvidenceCount +
                    ' missing proof requirements. Manual record, not a provider check.',
                  evidencePayload: JSON.stringify({
                    workspaceId: workspace.id,
                    missingEvidenceCount: s.missingEvidenceCount,
                  }),
                },
              })
            }
          />
        )}
      </ReviewPage>
    );
  if (view === 'assistant')
    return (
      <ReviewPage {...base} title="Ask about handoff">
        {w.problems.length ? (
          <Blocked w={w} />
        ) : (
          <WorkspaceHandoffAssistantPanel
            workspace={workspace}
            productId={w.product.id}
            selectedMilestone={d.selectedMilestone}
            completedCheckpointCount={s.completedMilestones}
            milestoneCount={d.milestoneList.length}
            supportCount={w.requests.length}
            riskCount={w.disputes.length + w.risks.filter(open).length}
            missingEvidenceCount={s.missingEvidenceCount}
            integrationCount={s.integrationList.length}
            hasHandoff={!!doc}
          />
        )}
      </ReviewPage>
    );
  if (view === 'review')
    return (
      <ReviewPage {...base} title="Review handoff" sub={workspace.name}>
        {w.unavailable('acceptance criteria') ? <Blocked w={w} /> : <Notes w={w} />}
      </ReviewPage>
    );
  const issues = concerns(
    w.risks,
    d.milestoneList,
    s.governanceCriteria,
    d.readiness?.blockerCount || 0
  );
  if (w.requests.length)
    issues.push(w.requests.length + ' open support request' + (w.requests.length === 1 ? '' : 's'));
  if (w.disputes.length) issues.push(w.disputes.length + ' unresolved delivery concerns');
  if (d.packageModuleList.some(m => !m.owner)) issues.push('Service responsibilities need review');
  if (w.checking) issues.push('Verification in progress');
  return (
    <ReviewPage title="Handoff" parent={l.home} back={workspace.name}>
      <Split
        aside={
          <>
            {w.canShare && <Row icon={<IconPackage />} title="View workspace report" hint="Review before sharing" href={l.report('handoff')} />}
            <Row
              icon={<IconFileCheck />}
              title={w.canShare ? "Readiness and history" : "Saved reports"}
              href={l.proof('readiness')}
              hint="Launch snapshot and history"
            />
            <Row
              icon={<IconHeart />}
              title="Health reviews"
              href={l.page('handoff', { mode: 'health' })}
              hint="Published reviews and actions"
            />
            <Row icon={<IconPlug />} title="Integration records" href={l.handoff('signals')} />
            <Row
              icon={<IconSparkles />}
              title="Ask LoomAI"
              href={l.handoff('assistant')}
              hint="Review gaps and next steps"
            />
          </>
        }
      >
        {w.problems.length ? (
          <Typography>Check the missing records before preparing a handoff.</Typography>
        ) : (
          <>
            <Typography variant="h3">{doc?.title || 'What does the next person need?'}</Typography>
            {doc && <Typography>Saved handoff · {formatLabel(doc.status)}</Typography>}
            {issues.length ? (
              <Alert severity="warning">{issues.join(' · ')}</Alert>
            ) : (
              <Typography>
                Review the accepted work and the support notes before handing it over.
              </Typography>
            )}
            <Next href={l.handoff('review')}>
              {doc ? 'View saved handoff' : w.manage ? 'Prepare handoff' : 'Review handoff'}
            </Next>
          </>
        )}
        <Row
          icon={<IconPackage />}
          title="Milestones"
          href={l.proof('steps')}
          hint={
            w.unavailable('milestones')
              ? 'Unavailable'
              : s.completedMilestones + ' of ' + d.milestoneList.length + ' accepted'
          }
        />
        <Row icon={<IconClipboardCheck />} title="Findings and fixes" href={l.findings} />
        <Row icon={<IconUsers />} title="People and support" href={l.people} />
      </Split>
    </ReviewPage>
  );
}

const labels = {
  runbook: 'Operating and recovery steps',
  accessChecklist: 'Access checklist',
  knownIssues: 'Known issues',
  supportScope: 'Support and next owner',
};
function Notes({ w }: Props) {
  const doc = w.summary.latestHandoff;
  const [edit, toggle] = useState(!doc);
  const [preview, show] = useState(false);
  const [notes, set] = useState({
    runbook: doc?.runbook || '',
    accessChecklist: doc?.accessChecklist || '',
    knownIssues: doc?.knownIssues || '',
    supportScope: doc?.supportScope || '',
  });
  const save = useMutation({
    mutationFn: () =>
      postJson<HandoffDocument, HandoffPayload>('/productization-engine' + w.path + '/handoff', {
        ...notes,
        title: doc?.title || w.workspace.name + ' handoff',
        status: 'READY_FOR_OWNER',
      }),
    onSuccess: async () => {
      await w.data.governance.refetch();
      toggle(false);
      show(false);
    },
  });
  const editable =
    w.manage && !w.problems.length && doc?.status !== 'ACCEPTED' && doc?.status !== 'ARCHIVED';
  if (!editable && !doc) return <Typography>No saved handoff available.</Typography>;
  return (
    <Split
      aside={
        <>
          <Typography variant="h4">{edit ? 'Before you save' : 'Saved record'}</Typography>
          <Typography>
            {edit
              ? 'This updates the current handoff for owner review. It does not accept work, change access or launch your product.'
              : 'These are saved notes, not live verification results.'}
          </Typography>
          <Row href={w.links.decisions} title="Review decisions" icon={<IconClipboardCheck />} />
          <Row href={w.links.proof('proof')} title="Proof" icon={<IconFileCheck />} />
        </>
      }
    >
      <Typography variant="h4">
        {preview ? 'Preview' : edit ? 'Prepare handoff' : doc?.title}
      </Typography>
      {(Object.keys(labels) as (keyof typeof labels)[]).map(k =>
        edit && !preview ? (
          <TextField
            key={k}
            multiline
            label={labels[k]}
            minRows={2}
            value={notes[k]}
            onChange={e => set({ ...notes, [k]: e.target.value })}
          />
        ) : (
          <Section key={k} title={labels[k]}>
            <Typography whiteSpace="pre-wrap">
              {(preview ? notes[k] : doc?.[k]) || 'Not recorded'}
            </Typography>
          </Section>
        )
      )}
      <ErrorNotice error={save.error} />
      {save.isSuccess && !edit && <Alert severity="success">Handoff saved for owner review.</Alert>}
      {editable &&
        (edit ? (
          preview ? (
            <Stack direction="row" gap={1}>
              <Button variant="contained" disabled={save.isPending} onClick={() => save.mutate()}>
                Record handoff
              </Button>
              <Button disabled={save.isPending} onClick={() => show(false)}>
                Edit notes
              </Button>
            </Stack>
          ) : (
            <Button
              variant="contained"
              disabled={Object.values(notes).some(v => !v.trim())}
              onClick={() => show(true)}
            >
              Preview handoff
            </Button>
          )
        ) : (
          <Button onClick={() => toggle(true)}>Update notes</Button>
        ))}
    </Split>
  );
}

function Health({ w }: Props) {
  const [form, set] = useState({ summary: '', risks: '', actions: '', healthScore: '' });
  const save = useMutation({
    mutationFn: () =>
      postJson<ProductHealthReview, HealthPayload>(
        '/productization-engine' + w.path + '/health-reviews',
        { ...form, healthScore: Number(form.healthScore), status: 'PUBLISHED' }
      ),
    onSuccess: async () => {
      await w.data.governance.refetch();
      set({ summary: '', risks: '', actions: '', healthScore: '' });
    },
  });
  return (
    <ReviewPage title="Health reviews" parent={w.links.finish} back="Handoff">
      {w.unavailable('acceptance criteria') ? (
        <Blocked w={w} />
      ) : (
        <>
          {w.manage && (
            <details>
              <summary>Publish a review</summary>
              <Stack
                spacing={2}
                component="form"
                onSubmit={e => {
                  e.preventDefault();
                  if (form.summary.trim()) save.mutate();
                }}
              >
                <TextField
                  required
                  type="number"
                  label="Your rating out of 100"
                  inputProps={{ min: 0, max: 100 }}
                  value={form.healthScore}
                  onChange={e => set({ ...form, healthScore: e.target.value })}
                />
                {(['summary', 'risks', 'actions'] as const).map(k => (
                  <TextField
                    key={k}
                    required={k === 'summary'}
                    label={formatLabel(k)}
                    value={form[k]}
                    onChange={e => set({ ...form, [k]: e.target.value })}
                  />
                ))}
                <ErrorNotice error={save.error} />
                <Button type="submit" disabled={save.isPending}>
                  Publish health review
                </Button>
              </Stack>
            </details>
          )}
          {w.data.governance.data?.healthReviews?.map(r => (
            <Section key={r.id} title={formatLabel(r.status) + ' · ' + r.healthScore + '/100'}>
              <Typography>{r.summary}</Typography>
              <Typography>{r.risks}</Typography>
              <Typography>{r.actions}</Typography>
            </Section>
          ))}
          {!w.summary.latestHealthReview && <Typography>No health review recorded yet.</Typography>}
        </>
      )}
    </ReviewPage>
  );
}
