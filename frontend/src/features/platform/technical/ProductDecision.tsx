import { Box, Button, Stack, Typography } from '@mui/material';
import {
  IconAlertTriangle,
  IconArrowRight,
  IconClock,
  IconClipboardCheck,
} from '@tabler/icons-react';
import Link from 'next/link';
import type { OwnerScannerProofSummary } from '../OwnerWorkspaceScannerProofAction';
import type { OwnerLaunchStatus } from '../ownerWorkspaceModel';
import { reviewsFor, open } from './reviews';

export default function ProductDecision({
  productId,
  proof,
  launch,
  plan,
  risks,
}: {
  productId: string;
  proof: OwnerScannerProofSummary;
  launch: OwnerLaunchStatus;
  plan: () => void;
  risks: { id: string }[];
}) {
  const links = reviewsFor(productId);
  const { review, currentRisks, firstBlocker, unavailable, loading, active } = proof;
  const blocked = !!firstBlocker || launch.blockerCount > 0;
  const recorded =
    !!review || !!proof.completedChecks || !!currentRisks?.length || !!risks.length || blocked;
  const top = firstBlocker || currentRisks?.find(open);
  const incomplete = review?.incomplete;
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
              ? 'Ready for your first review?'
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
                ? 'Choose a technical review or start with a business question.'
                : top?.title ||
                  (launch.label === 'Evidence needed'
                    ? 'Check overall coverage before deciding to launch.'
                    : launch.reason);
  const count = launch.blockerCount;
  return (
    <Stack
      gap={1.25}
      alignItems="flex-start"
      sx={{ borderBlock: 1, borderColor: 'divider', py: 2.5, minWidth: 0 }}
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
      {firstBlocker?.businessRisk && (
        <Typography color="text.secondary">{firstBlocker.businessRisk}</Typography>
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
          {firstBlocker && (
            <Button
              variant="contained"
              component={Link}
              href={links.finding(firstBlocker.id) + '&origin=product'}
              endIcon={<IconArrowRight size={18} />}
            >
              Review blocker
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
            variant={firstBlocker || active || unavailable || incomplete ? 'text' : 'contained'}
            component={Link}
            href={links.list()}
          >
            View findings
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
            Latest review: {review.label}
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
