import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
import {
  IconArrowRight,
  IconCircleCheck,
  IconSparkles,
  IconUser,
  IconUsers,
  IconBriefcase,
  IconFlag,
} from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { postJson } from '../api';
import { paths } from '../delivery/model';
import {
  estimate,
  findingSpecialist,
  last,
  pathFor,
  type Entry,
  type Journey,
} from '../journey/journey';
import { matching } from '../journey/Support';
import { FindingHelp } from '../talent/FindingHelp';
import { areaLabel } from '../review/reviewModel';

import { ReviewPage, Split, Row, Next } from './ReviewLayout';
import FixAssignment, { suggestedService } from './FixAssignment';
import {
  citations,
  linked,
  noteStatus,
  noteHeading,
  openTasks,
  sourceLabel,
  verified,
  type Note,
} from './reviewNotes';
import type { ReviewLinks } from './reviews';

export function NoteRow({ note: n, href }: { note: Note; href: string }) {
  const link = linked(n);
  return (
    <Row
      href={href}
      icon={
        verified(n) ? (
          <IconCircleCheck size={19} />
        ) : n.record.basis === 'owner' ? (
          <IconUser size={19} />
        ) : (
          <IconSparkles size={19} />
        )
      }
      title={noteHeading(n)}
      before={
        <Typography
          component="span"
          variant="body2"
          fontWeight={600}
          color={verified(n) ? 'success.dark' : 'info.dark'}
        >
          {sourceLabel(n)} · {noteStatus(n)}
        </Typography>
      }
      hint={[
        n.saved?.origin === 'chat' && 'From chat',
        !link && n.source?.service,
        link?.serviceName,
        link?.workspaceName,
        n.tasks.length > 1 ? n.tasks.length + ' tasks' : '',
        !link && citations(n)[0]?.path,
      ]
        .filter(Boolean)
        .join(' · ')}
    />
  );
}

function Suggestion({
  n,
  j,
  links,
  href,
}: {
  n: Note;
  j: Journey;
  links: ReviewLinks;
  href: string;
}) {
  const router = useRouter(),
    client = useQueryClient();
  const [editing, edit] = useState(false);
  const [text, set] = useState(n.suggestion!.summary);
  const { review, step, index } = n.record;
  const change = useMutation({
    retry: false,
    mutationFn: (state: string) =>
      postJson<Entry, object>('/journeys/' + j.id, {
        version: j.version,
        command: crypto.randomUUID(),
        kind: state === 'accept' ? 'finding' : 'triage',
        data: { review, step, index, ...(state === 'accept' ? { text: text.trim() } : { state }) },
      }),
    onSuccess: async result => {
      await client.invalidateQueries({ queryKey: ['journey'] });
      if (result.kind === 'finding')
        router.replace(
          href.replace(
            /([?&]note=)[^&]*/,
            (_, before) => before + encodeURIComponent(String(result.data.identity))
          )
        );
      else {
        const list = new URLSearchParams(href.split('?')[1]);
        list.delete('note');
        list.delete('origin');
        router.replace(links.product + '?' + list.toString());
      }
    },
  });
  if (n.saved && (!j.id || j.closed || !j.flags.drafts)) return null;
  if (!j.id || j.closed || !j.flags.drafts)
    return (
      <Next
        href={pathFor(j.product) + '?step=findings&review=' + encodeURIComponent(String(review))}
      >
        Review in context
      </Next>
    );
  return (
    <Stack spacing={1.2}>
      {change.isError && (
        <Alert severity="warning">Change not confirmed. Reload before trying again.</Alert>
      )}
      {editing ? (
        <>
          <TextField
            multiline
            label="My finding"
            value={text}
            onChange={e => set(e.target.value)}
            error={text.trim().length > 500}
            helperText={text.trim().length + ' / 500 · Keep private code out of your note.'}
          />
          <Button
            variant="contained"
            disabled={!text.trim() || text.trim().length > 500 || change.isPending}
            onClick={() => change.mutate('accept')}
          >
            Save finding
          </Button>
          <Button disabled={change.isPending} onClick={() => edit(false)}>
            Cancel
          </Button>
        </>
      ) : (
        <>
          <Button variant="outlined" disabled={change.isPending} onClick={() => edit(true)}>
            Review and accept
          </Button>
          {n.disposition !== 'later' && (
            <Button disabled={change.isPending} onClick={() => change.mutate('later')}>
              Set aside
            </Button>
          )}
          {n.disposition !== 'dismissed' && (
            <Button disabled={change.isPending} onClick={() => change.mutate('dismissed')}>
              Dismiss
            </Button>
          )}
          {['dismissed', 'later'].includes(n.disposition || '') && (
            <Button disabled={change.isPending} onClick={() => change.mutate('open')}>
              Restore suggestion
            </Button>
          )}
        </>
      )}
    </Stack>
  );
}

export function ReviewNote({
  assign,
  n,
  j,
  links,
  href,
  parent,
  back,
  fix,
}: {
  n: Note;
  j: Journey;
  links: ReviewLinks;
  href: string;
  parent: string;
  back: string;
  fix: boolean;
  assign?: boolean;
}) {
  const current = !!n.note && n.note.version > (last(j, 'goal')?.version ?? 0);
  const canPlan = current && n.note?.data.planningEligible === true && !n.tasks.length;
  const active = !j.closed && j.flags.drafts;
  const [assigning, setAssigning] = useState(!!assign);
  const canAssign = !!(
    active &&
    j.product &&
    j.flags.execution &&
    j.choices?.services?.length &&
    (n.suggestion || canPlan) &&
    n.source &&
    citations(n).length &&
    (!n.saved || n.saved.result === 'complete') &&
    !['later', 'dismissed'].includes(n.disposition ?? '')
  );
  const suggested = canAssign && suggestedService(n, j.choices!.services);
  const link = linked(n);
  const role = findingSpecialist(undefined, citations(n)[0]?.topic, link?.serviceName);
  const done = verified(n);
  const check = n.tasks.length === 1 ? n.tasks[0] : undefined;
  const offer = matching(j.offers, role)[0];
  const journey = (step: string, extra: Record<string, string> = {}) =>
    pathFor(j.product) +
    '?' +
    new URLSearchParams({
      step,
      from: 'note',
      note: n.id,
      specialist: role,
      back: href.split('?')[1] || '',
      ...extra,
    });
  const report =
    links.aiReport(String(n.record.review)) +
    '&back=' +
    encodeURIComponent(href.split('?')[1] || '');
  const scope = String(n.record.revision || n.tasks[0]?.task.revision || '');
  const help = journey('help', { specialist: role });
  const experts = j.product && (!n.saved || n.saved.result === 'complete') && !done
    ? <FindingHelp product={j.product} service={link?.service || (suggested ? suggested.id : undefined)} note={n} />
    : null;
  const taskList = n.tasks.map(({ task, key, link: target, verified: status }) => {
    const ws = target && paths(j.product!, target.workspace);
    const milestone = task.receipt?.milestones?.[0];
    const proof = task.reviews[0]?.data;
    return (
      <Stack key={key} spacing={0.8} sx={{ borderTop: 1, borderColor: 'divider', pt: 1.5 }}>
        <Typography variant="body2" color="text.secondary">
          {target
            ? target.serviceName +
              ' · ' +
              target.workspaceName +
              ' · ' +
              (target.lead ? 'Lead: ' + target.lead : 'No service lead')
            : task.workspace
              ? 'Previous workspace assignment'
              : task.step.kind === 'test'
                ? 'Owner check · ' + (task.step.assignee || 'Not recorded')
                : 'Individual task'}
        </Typography>
        {(fix || task.step.title !== noteHeading(n)) && (
          <Typography fontWeight={600}>{task.step.title}</Typography>
        )}
        {(!n.source || task.step.proof !== n.source.verify || fix) && (
          <Typography variant="body2">{task.step.proof}</Typography>
        )}
        <Typography
          variant="body2"
          color={status === 'unverified' ? 'warning.dark' : 'success.dark'}
        >
          {task.stale
            ? 'Code changed · Check again'
            : status === 'code'
              ? 'Verified by code review'
              : status === 'observation'
                ? 'Confirmed manually'
                : proof?.status === 'still-open'
                  ? 'Still open'
                  : proof?.status === 'reopened'
                    ? 'Reopened'
                    : proof
                      ? 'Inconclusive'
                      : 'Not verified'}
        </Typography>
        {task.issue && <Alert severity="info">{task.issue}</Alert>}
        {task.workspace && !target && (
          <Alert severity="warning">
            This service link is no longer confirmed. Review the original assignment before making
            changes.
          </Alert>
        )}
        <Stack direction="row" flexWrap="wrap" gap={1}>
          {active && !task.issue && (!check || fix) && (
            <Button component={Link} variant="outlined" href={journey('proof:' + key)}>
              {proof
                ? 'Review check'
                : task.step.kind === 'test'
                  ? 'Check the result'
                  : 'Verify fix'}
            </Button>
          )}
          {ws && target && (
            <Button
              component={Link}
              href={
                ws.service(target.module) +
                '&' +
                new URLSearchParams({ sourceNote: n.id, returnNote: href.split('?')[1] || '' })
              }
            >
              View service
            </Button>
          )}
          {ws && milestone && j.milestones?.[milestone] && (
            <Button component={Link} href={ws.milestone(milestone)}>
              Milestone
            </Button>
          )}
          <Button component={Link} href={journey('apply:' + task.entry.version)}>
            Saved work
          </Button>
        </Stack>
      </Stack>
    );
  });
  const label = sourceLabel(n) + ' · ' + noteStatus(n);
  if (fix && !n.suggestion)
    return (
      <ReviewPage parent={href} back="Finding" title="Who will handle this?" sub={noteHeading(n)}>
        <Split
          aside={
            <>
              <Typography variant="h4">Expert help</Typography>
              {experts}
              <Typography>{role}</Typography>
              <Typography>
                {offer
                  ? estimate(offer) + ' · ' + offer.window
                  : 'No published estimate for this role. Quote needed.'}
              </Typography>
              {offer && <Typography variant="body2">{offer.deliverable}</Typography>}
              <Typography variant="body2" color="text.secondary">
                A service estimate covers its full scope. A quote for this fix is separate.
              </Typography>
              {link && (
                <Box sx={{ pt: 1.5, borderTop: 1, borderColor: 'divider' }}>
                  <Typography fontWeight={600}>Full service · {link.serviceName}</Typography>
                  <Typography>
                    {[link.estimate || 'Estimate unavailable', link.timeline]
                      .filter(Boolean)
                      .join(' · ')}
                  </Typography>
                </Box>
              )}
              {j.flags.help && active ? (
                <Next href={help}>Explore expert help</Next>
              ) : (
                <Typography>Consultations unavailable.</Typography>
              )}
            </>
          }
        >
          {taskList.length ? (
            <>
              <Typography variant="h4">Already planned</Typography>
              {taskList}
              {link && (
                <Row
                  icon={<IconUsers />}
                  href={
                    paths(j.product!, link.workspace).service(link.module) +
                    '&' +
                    new URLSearchParams({
                      sourceNote: n.id,
                      returnNote: href.split('?')[1] || '',
                      lead: '1',
                    })
                  }
                  title="Choose the service lead"
                  hint="Assign yourself or a workspace teammate. This affects the whole service."
                />
              )}
            </>
          ) : canPlan && active ? (
            <Box>
              <Row
                icon={<IconUser />}
                href={journey('plan', { destination: 'self' })}
                title="I’ll handle it"
                hint="Write the fix and how you’ll check it."
              />
              {j.flags.execution &&
                (j.choices?.workspaces?.length ? (
                  <Row
                    icon={<IconUsers />}
                    href={journey('plan', { destination: 'team' })}
                    title="Work with my team"
                    hint="Choose a workspace and service, then assign the service lead."
                  />
                ) : (
                  <Row
                    icon={<IconBriefcase />}
                    href={paths(j.product!, '').list}
                    title="Create a workspace"
                    hint="Add a service to work with your team."
                  />
                ))}
            </Box>
          ) : (
            <Alert severity="info">
              This note is not available for new work. Check the review and current goal first.
            </Alert>
          )}
        </Split>
      </ReviewPage>
    );
  const heading = noteHeading(n);
  return (
    <ReviewPage parent={parent} back={back} title={heading} sub={label}>
      <Split
        intro={
          n.source ? (
            <>
              <Typography variant="h4">Why it matters</Typography>
              <Typography>{n.source.impact}</Typography>
            </>
          ) : null
        }
        aside={
          <>
            <Typography variant="h4">
              {done
                ? 'Verification'
                : assigning && canAssign
                  ? 'Assign fix'
                  : n.suggestion
                    ? 'Your decision'
                    : 'Next step'}
            </Typography>
            {canAssign && !assigning && (
              <>
                {suggested && (
                  <Typography variant="body2">
                    Suggested service: <strong>{suggested.name}</strong>
                  </Typography>
                )}
                <Button variant="contained" onClick={() => setAssigning(true)}>
                  Assign fix
                </Button>
              </>
            )}
            {assigning && canAssign ? (
              <FixAssignment
                key={n.id}
                note={n}
                j={j}
                href={href}
                cancel={() => setAssigning(false)}
              />
            ) : n.saved && n.saved.result !== 'complete' ? (
              <Alert severity="info">
                {n.saved.result === 'pending'
                  ? 'The final review is pending. This suggestion is not ready to assign.'
                  : 'This review did not finish. Its evidence is available for reference only.'}
              </Alert>
            ) : n.suggestion ? (
              <Suggestion n={n} j={j} links={links} href={href} />
            ) : (
              <>
                {done &&
                  n.tasks.map(({ key, task, verified: status }) => {
                    const result = task.reviews[0]?.data;
                    const short = (value: unknown) =>
                      String(value).replace(/^([0-9a-f]{10})[0-9a-f]{30}$/, '$1');
                    return (
                      result && (
                        <Stack spacing={0.5} key={key}>
                          <Typography color="success.dark" fontWeight={600}>
                            {status === 'code' ? 'Code check passed' : 'Confirmed manually'}
                          </Typography>
                          <Typography>{String(result.coverage)}</Typography>
                          <Typography variant="body2" color="text.secondary">
                            {short(result.baseline || task.revision)} → {short(result.target)}
                          </Typography>
                        </Stack>
                      )
                    );
                  })}
                {active && check && !check.task.issue && (
                  <Next href={journey('proof:' + check.key)}>
                    {check.task.reviews.length
                      ? 'Review check'
                      : check.task.step.kind === 'test'
                        ? 'Check the result'
                        : 'Verify fix'}
                  </Next>
                )}
                {link && (
                  <Row
                    icon={<IconBriefcase size={20} />}
                    title={link.workspaceName}
                    href={paths(j.product!, link.workspace).home}
                    hint={
                      link.serviceName +
                      ' · ' +
                      (link.lead ? 'Lead: ' + link.lead : 'No lead assigned')
                    }
                  />
                )}
                {link && active && !done && (
                  <Next
                    href={
                      paths(j.product!, link.workspace).service(link.module) +
                      '&' +
                      new URLSearchParams({
                        sourceNote: n.id,
                        returnNote: href.split('?')[1] || '',
                        lead: '1',
                      })
                    }
                  >
                    {link.lead ? 'Change service lead' : 'Choose a lead'}
                  </Next>
                )}
                {active && !link && (
                  <Next href={href + '&task=fix'}>
                    {n.tasks.length ? 'Review assignment' : 'Choose who can help'}
                  </Next>
                )}
                {link && active && (
                  <Button component={Link} href={href + '&task=help'}>
                    Review assignment and expert help
                  </Button>
                )}
                {active &&
                  !done &&
                  current &&
                  n.note?.data.adviceEligible === true &&
                  j.flags.assistance &&
                  !j.optedOut && (
                    <Button
                      component={Link}
                      href={journey('assist')}
                      startIcon={<IconSparkles size={17} />}
                    >
                      Ask LoomAI
                    </Button>
                  )}
                {n.note && (
                  <Button component={Link} href={journey('entry:' + n.note.version)}>
                    Original note
                  </Button>
                )}
              </>
            )}
            {n.saved?.origin !== 'chat' && (
              <Button component={Link} href={report} endIcon={<IconArrowRight size={16} />}>
                Source review
              </Button>
            )}
          </>
        }
      >
        {n.source && (!assigning || !canAssign) && (
          <>
            <Typography variant="h4">Suggested fix</Typography>
            <Typography>{n.source.recommendation}</Typography>
            <Typography variant="h4">How to check it</Typography>
            <Typography>{n.source.verify}</Typography>
            {experts}
          </>
        )}
        {n.note && heading !== n.note.data.text && n.source?.reason !== n.note.data.text && (
          <details>
            <summary>Original finding</summary>
            <Typography>
              <strong>Your note: </strong>
              {String(n.note.data.text)}
            </Typography>
          </details>
        )}
        {taskList.length > 0 && (
          <>
            <Typography variant="h4">Work and verification</Typography>
            {openTasks(n).length > 0 && (
              <Typography color="text.secondary">
                One finding · {openTasks(n).length} {openTasks(n).length === 1 ? 'check' : 'checks'}{' '}
                left
              </Typography>
            )}
            {taskList}
          </>
        )}
        <Box sx={{ borderTop: 1, borderColor: 'divider', pt: 2 }}>
          <Stack direction="row" gap={1}>
            <IconFlag size={18} />
            <Typography variant="h4">Evidence</Typography>
          </Stack>
          {n.source ? (
            <Typography mt={1}>
              {n.source.reason} · Confidence: {n.source.confidence}
            </Typography>
          ) : n.suggestion ? (
            <Typography>{n.suggestion.summary}</Typography>
          ) : (
            <Typography mt={1} color="text.secondary">
              Saved record only. Original evidence may have expired or become unavailable.
            </Typography>
          )}
          {citations(n).map(c => (
            <Typography key={c.step + ':' + c.index} variant="body2" mt={1}>
              {areaLabel(c.topic, n.saved?.skills)} · {c.path}:{c.line}
            </Typography>
          ))}
          {scope && (
            <Typography variant="body2" mt={1} color="text.secondary">
              {String(n.record.repository || 'Version')} · {scope}
            </Typography>
          )}
          {n.saved && (
            <Typography variant="body2" color="text.secondary">
              {n.saved.origin === 'chat' ? 'Specialist chat' : 'Repository review'} ·{' '}
              {new Date(n.saved.startedAt).toLocaleDateString()}
            </Typography>
          )}
        </Box>
      </Split>
    </ReviewPage>
  );
}
