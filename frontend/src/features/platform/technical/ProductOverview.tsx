import { Alert, Box, Button, LinearProgress, Stack, Typography } from '@mui/material';
import {
  IconArrowRight,
  IconChevronDown,
  IconCircleCheck,
  IconClipboardCheck,
  IconFlag,
  IconGitBranch,
  IconHistory,
  IconListCheck,
  IconScan,
  IconSparkles,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';

import { privateEngageEnabled } from '@/config/demoCapabilities';

import { postJson } from '../api';
import { last, pathFor, type Journey } from '../journey/journey';
import { reviewUrl } from '../review/githubAuthorization';
import { areaLabel } from '../review/reviewModel';
import { status, useTalent, type Work } from '../talent/model';
import type { ProductProfile } from '../types';

import { findingLabel, improvementPlan, requestPath, short } from './improvement';
import OverviewHelp from './OverviewHelp';
import { Row } from './ReviewLayout';
import { citations, linked, noteHeading, taskSummary, verified, type Note } from './reviewNotes';
import { reviewsFor } from './reviews';
import useCodeAccess from './useCodeAccess';

const linkTo = (product: string, n: Note) => reviewsFor(product).note(n.id) + '&origin=product';
const area = (n: Note) => {
  const topic = citations(n)[0]?.topic;
  return topic ? areaLabel(topic, n.saved?.skills) : undefined;
};
const line = { borderTop: 1, py: 2 };
const row = { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 };
const between = { ...row, justifyContent: 'space-between' };

function Guidance({
  j,
  notes,
  reload,
}: {
  j: Journey;
  notes: Note[];
  reload: () => Promise<unknown>;
}) {
  const [confirm, show] = useState(false);
  const { snapshot, advice, shortlist: candidates = [] } = j.improvement!;
  const query = useMutation({
    retry: false,
    mutationFn: () =>
      postJson<{ status: string }, object>('/journeys/products/' + j.product + '/prioritize', {
        command: crypto.randomUUID(),
        snapshot,
        confirm: true,
      }),
    onSettled: async () => {
      show(false);
      await reload();
    },
  });
  if (query.isPending || advice?.status === 'pending')
    return (
      <Stack gap={1} role="status">
        <Typography>Preparing your recommendation…</Typography>
        <LinearProgress />
      </Stack>
    );
  if (advice?.status === 'draft') return null;
  return (
    <Stack gap={1.2} alignItems="flex-start">
      {(query.isError || advice?.status === 'unconfirmed' || advice?.status === 'stale') && (
        <Alert severity="warning">
          LoomAI could not confirm a recommendation. Your saved findings are unchanged.
        </Alert>
      )}
      {advice?.status === 'question' && (
        <Typography>
          <strong>LoomAI asks: </strong>
          {advice.question}
        </Typography>
      )}
      {confirm ? (
        <>
          <Typography fontWeight={600}>
            {candidates.length > 1
              ? 'Ask LoomAI to compare these findings?'
              : 'Ask LoomAI about this finding?'}
          </Typography>
          <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
            {candidates.map(id => (
              <li key={id}>{notes.find(n => n.id === id)?.title}</li>
            ))}
          </Box>
          <Typography variant="body2" color="text.secondary">
            Shares your goal, milestone, titles, impact, suggested checks, priority and confidence.
            No code, assignment or new review.
          </Typography>
          <Box sx={row}>
            <Button onClick={() => query.mutate()} variant="contained">
              Ask LoomAI
            </Button>
            <Button onClick={() => show(false)}>Cancel</Button>
          </Box>
        </>
      ) : (
        <Button startIcon={<IconSparkles size={18} />} onClick={() => show(true)}>
          Ask LoomAI about priorities
        </Button>
      )}
    </Stack>
  );
}

function Progress({
  product,
  notes,
  expanded,
  toggle,
}: {
  product: string;
  notes: Note[];
  expanded: boolean;
  toggle: () => void;
}) {
  const complete = notes.filter(verified);
  const count = complete.length;
  const assigned = notes.filter(n => !verified(n) && n.tasks.length).length;
  return (
    <Stack gap={1.25} sx={{ ...line, borderColor: 'divider', pb: 0 }}>
      <Box sx={between}>
        <Typography variant="h4" component="h2">
          Fix progress
        </Typography>
        {expanded ? (
          <Button onClick={toggle}>Back to overview</Button>
        ) : (
          <Button onClick={toggle} startIcon={<IconHistory size={18} />}>
            See evidence
          </Button>
        )}
      </Box>
      {notes.length > 0 ? (
        <>
          <LinearProgress
            aria-label="Verified findings"
            variant="determinate"
            value={(count * 100) / notes.length}
            color="success"
            sx={{ height: 8, borderRadius: '4px', bgcolor: 'action.hover' }}
          />
          <Box sx={between}>
            <Typography fontWeight={600}>
              {count} of {notes.length} verified
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {assigned} awaiting checks · {notes.length - count - assigned} unassigned
            </Typography>
          </Box>
        </>
      ) : (
        <Typography>No active findings in this plan.</Typography>
      )}
      {expanded && (
        <>
          <Typography color="text.secondary">
            Each finding counts once. All its checks must pass for the current scope. Launch
            readiness is assessed separately.
          </Typography>
          {[...complete, ...notes.filter(n => !verified(n))].map(n => (
            <Row
              key={n.id}
              href={linkTo(product, n)}
              icon={verified(n) ? <IconCircleCheck color="teal" /> : <IconClipboardCheck />}
              title={noteHeading(n)}
              hint={
                <Stack component="span" gap={0.35}>
                  <strong>{findingLabel(n)}</strong>
                  {n.tasks.map(({ task, verified: method, key }) => {
                    const proof = task.reviews[0]?.data;
                    const from = short(
                      proof?.baseline || task.entry.data.findingRevision || task.revision
                    );
                    const target = short(proof?.target);
                    return (
                      <span key={key}>
                        {[
                          task.step.title,
                          method === 'code'
                            ? 'Code review'
                            : method === 'observation'
                              ? 'Manual evidence'
                              : task.stale
                                ? 'Previous code'
                                : 'Not verified',
                          target && from ? from + ' → ' + target : from,
                          proof?.coverage ? String(proof.coverage) : task.step.proof,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    );
                  })}
                </Stack>
              }
            />
          ))}
          <Button component={Link} href={reviewsFor(product).history}>
            Review history
          </Button>
        </>
      )}
    </Stack>
  );
}

function Priority({
  j,
  n,
  request,
  recommended,
  plan,
}: {
  j: Journey;
  n: Note;
  request: Work | undefined;
  recommended: boolean;
  plan: () => void;
}) {
  const [why, toggle] = useState(false);
  const advice = recommended ? j.improvement?.advice : undefined;
  const refs = citations(n);
  const { source } = n;
  const assigned = !!n.tasks.length;
  const task = n.tasks.length === 1 ? n.tasks[0] : undefined;
  const failed = ['Still open', 'Reopened', 'Check changed code'].includes(findingLabel(n));
  const href = linkTo(j.product!, n);
  const verify =
    task && !task.task.issue && j.flags.drafts
      ? pathFor(j.product) +
        '?' +
        new URLSearchParams({
          step: 'proof:' + task.key,
          from: 'note',
          note: n.id,
          back: href.split('?')[1] || '',
        })
      : undefined;
  const quote =
    request &&
    ['SENT', 'TEAM_REVIEW', 'QUOTED', 'DELIVERED', 'ASSIGNED'].includes(request.state) &&
    !failed
      ? request
      : undefined;
  const label = quote
    ? status(quote.state)
    : failed
      ? findingLabel(n)
      : assigned
        ? 'Next in your action plan'
        : recommended
          ? 'LoomAI recommends'
          : n.note
            ? 'Accepted finding'
            : 'AI review suggestion';
  const title = assigned
    ? task?.task.step.title || noteHeading(n)
    : source?.recommendation || noteHeading(n);
  const description = failed
    ? 'The last check did not confirm this fix for the current code.'
    : request?.state === 'DELIVERED'
      ? 'The provider has submitted evidence. Review the delivery before checking the fix.'
      : request?.state === 'ACCEPTED'
        ? 'Delivery accepted. Verify the change against the original finding.'
        : quote?.state === 'QUOTED'
          ? 'Review the price, deliverables and due date before assigning this work.'
          : quote?.state === 'SENT' || quote?.state === 'TEAM_REVIEW'
            ? 'Your brief is with ' + quote.name + '. No work has been assigned.'
            : assigned
              ? taskSummary(n)
              : advice?.why || source?.impact || n.title;
  return (
    <Stack gap={1.65} alignItems="flex-start" sx={{ minWidth: 0 }}>
      <Box sx={{ ...row, color: failed ? 'warning.dark' : 'success.dark' }}>
        {assigned ? <IconClipboardCheck size={19} /> : <IconSparkles size={20} />}
        <Typography fontWeight={700} color="inherit">
          {label}
        </Typography>
      </Box>
      <Typography
        component="h2"
        variant="h2"
        sx={{ fontSize: { xs: 22, md: 27 }, lineHeight: 1.22 }}
      >
        {title}
      </Typography>
      {description !== title && (
        <Typography sx={{ fontSize: 16, lineHeight: 1.55 }} color="text.secondary">
          {description}
        </Typography>
      )}
      <Box sx={row}>
        {source?.priority && (
          <Typography
            fontWeight={700}
            variant="body2"
            color={source.priority === 'high' ? 'warning.dark' : 'text.primary'}
            sx={{ '&::first-letter': { textTransform: 'uppercase' } }}
          >
            {source.priority} priority
          </Typography>
        )}
        <Typography variant="body2" color="text.secondary">
          {[
            area(n),
            refs.length ? refs.length + ' citation' + (refs.length === 1 ? '' : 's') : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Typography>
      </Box>
      <Box sx={row}>
        <Button
          component={Link}
          variant="contained"
          endIcon={<IconArrowRight size={17} />}
          sx={{ minHeight: 44 }}
          href={quote ? requestPath(quote) : verify || href}
        >
          {quote
            ? (
                {
                  QUOTED: 'Review quote',
                  SENT: 'View request',
                  TEAM_REVIEW: 'View request',
                  ASSIGNED: 'View delivery',
                  DELIVERED: 'Review delivery',
                } as Record<string, string>
              )[quote.state]
            : verify
              ? failed
                ? 'Review failed check'
                : 'Verify fix'
              : assigned || !n.source
                ? 'Review finding'
                : 'Review the fix'}
        </Button>
        <Button
          variant="outlined"
          aria-expanded={why}
          onClick={() => toggle(!why)}
          endIcon={<IconChevronDown size={16} style={{ transform: why ? 'rotate(180deg)' : '' }} />}
        >
          {why ? 'Hide details' : 'Why first?'}
        </Button>
        {(verify || quote) && (
          <Button component={Link} href={href}>
            Review finding
          </Button>
        )}
        {assigned && <Button onClick={plan}>Open action plan</Button>}
      </Box>
      {why && (
        <Stack gap={1} sx={{ borderLeft: 3, borderColor: 'success.main', pl: 2 }}>
          <Typography fontWeight={600}>{noteHeading(n)}</Typography>
          <Typography>
            {advice?.outcome ||
              (assigned
                ? 'This work still needs evidence of a fix.'
                : source?.reason || 'This is an open finding in your current scope.')}
          </Typography>
          {!recommended && !assigned && !request && (
            <Typography variant="body2" color="text.secondary">
              ProdUS orders saved suggestions by priority, acceptance and confidence.
            </Typography>
          )}
          {refs.map(c => (
            <Typography key={c.step + ':' + c.index} variant="body2" color="text.secondary">
              {c.path}:{c.line} · {short(n.record.revision)}
            </Typography>
          ))}
          {!!advice?.unknowns?.length && (
            <Typography>
              <strong>Still unknown: </strong>
              {advice.unknowns.join(' ')}
            </Typography>
          )}
          {source && (
            <Typography>
              <strong>How to verify: </strong>
              {source.verify}
            </Typography>
          )}
        </Stack>
      )}
    </Stack>
  );
}

export default function ProductOverview({
  product,
  j,
  notes,
  reload,
  reviewEnabled,
  plan,
  fallback,
  guard,
  partial,
  launch,
}: {
  product: ProductProfile;
  j: Journey;
  notes: Note[];
  reload: () => Promise<unknown>;
  reviewEnabled: boolean;
  plan: () => void;
  fallback: ReactNode;
  guard: boolean;
  partial: boolean;
  launch: string;
}) {
  const [progress, setProgress] = useState(false);
  const links = reviewsFor(product.id);
  const {
    first: repo,
    reconnect,
    options,
    lostPrivate,
  } = useCodeAccess(product.id, reviewEnabled, true);
  const requests = useTalent<Work[]>('requests', !!notes.length && !j.closed);
  const { first, active, current, done, requestByNote, recommended, ask } = improvementPlan(
    j,
    notes,
    requests.isError ? [] : requests.data
  );
  const goal = last(j, 'goal');
  const recent = j.savedReviews?.[0];
  const pending = options.data?.recent?.find(
    r => !r.archived && r.expiresAt > Date.now() && r.started && !r.outcome
  );
  const waiting = !!pending || j.savedReviews?.some(r => r.result === 'pending');
  const blocked = guard || !!j.releaseScope?.blockers || !!j.closed;
  const show = !blocked && !waiting && !!first;
  const offer = first && requestByNote.get(first.id);
  const start = !!reviewEnabled && !waiting;
  const repoLabel = repo ? repo.name + ' / ' + repo.branch : recent?.source?.repository;
  const milestone = String(goal?.data.milestone || product.summary || '');
  return (
    <Stack
      gap={2}
      sx={{
        minWidth: 0,
        '& svg': { flexShrink: 0 },
        '& button,& a': {
          maxWidth: '100%',
          overflowWrap: 'anywhere',
          whiteSpace: 'normal',
          scrollMarginBottom: 110,
        },
      }}
    >
      <Box sx={between}>
        <Typography component="h1" variant="h2" sx={{ fontSize: { xs: 26, sm: 34 } }}>
          {product.name}
        </Typography>
        {start && (
          <Button
            component={Link}
            variant="outlined"
            href={
              reconnect
                ? reviewUrl(product.id) + '&connect=' + (lostPrivate ? 'private' : 'github')
                : links.home
            }
            startIcon={<IconScan size={18} />}
          >
            {reconnect ? 'Connect repository' : 'New review'}
          </Button>
        )}
      </Box>
      <Box sx={{ ...row, color: 'text.secondary', columnGap: 2 }}>
        {milestone && (
          <Typography sx={row}>
            <IconFlag size={17} />
            {milestone}
          </Typography>
        )}
        {repoLabel && (
          <Typography sx={row}>
            <IconGitBranch size={17} />
            {repoLabel}
            {recent?.source?.revision && (!repo || repo.name === recent.source.repository)
              ? ' · reviewed ' + short(recent.source.revision)
              : ''}
          </Typography>
        )}
      </Box>
      <Box
        component="nav"
        aria-label="Product views"
        sx={{
          display: 'flex',
          borderBottom: 1,
          borderColor: 'divider',
          '& a,& button': {
            borderRadius: 0,
            minWidth: 0,
            px: { xs: 1, sm: 2 },
            minHeight: 44,
            color: 'text.secondary',
          },
          '& button[aria-current]': {
            color: 'text.primary',
            fontWeight: 700,
            borderBottom: 3,
            borderColor: 'primary.main',
          },
        }}
      >
        <Button aria-current={!progress ? 'page' : undefined} onClick={() => setProgress(false)}>
          Overview
        </Button>
        <Button component={Link} href={links.list()}>
          Findings
        </Button>
        <Button aria-current={progress ? 'page' : undefined} onClick={() => setProgress(true)}>
          Progress
        </Button>
        {privateEngageEnabled() &&
          j.savedReviews?.some(
            r => r.productId === product.id && r.origin === 'chat' && r.result === 'complete'
          ) && (
            <Button component={Link} href="/engage" prefetch={false}>
              Chat
            </Button>
          )}
      </Box>
      {partial && (
        <Alert severity="warning" action={<Button onClick={() => void reload()}>Retry</Button>}>
          Some AI reports are unavailable.
        </Alert>
      )}
      {j.closed ? (
        <Typography>This decision is closed. Your findings and evidence are saved.</Typography>
      ) : (
        blocked && fallback
      )}
      {waiting && !j.closed && (
        <Alert
          severity="info"
          action={
            <Button component={Link} href={pending ? links.aiReport(pending.ref) : links.list()}>
              View review
            </Button>
          }
        >
          Review in progress. Results may change.
        </Alert>
      )}
      {!waiting && recent?.result === 'incomplete' && (
        <Alert severity="warning">
          The latest review was incomplete. Only earlier completed work can be prioritized.
        </Alert>
      )}
      {!progress && (
        <>
          {show && first ? (
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: {
                  xs: 'minmax(0,1fr)',
                  md: 'minmax(0,1.65fr) minmax(260px,1fr)',
                },
                gap: { xs: 2, md: 4 },
                py: 1,
              }}
            >
              <Priority
                key={first.id}
                j={j}
                n={first}
                request={offer}
                recommended={recommended}
                plan={plan}
              />
              <Box
                component="aside"
                sx={{
                  minWidth: 0,
                  borderLeft: { xs: 0, md: 1 },
                  borderTop: { xs: 1, md: 0 },
                  borderColor: { xs: 'divider', md: 'divider' },
                  pl: { md: 3 },
                  pt: { xs: 2, md: 0 },
                }}
              >
                <OverviewHelp
                  product={product}
                  j={j}
                  n={first}
                  request={offer}
                  loading={requests.isLoading}
                  error={requests.isError}
                  href={linkTo(product.id, first)}
                />
              </Box>
            </Box>
          ) : (
            !blocked &&
            !waiting &&
            (done.length && current.length === done.length ? (
              <Stack gap={1}>
                <Typography variant="h3">All tracked fixes verified</Typography>
                <Typography>
                  {done.length} checked for this scope. Review launch evidence separately.
                </Typography>
              </Stack>
            ) : recent && !current.length ? (
              <Stack gap={1}>
                <Typography variant="h3">No active fixes</Typography>
                <Typography>
                  Check the review scope and any findings set aside before deciding what to do next.
                </Typography>
              </Stack>
            ) : (
              fallback
            ))
          )}
          {!j.closed && active.length > (show ? 1 : 0) && (
            <Box>
              <Box sx={between}>
                <Typography variant="h4" component="h2">
                  {show ? 'Also in your plan' : 'Saved work'}
                </Typography>
                <Button
                  component={Link}
                  href={links.list()}
                  startIcon={<IconListCheck size={17} />}
                >
                  All findings
                </Button>
              </Box>
              {active.slice(show ? 1 : 0, show ? 4 : 3).map(n => {
                const w = requestByNote.get(n.id);
                return (
                  <Row
                    key={n.id}
                    icon={<IconClipboardCheck size={20} />}
                    title={noteHeading(n)}
                    href={linkTo(product.id, n)}
                    hint={[
                      w ? status(w.state) : findingLabel(n),
                      linked(n)?.serviceName || area(n),
                      w?.name || linked(n)?.lead,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  />
                );
              })}
            </Box>
          )}
        </>
      )}
      {(progress || current.length > 0) && (
        <Progress
          product={product.id}
          notes={current}
          expanded={progress}
          toggle={() => setProgress(!progress)}
        />
      )}
      {!blocked && current.length > 0 && (
        <Typography variant="body2" color="text.secondary">
          {launch}
        </Typography>
      )}
      {!progress &&
        show &&
        !requests.isError &&
        !requests.isFetching &&
        (ask ? (
          <Guidance key={j.improvement?.snapshot} j={j} notes={notes} reload={reload} />
        ) : (
          !!first?.suggestion &&
          !j.flags.assistance &&
          !j.optedOut && (
            <Typography color="text.secondary" variant="body2">
              AI guidance unavailable · Showing saved review evidence
            </Typography>
          )
        ))}
    </Stack>
  );
}
