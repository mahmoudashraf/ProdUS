import { Button, TextField, Typography, Stack, Alert } from '@mui/material';
import { IconFileCheck, IconClipboardCheck, IconMessage } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { postJson } from '../api';
import { formatLabel } from '../PlatformComponents';
import { SharedMilestone } from '../talent/Contributions';
import { ReviewPage, Next, Row, Split } from '../technical/ReviewLayout';
import { NoteRow } from '../technical/ReviewNote';
import { reviewsFor } from '../technical/reviews';
import type { Deliverable } from '../types';

import { Blocked, ErrorNotice } from './Controls';
import { Section, StepRow } from './Rows';
import type { Props } from './useDelivery';

export default function Milestones({ w }: Props) {
  const { links: l, data: d, workspace, params, ui, actions: a } = w;
  const router = useRouter();
  const m = d.selectedMilestone;
  const list = l.proof('steps');
  const create = params.get('mode') === 'create';
  const f = ui.milestoneForm;
  if (w.unavailable('milestones')) return <Blocked w={w} />;
  if (create && w.manage)
    return (
      <ReviewPage title="Add milestone" back="Milestones" parent={list} sub={workspace.name}>
        <Stack
          maxWidth={580}
          spacing={2}
          component="form"
          onSubmit={f.handleSubmit(() =>
            a.createMilestone.mutate(undefined, {
              onSuccess: m => router.replace(l.milestone(m.id)),
            })
          )}
        >
          <TextField
            required
            label="Milestone name"
            value={f.values.title}
            onChange={e => f.setValue('title', e.target.value)}
          />
          <TextField
            multiline
            label="Expected outcome"
            value={f.values.description}
            onChange={e => f.setValue('description', e.target.value)}
          />
          <TextField
            type="date"
            label="Due date"
            InputLabelProps={{ shrink: true }}
            value={f.values.dueDate || ''}
            onChange={e => f.setValue('dueDate', e.target.value || null)}
          />
          <Button
            type="submit"
            variant="contained"
            disabled={!f.values.title.trim() || a.createMilestone.isPending}
          >
            Add milestone
          </Button>
        </Stack>
      </ReviewPage>
    );
  if (!params.has('milestone'))
    return (
      <ReviewPage
        title="Milestones"
        back="Delivery"
        parent={l.delivery}
        sub={workspace.name}
        action={w.manage && <Next href={l.proof('steps', { mode: 'create' })}>Add milestone</Next>}
      >
        {d.milestoneList.map(item => (
          <StepRow key={item.id} w={w} item={item} />
        ))}
        {!d.milestoneList.length && <Typography>No milestones yet.</Typography>}
      </ReviewPage>
    );
  if (!m)
    return (
      <ReviewPage title="Milestone unavailable" parent={list} back="Milestones">
        <Typography>Choose another milestone in this workspace.</Typography>
      </ReviewPage>
    );
  const risk = w.summary.milestoneRiskById[m.id];
  if (params.get('mode') === 'submit' && w.contribute) return <Submit w={w} />;
  return (
    <ReviewPage
      title={m.title}
      parent={list}
      back="Milestones"
      sub={[formatLabel(m.status), m.dueDate && 'Due ' + m.dueDate].filter(Boolean).join(' · ')}
      action={
        w.contribute &&
        m.status !== 'ACCEPTED' && (
          <Next href={l.milestone(m.id) + '&mode=submit'}>Submit a change</Next>
        )
      }
    >
      <Split
        aside={
          <>
            <Row
              icon={<IconClipboardCheck />}
              title="Review delivery"
              hint={w.summary.selectedMilestoneCriteria.length + ' acceptance checks'}
              href={l.accept(m.id)}
            />
            <Row icon={<IconFileCheck />} title="Workspace proof" href={l.proof('proof')} />
            <Row icon={<IconMessage />} title="Discussion" href={l.chat} />
            {risk && (
              <Typography>
                {risk.scannerFindingCount} findings · {risk.missingEvidenceCount} missing proof
                items · {risk.highestSeverity} {risk.mappedServices.join(', ')}
              </Typography>
            )}
          </>
        }
      >
        {m.description && <Typography>{m.description}</Typography>}
        {d.participantList.some(p => p.active && p.role === 'OWNER' && p.user.id === w.viewer) && (
          <SharedMilestone key={m.id} milestone={m} />
        )}
        {(w.notes ?? [])
          .filter(n =>
            n.tasks.some(
              t => t.link?.workspace === workspace.id && t.task.receipt?.milestones?.includes(m.id)
            )
          )
          .map(n => (
            <NoteRow
              key={n.id}
              note={n}
              href={
                reviewsFor(w.product.id).note(n.id) +
                '&' +
                new URLSearchParams({ space: workspace.id, milestone: m.id })
              }
            />
          ))}
        <Section title="Outputs">
          {d.deliverableList.map(o => (
            <Stack py={1.5} gap={1} borderBottom={1} borderColor="divider" key={o.id}>
              <Typography fontWeight={600}>
                {o.title} · {formatLabel(o.status)}
              </Typography>
              {o.evidence && <Typography>{o.evidence}</Typography>}
              {!w.unavailable('files') && (
                <details>
                  <summary>Supporting files</summary>
                  {d.evidencePanel('DELIVERABLE', o.id)}
                </details>
              )}
            </Stack>
          ))}
          {!d.deliverableList.length && !w.unavailable('deliverables') && (
            <Typography>No outputs yet.</Typography>
          )}
        </Section>
        {w.contribute && m.status === 'ACCEPTED' && (
          <Button component={Link} href={l.milestone(m.id) + '&mode=submit'}>
            Add output
          </Button>
        )}
      </Split>
    </ReviewPage>
  );
}

function Submit({ w }: Props) {
  const m = w.data.selectedMilestone!;
  const [title, set] = useState('');
  const [evidence, describe] = useState('');
  const router = useRouter();
  const back = w.links.milestone(m.id);
  const save = useMutation({
    mutationFn: (status: Deliverable['status']) =>
      postJson<Deliverable, object>('/workspaces/milestones/' + m.id + '/deliverables', {
        title: title.trim(),
        evidence: evidence.trim(),
        status,
      }),
    onSuccess: async () => {
      await w.data.deliverables.refetch();
      router.replace(back);
    },
  });
  return (
    <ReviewPage title="Add output" parent={back} back={m.title}>
      <Stack maxWidth={620} spacing={2}>
        <TextField label="Output" value={title} onChange={e => set(e.target.value)} />
        <TextField
          label="What changed? Include proof or a reference"
          multiline
          minRows={3}
          value={evidence}
          onChange={e => describe(e.target.value)}
        />
        <Alert severity="info">
          Submitting records this output for review. It does not verify a fix or accept this
          milestone.
        </Alert>
        <ErrorNotice error={save.error} />
        <Button
          variant="contained"
          disabled={save.isPending || !title.trim() || !evidence.trim()}
          onClick={() => save.mutate('SUBMITTED')}
        >
          Submit for review
        </Button>
        <Button disabled={save.isPending || !title.trim()} onClick={() => save.mutate('PENDING')}>
          Save as pending
        </Button>
      </Stack>
    </ReviewPage>
  );
}
