import { Alert, Button, MenuItem, TextField, Typography, Stack } from '@mui/material';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { deleteJson, postJson, putJson } from '../api';
import { Assign, ErrorNotice } from '../delivery/Controls';
import { person, withoutTask } from '../delivery/model';
import type { Work } from '../delivery/useDelivery';

import { FindingStatus } from './Findings';
import { ReviewPage, Split, Next } from './ReviewLayout';
import { filterFor, open, reviewsFor, when, fixed } from './reviews';
import { assignFinding } from './serviceScope';

export default function WorkspaceFinding({ w, id, list }: { w: Work; id: string; list: string }) {
  const { params: p, links: l, data: d } = w;
  const r = w.risks.find(r => r.id === id);
  const service = d.packageModuleList.find(m => m.serviceModule.id === r?.recommendedModule?.id);
  const [selected, pick] = useState('');
  const [note, set] = useState('');
  const router = useRouter();
  const reviews = reviewsFor(w.product.id);
  const run = p.get('fromRun');
  const origin =
    reviews.finding(id, filterFor(p.get('show')), Number(p.get('page')) || 1) +
    (run
      ? '&fromRun=' + encodeURIComponent(run)
      : p.get('origin') === 'home'
        ? '&origin=home'
        : p.get('origin') === 'product'
          ? '&origin=product'
          : '');
  const from = p.get('from');
  const [back, parent] =
    from === 'home'
      ? [w.workspace.name, l.home]
      : from === 'service' && service
        ? [service.serviceModule.name, l.service(service.id)]
        : from
          ? ['Findings', list]
          : ['Product finding', origin];
  const here = l.home.split('?')[0] + '?' + p;
  const url = '/scanner/risks/' + id;
  const assign = useMutation({
    mutationFn: (ownerUserId: string) =>
      putJson(w.path + url + '/owner', { ownerUserId, note: 'Assigned from workspace findings.' }),
    onSuccess: w.refresh,
  });
  const change = useMutation({
    mutationFn: async () => {
      if (!r || !selected || !w.manage) return;
      const existing = d.packageModuleList.some(m => m.serviceModule.id === selected);
      await assignFinding(r, w.workspace.id, selected, existing, note.trim());
    },
    onSuccess: async () => {
      await w.refresh();
      router.replace(current);
    },
    onError: () => w.refresh(),
  });
  const remove = useMutation({
    mutationFn: () =>
      service
        ? postJson(
            w.path + '/services/' + service.serviceModule.id + '/findings/' + id + '/exclude',
            { reason: 'Removed from workspace findings.' }
          )
        : deleteJson(url + '/workspace'),
    onSuccess: async () => {
      await w.refresh();
      router.replace(l.findings);
    },
  });
  if (!r)
    return (
      <ReviewPage parent={l.findings} back="Findings" title="Finding unavailable">
        <Typography>This finding is not assigned here.</Typography>
      </ReviewPage>
    );
  const current = withoutTask(l.home, p);
  const options = new Map(d.packageModuleList.map(m => [m.serviceModule.id, m.serviceModule]));
  const assigned = new Set(options.keys());
  for (const m of [r.scannerSuggestedModule, ...d.catalogModuleList])
    if (m?.visible && m.active) options.set(m.id, m);
  const task = p.get('task');
  if (w.manage && task === 'service')
    return (
      <ReviewPage parent={current} back="Finding" title="Change service" sub={r.title}>
        <Typography>Current service: {r.recommendedModule?.name || 'Not assigned'}</Typography>
        <TextField select label="New service" value={selected} onChange={e => pick(e.target.value)}>
          {[...options.values()]
            .filter(m => m.id !== r.recommendedModule?.id)
            .map(m => (
              <MenuItem key={m.id} value={m.id}>
                {m.name}
                {!assigned.has(m.id) ? ' · Add to workspace' : ''}
              </MenuItem>
            ))}
        </TextField>
        {selected && !assigned.has(selected) && (
          <Alert severity="info">
            This adds the service and a milestone before moving this finding. Other matching
            findings stay out.
          </Alert>
        )}
        <TextField label="Reason (optional)" value={note} onChange={e => set(e.target.value)} />
        <ErrorNotice error={change.error} />
        <Button
          variant="contained"
          disabled={!selected || change.isPending}
          onClick={() => change.mutate()}
        >
          {selected && !assigned.has(selected) ? 'Add service and move finding' : 'Move finding'}
        </Button>
      </ReviewPage>
    );
  if (w.manage && task === 'remove')
    return (
      <ReviewPage parent={current} back="Finding" title="Remove from workspace?" sub={r.title}>
        <Alert severity="warning">
          The product keeps this finding. Removing it does not fix it. You can include it again from
          Services.
        </Alert>
        <ErrorNotice error={remove.error} />
        <Stack direction="row" gap={1}>
          <Button
            color="error"
            variant="contained"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            Confirm removal
          </Button>
          <Button component={Link} href={current}>
            Cancel
          </Button>
        </Stack>
      </ReviewPage>
    );
  return (
    <ReviewPage
      parent={parent!}
      back={back!}
      title={r.title}
      sub={
        <Stack gap={0.75}>
          <FindingStatus risk={r} />
          <Typography variant="body2" sx={{ display: { md: 'none' } }}>
            {r.recommendedModule?.name || 'No service recorded'} ·{' '}
            {r.owner ? person(r.owner) : 'Unassigned'}
          </Typography>
        </Stack>
      }
    >
      <Split
        aside={
          <>
            <Typography color="text.secondary" variant="body2">
              {w.workspace.name} · Assigned service
            </Typography>
            <Typography variant="h4">
              {r.recommendedModule?.name || 'No service recorded'}
            </Typography>
            {service && (
              <Button component={Link} href={l.service(service.id)}>
                Service details
              </Button>
            )}
            {!r.owner && (
              <Typography color="text.secondary" sx={{ display: { xs: 'none', md: 'block' } }}>
                No one is responsible for this finding yet.
              </Typography>
            )}
            <Assign
              value={r.owner}
              w={w}
              change={id => assign.mutate(id)}
              busy={assign.isPending}
            />
            <ErrorNotice error={assign.error} />
            {!r.owner && service?.owner && (
              <Typography>Service lead: {person(service.owner)}</Typography>
            )}
            {w.manage && !w.unavailable('services') && (
              <Button component={Link} href={here + '&task=service'}>
                Change service
              </Button>
            )}
            {parent !== origin && (
              <Button component={Link} href={origin}>
                Product finding
              </Button>
            )}
            {w.manage && !w.unavailable('services') && (
              <Button component={Link} color="error" href={here + '&task=remove'}>
                Remove from workspace
              </Button>
            )}
          </>
        }
      >
        <Typography>{r.businessRisk || r.description}</Typography>
        {r.evidenceRequired && <Typography>Proof needed: {r.evidenceRequired}</Typography>}
        {r.acceptedReason && (
          <Typography>
            {r.acceptedReason} {r.reviewDueOn}
          </Typography>
        )}
        <Typography color="text.secondary">
          {[
            r.sourceTool,
            r.sourceRuleId,
            r.affectedComponent,
            r.severity,
            r.updatedAt && when(r.updatedAt),
          ]
            .filter(Boolean)
            .join(' · ')}
        </Typography>
        <Stack direction="row" flexWrap="wrap" gap={1}>
          {w.checking ? (
            <Next href={l.progress}>Follow progress</Next>
          ) : (
            w.check && open(r) && <Next href={here + '&task=check'}>Check fix</Next>
          )}
          {fixed(r) && <Next href={l.proof('acceptance')}>Review delivery</Next>}
          <Button component={Link} href={l.page('chat', { topic: id })}>
            Discuss finding
          </Button>
        </Stack>
        {!w.unavailable('files') && d.evidencePanel('FINDING', id)}
        <details>
          <summary>Source and assignment history</summary>
          {r.description && <Typography>{r.description}</Typography>}
          {r.scannerSuggestedModule && (
            <Typography>Suggested: {r.scannerSuggestedModule.name}</Typography>
          )}
          <Typography>
            {[
              r.serviceMappingChangedByEmail,
              r.serviceMappingChangedAt,
              r.serviceMappingNote,
              r.ownerAssignedBy?.email,
              r.ownerAssignedAt,
              r.ownerNote,
              r.currentFindingId,
              r.readinessArea,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Typography>
          {r.lastSeenScanRunId && (
            <Button component={Link} href={reviews.run(r.lastSeenScanRunId)}>
              Last seen
            </Button>
          )}
          {r.lastFixedScanRunId && (
            <Button component={Link} href={reviews.run(r.lastFixedScanRunId)}>
              Fix report
            </Button>
          )}
        </details>
      </Split>
    </ReviewPage>
  );
}
