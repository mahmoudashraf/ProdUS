import { Alert, Box, Button, LinearProgress, Stack, Typography } from '@mui/material';
import { IconClock, IconArrowRight, IconCircleCheck, IconAlertCircle } from '@tabler/icons-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { formatLabel } from '../PlatformComponents';
import { ReviewPage, Focus } from '../technical/ReviewLayout';
import { NoteRow } from '../technical/ReviewNote';
import { nextNote, noteStatus } from '../technical/reviewNotes';
import { reviewsFor } from '../technical/reviews';
import { open, rank, blocker, when } from '../technical/reviews';

import { person, pending, supportTeams, concerns } from './model';
import { Section, RiskRow, StepRow, PersonRow, TeamRow, ScopeRow } from './Rows';
import type { Props, Work } from './useDelivery';

function priority(w: Work, issue: Work['risks'][number] | undefined) {
  const { links: l, workspace: wk, data: d, risks, summary: s } = w;
  const review = d.milestoneList.find(m => m.status === 'SUBMITTED');
  const next = review || d.milestoneList.find(pending);
  const lead = d.packageModuleList.find(m => !m.owner);
  const waiting = w.requests.find(r => r.status === 'WAITING_ON_OWNER');
  if (wk.status === 'CLOSED')
    return ['Closed', 'Delivery records', wk.name, 'View handoff', l.finish];
  if (w.checking)
    return [
      'Check in progress',
      'Waiting for the results',
      'Findings stay open until there is comparable proof.',
      'Follow progress',
      l.progress,
    ];
  const note = nextNote(w.notes ?? []);
  if (note && !waiting && !w.disputes.length && (!issue || !blocker(issue))) {
    const task = note.tasks.find(t => t.link?.workspace === wk.id);
    return [
      noteStatus(note),
      task?.task.step.title || note.title,
      task?.task.step.proof,
      'Open finding',
      reviewsFor(w.product.id).note(note.id) +
        '&origin=workspace&space=' +
        encodeURIComponent(wk.id),
    ];
  }
  if (issue && (blocker(issue) || !waiting)) {
    const ready = issue.currentState === 'READY_TO_CHECK' && w.check;
    return [
      ready
        ? blocker(issue)
          ? 'Launch blocker · Ready to check'
          : 'Ready to check · Not verified'
        : blocker(issue)
          ? 'Launch blocker'
          : formatLabel(issue.currentState),
      issue.title,
      [
        issue.businessRisk || issue.description,
        issue.recommendedModule?.name,
        issue.owner && person(issue.owner),
      ]
        .filter(Boolean)
        .join(' · '),
      ready ? 'Check fix' : 'Open finding',
      ready ? l.check(issue.id) : l.finding(issue.id, 'home'),
      ready ? 'Review proof' : 'Discuss',
      ready ? l.finding(issue.id, 'home') : l.page('chat', { topic: issue.id }),
    ];
  }
  if (waiting)
    return [
      'Your reply is needed',
      waiting.title,
      waiting.team?.name,
      'Review request',
      l.team('support') + '&request=' + encodeURIComponent(waiting.id),
    ];
  if (w.disputes.length)
    return [
      'Delivery concern',
      w.disputes[0]!.title,
      'Review the open concern before handoff.',
      'Review concern',
      l.team('risks'),
    ];
  if (!d.packageModuleList.length && !d.milestoneList.length)
    return [
      'Getting started',
      'What do you want to work on?',
      w.manage
        ? 'Choose a service to link findings, or start with your own milestone.'
        : 'No work has been assigned yet.',
      w.manage ? 'Browse services' : 'View services',
      w.manage ? l.catalog : l.services,
      'Milestones',
      l.proof('steps'),
    ];
  if (d.readiness?.blockerCount)
    return [
      'Review required',
      'Check the remaining blockers',
      'Some risks still need review before handoff.',
      'Review evidence',
      l.proof('readiness'),
    ];
  const revision = s.governanceCriteria.find(
    c => c.status === 'FAILED' && d.milestoneList.some(m => m.id === c.milestoneId && pending(m))
  );
  if (revision) {
    const request = revision.reviews
      .filter(r => r.decision === 'REQUEST_CHANGES' || r.decision === 'REJECT')
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))[0];
    return [
      'Changes requested',
      revision.title,
      request?.note || revision.description,
      'Review feedback',
      l.accept(revision.milestoneId) + '&criterion=' + revision.id,
      'View outputs',
      l.milestone(revision.milestoneId),
    ];
  }
  if (review)
    return [
      'Waiting for review',
      review.title,
      'Review the work and its evidence before deciding.',
      'Review delivery',
      l.accept(review.id),
      'View outputs',
      l.milestone(review.id),
    ];
  if (lead && w.manage)
    return [
      'Choose a lead',
      lead.serviceModule.name,
      'Who will be responsible for this service?',
      'Assign someone',
      l.service(lead.id),
      'People',
      l.people,
    ];
  if (next)
    return [
      formatLabel(next.status),
      next.title,
      next.description || 'Review the work and add proof when it is ready.',
      'Open milestone',
      l.milestone(next.id),
    ];
  if (!d.milestoneList.length)
    return [
      'Services selected',
      'What will be delivered?',
      'Agree on the first milestone and the proof you need.',
      'Milestones',
      l.proof('steps'),
    ];
  if (concerns(risks, d.milestoneList, s.governanceCriteria, 0).length)
    return [
      'Proof needed',
      'Review the outstanding checks',
      'Required evidence is missing.',
      'Review delivery',
      l.delivery,
    ];
  if (s.latestHandoff)
    return [
      'Handoff · ' + formatLabel(s.latestHandoff.status),
      s.latestHandoff.title,
      'Review the saved notes and ongoing support.',
      'View handoff',
      l.handoff('review'),
    ];
  return [
    'Milestones accepted',
    'Review the handoff',
    d.milestoneList.length +
      (d.milestoneList.length === 1 ? ' milestone accepted. ' : ' milestones accepted. ') +
      'Review support and remaining work before handing over.',
    'Review handoff',
    l.finish,
  ];
}

function Preview({ items, empty }: { items: ReactNode[]; empty: string }) {
  return items.length ? (
    <>
      {items[0]}
      <Box display={{ xs: 'none', md: 'block' }}>{items[1]}</Box>
    </>
  ) : (
    <Typography color="text.secondary" py={1}>
      {empty}
    </Typography>
  );
}
export default function Home({ w }: Props) {
  const { workspace, links: l, data: d, problems } = w;
  const issue = w.risks.filter(open).sort(rank)[0];
  const [kicker, title, detail, action, url, second, other] = priority(w, issue);
  const shortcuts = (
    <>
      <Button component={Link} href={l.chat}>
        Discussion
      </Button>
      <Button component={Link} href={l.decisions}>
        Decisions
      </Button>
      <Button component={Link} href={l.finish}>
        Handoff
      </Button>
    </>
  );
  const recent = [...w.risks].sort((a, b) =>
    (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '')
  );
  if (issue && title === issue.title && recent.length > 1 && !problems.length)
    recent.splice(recent.indexOf(issue), 1);
  const people = d.participantList
    .filter(p => p.active)
    .sort((a, b) => Number(a.role === 'OWNER') - Number(b.role === 'OWNER'));
  const steps = [...d.milestoneList].sort((a, b) => Number(pending(b)) - Number(pending(a)));
  const retry = (...labels: string[]) => problems.find(i => labels.includes(i.label));
  const failed = (...labels: string[]) => {
    const problem = retry(...labels);
    return problem ? (
      <Alert severity="warning" action={<Button onClick={problem.retry}>Retry</Button>}>
        {formatLabel(problem.label)} unavailable.
      </Alert>
    ) : null;
  };
  const tone =
    w.risks.some(blocker) || kicker === 'Changes requested'
      ? 'warning'
      : w.summary.completedMilestones && steps.every(m => !pending(m))
        ? 'success'
        : undefined;
  return (
    <ReviewPage
      parent={l.list}
      back="Workspaces"
      title={workspace.name}
      action={
        <Stack direction="row" display={{ xs: 'none', md: 'flex' }} gap={1}>
          {shortcuts}
        </Stack>
      }
    >
      {w.loading ? (
        <LinearProgress aria-label="Loading workspace" />
      ) : problems.length ? (
        <Stack gap={1}>
          <Typography variant="h4">
            Some details are unavailable. Check them before deciding.
          </Typography>
          {problems
            .filter(i => !['findings', 'services', 'people', 'milestones'].includes(i.label))
            .map(i => (
              <Box key={i.label}>{failed(i.label)}</Box>
            ))}
        </Stack>
      ) : (
        <Focus
          kicker={
            <>
              {w.checking ? (
                <IconClock size={17} />
              ) : tone === 'success' ? (
                <IconCircleCheck size={17} />
              ) : (
                <IconAlertCircle size={17} />
              )}
              {kicker}
            </>
          }
          title={title!}
          tone={tone}
        >
          {detail && (
            <Typography color="text.secondary" maxWidth={710} lineHeight={1.6}>
              {detail}
            </Typography>
          )}
          <Stack direction="row" flexWrap="wrap" gap={1}>
            <Button
              component={Link}
              variant="contained"
              href={url!}
              endIcon={<IconArrowRight size={17} />}
              sx={{ minHeight: 44 }}
            >
              {action}
            </Button>
            {other && (
              <Button component={Link} href={other}>
                {second}
              </Button>
            )}
          </Stack>
        </Focus>
      )}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'minmax(0,1.25fr) minmax(0,1fr)' },
          columnGap: 4,
          rowGap: 1.5,
        }}
      >
        <Section title="Findings" href={l.findings}>
          {(w.notes ?? []).slice(0, 2).map(n => (
            <NoteRow
              key={n.id}
              note={n}
              href={
                reviewsFor(w.product.id).note(n.id) +
                '&origin=workspace&space=' +
                encodeURIComponent(w.workspace.id)
              }
            />
          ))}
          {failed('findings') ||
            (!w.loading &&
              (!!recent.length || (!w.notes?.length && !w.unavailable('review notes'))) && (
                <Preview
                  empty="No assigned findings."
                  items={recent.slice(0, 2).map(r => (
                    <RiskRow key={r.id} risk={r} href={l.finding(r.id, 'home')} />
                  ))}
                />
              ))}
        </Section>
        <Section title="Services" href={l.services}>
          {failed('services') ||
            (!w.loading && (
              <Preview
                empty="No services selected."
                items={d.packageModuleList.slice(0, 2).map(m => (
                  <ScopeRow key={m.id} item={m} w={w} />
                ))}
              />
            ))}
        </Section>
        <Section title="People" href={l.people}>
          {failed('people') ||
            (!w.loading && (
              <Preview
                empty="No active participants."
                items={[
                  ...supportTeams(w.requests)
                    .slice(0, 1)
                    .map(t => <TeamRow key={t.id} team={t} w={w} />),
                  ...people.slice(0, 2).map(p => <PersonRow key={p.id} member={p} w={w} />),
                ]}
              />
            ))}
        </Section>
        <Section title="Delivery" href={l.delivery}>
          {failed('milestones') ||
            (!w.loading && (
              <Preview
                empty="No milestones yet."
                items={steps.slice(0, 2).map(m => (
                  <StepRow key={m.id} item={m} w={w} />
                ))}
              />
            ))}
        </Section>
      </Box>
      <Stack
        direction="row"
        flexWrap="wrap"
        alignItems="center"
        gap={1}
        borderTop={1}
        borderColor="divider"
        pt={1}
      >
        <Typography variant="body2" color="text.secondary" mr="auto">
          {formatLabel(workspace.status)}
          {workspace.updatedAt && ' · Updated ' + when(workspace.updatedAt)}
        </Typography>
        <Stack direction="row" flexWrap="wrap" display={{ xs: 'flex', md: 'none' }}>
          {shortcuts}
        </Stack>
      </Stack>
    </ReviewPage>
  );
}
