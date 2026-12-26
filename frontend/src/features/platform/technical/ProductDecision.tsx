import { Box, Button, Stack, Typography } from '@mui/material';
import {
  IconAlertTriangle,
  IconArrowRight,
  IconClock,
  IconClipboardCheck,
  IconUsers,
} from '@tabler/icons-react';
import Link from 'next/link';

import type { OwnerLaunchStatus } from '../ownerWorkspaceModel';
import type { OwnerScannerProofSummary } from '../OwnerWorkspaceScannerProofAction';

import type { Note } from './reviewNotes';
import { WorkPriority } from './PlanPriority';
import { reviewsFor, open } from './reviews';
export default function ProductDecision({
  work,
  productId,
  proof,
  launch,
  plan,
  risks,
}: {
  productId: string;
  work?: Note | undefined;
  proof: OwnerScannerProofSummary;
  launch: OwnerLaunchStatus;
  plan: () => void;
  risks: { id: string }[];
}) {
  const links = reviewsFor(productId);
  const { review, unavailable, loading, active } = proof;
  const currentRisks = proof.currentRisks?.filter(r => r.productProfileId === productId);
  const firstBlocker =
    proof.firstBlocker?.productProfileId === productId && open(proof.firstBlocker)
      ? proof.firstBlocker
      : undefined;
  const blocked = !!firstBlocker || launch.blockerCount > 0;
  const priority =
    work && !blocked && !active && !unavailable && !review?.incomplete ? work : undefined;
  const recorded =
    !!priority ||
    !!review ||
    !!proof.completedChecks ||
    !!currentRisks?.length ||
    !!risks.length ||
    blocked;
  const top = firstBlocker || currentRisks?.find(open);
  const incomplete = review?.incomplete;
  const focus =
    firstBlocker || (!blocked && !active && !unavailable && !incomplete ? top : undefined);
  const findingUrl = priority
    ? links.note(priority.id) + '&origin=product'
    : focus && links.finding(focus.id) + '&origin=product';
  const pending = loading && !recorded;
  const Icon = blocked ? IconAlertTriangle : active ? IconClock : IconClipboardCheck;
  const tone = blocked
    ? 'error.dark'
    : active
      ? 'info.dark'
      : unavailable || incomplete
        ? 'warning.dark'
        : 'text.primary';
  const verdict = pending
    ? 'Checking review status'
    : blocked
      ? 'Not ready to launch'
      : unavailable
        ? 'Review status unavailable'
        : active
          ? 'Review in progress'
          : incomplete
            ? 'Review incomplete'
            : !recorded
              ? 'Check your product before launch'
              : launch.label === 'Evidence needed'
                ? 'Launch readiness not confirmed'
                : launch.headline;
  const reason = pending
      ? ''
      : firstBlocker
        ? firstBlocker.title
        : blocked
          ? launch.headline
          : unavailable
            ? 'Open technical reviews to retry or check saved results.'
            : active
              ? 'Your results may change while checks are running.'
              : incomplete
                ? 'Missing checks do not confirm fixes.'
                : !recorded
                  ? 'Start with a technical review to see what needs attention.'
                  : top?.title ||
                    (launch.label === 'Evidence needed'
                      ? 'Check overall coverage before deciding to launch.'
                      : launch.reason);
  const count = launch.blockerCount;
  if (priority) return <Stack gap={1}>
    <WorkPriority product={productId} note={priority} onPlan={plan}/>
    <Typography variant="body2" color="text.secondary">{verdict}
      {review && <> · Latest scan: {review.label} · {review.context}</>}
    </Typography>
  </Stack>;
  return (
    <Stack
      gap={1.25}
      alignItems="flex-start"
      sx={{ borderTop: 1, borderBottom: 1, borderColor: 'divider', py: 2, minWidth: 0 }}
    >
      <Stack
        direction="row"
        gap={1}
        alignItems="center"
        sx={{ color: tone, '& svg': { flexShrink: 0 } }}
      >
        <Icon size={21} aria-hidden />
        <Typography component="h2" variant="h4" color="inherit">
          {verdict}
          {firstBlocker && ' · ' + count + ' blocker' + (count === 1 ? '' : 's')}
        </Typography>
      </Stack>
      {reason && (
        <Typography
          fontWeight={firstBlocker ? 700 : 400}
          sx={{ fontSize: firstBlocker ? { xs: 19, md: 22 } : 16, lineHeight: 1.35 }}
        >
          {reason}
        </Typography>
      )}
      {!priority && focus?.businessRisk && focus.businessRisk !== reason && (
        <Typography color="text.secondary">{focus.businessRisk}</Typography>
      )}
      {blocked && (incomplete || active || unavailable) && (
        <Typography color="warning.dark">
          {unavailable
            ? 'Some results are unavailable.'
            : active
              ? 'A review is still in progress.'
              : 'The latest review was incomplete. This blocker is not verified as fixed.'}
        </Typography>
      )}
      {recorded && (
        <Stack direction="row" gap={1} flexWrap="wrap">
          {findingUrl && (
            <Button
              variant="contained"
              component={Link}
              href={findingUrl}
              endIcon={<IconArrowRight size={18} />}
            >
              {firstBlocker ? 'Review blocker' : 'Review finding'}
            </Button>
          )}
          {findingUrl && (
            <Button
              variant="outlined"
              component={Link}
              href={findingUrl + '&task=help'}
              startIcon={<IconUsers size={18} />}
            >
              Get expert help
            </Button>
          )}
          {active && (
            <Button
              variant={firstBlocker ? 'text' : 'contained'}
              component={Link}
              href={links.history}
            >
              Follow progress
            </Button>
          )}
          {(unavailable || incomplete) && !active && !firstBlocker && (
            <Button variant="contained" component={Link} href={links.home}>
              Check review status
            </Button>
          )}
          <Button
            variant={findingUrl || active || unavailable || incomplete ? 'text' : 'contained'}
            component={Link}
            href={links.list()}
          >
            {focus ? 'All findings' : 'View findings'}
          </Button>
          {(risks.length > 0 || top) && <Button onClick={plan}>Plan fixes</Button>}
        </Stack>
      )}
      {blocked && launch.improvementCount > 0 && (
        <Typography variant="body2" color="text.secondary">
          {launch.improvementCount} {launch.improvementCount === 1 ? 'improvement' : 'improvements'}{' '}
          can wait until after the {count === 1 ? 'blocker is' : 'blockers are'} fixed.
        </Typography>
      )}
      {review && (
        <Box>
          <Typography variant="body2" fontWeight={600}>
            Latest scan: {review.label}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {review.context}
          </Typography>
        </Box>
      )}
      {proof.totalChecks > 0 &&
        proof.completedChecks === proof.totalChecks &&
        launch.label !== 'Evidence needed' &&
        !unavailable &&
        !active &&
        !incomplete && <Typography>Scan score: {launch.score}/100</Typography>}
    </Stack>
  );
}
