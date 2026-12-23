import { Box, Button, Stack, Typography } from '@mui/material';
import { IconArrowRight, IconCode, IconSparkles } from '@tabler/icons-react';
import NextLink from 'next/link';

import JourneyEntry from './journey/JourneyEntry';
import useCodeAccess from './technical/useCodeAccess';
import { reviewUrl } from './review/githubAuthorization';
import { reviewAreaLabels } from './review/reviewModel';
import { reviewsFor } from './technical/reviews';
import { Row } from './technical/ReviewLayout';

export default function ProductReviewPaths({
  productId,
  enabled,
  secondary = false,
  onViewProof,
}: {
  productId: string;
  enabled: boolean;
  secondary?: boolean;
  onViewProof: () => void;
}) {
  const { repos, options, first, usable, managed, access, unavailable, reconnect, lostPrivate } =
    useCodeAccess(productId, enabled, true);
  const links = reviewsFor(productId);
  const reports =
    enabled && !options.isError
      ? options.data?.recent?.filter(r => r.archived || r.expiresAt > Date.now()) || []
      : [];
  const pending = reports.find(r => r.started && !r.outcome && !r.archived);
  const report = pending || reports[0];
  const description =
    managed && access.isLoading
      ? 'Checking GitHub access...'
      : repos.isError || unavailable
        ? 'Repository status unavailable. You can still open saved reviews.'
        : first
          ? first.name +
            ' / ' +
            first.branch +
            (usable.length > 1 ? ' and ' + (usable.length - 1) + ' more' : '')
          : enabled && repos.isLoading
            ? 'Checking connected repositories...'
            : reconnect
              ? 'Connect GitHub again to run new code reviews. Saved work stays here.'
              : enabled
                ? 'Review your code or saved findings.'
                : 'Check your product and review saved findings.';
  return (
    <Stack spacing={1.5} sx={{ minWidth: 0, pb: 2, borderBottom: 1, borderColor: 'divider' }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} gap={1}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" alignItems="center" gap={1}>
            <IconCode size={23} stroke={1.75} />
            <Typography component="h2" variant="h4">
              Technical review
            </Typography>
          </Stack>
          <Typography color="text.secondary" mt={0.5}>
            {description}
          </Typography>
        </Box>
        <Stack direction="row" gap={1} flexWrap="wrap">
          {enabled ? (
            <Button
              variant={secondary || pending ? 'outlined' : 'contained'}
              component={NextLink}
              href={
                reconnect
                  ? reviewUrl(productId) + '&connect=' + (lostPrivate ? 'private' : 'github')
                  : links.home
              }
              endIcon={<IconArrowRight size={18} />}
              sx={{ minHeight: 44 }}
            >
              {reconnect ? 'Reconnect repository' : 'Open reviews'}
            </Button>
          ) : (
            <Button
              variant={secondary ? 'outlined' : 'contained'}
              onClick={onViewProof}
              endIcon={<IconArrowRight size={18} />}
            >
              Open reviews
            </Button>
          )}
          {reconnect && (
            <Button component={NextLink} href={reviewUrl(productId)}>
              Open saved reviews
            </Button>
          )}
          {lostPrivate && !reconnect && (
            <Button component={NextLink} href={reviewUrl(productId) + '&connect=private'}>
              Reconnect private repository
            </Button>
          )}
        </Stack>
      </Stack>
      {report && (
        <Row
          icon={<IconSparkles size={20} />}
          href={links.aiReport(report.ref) + '&origin=product'}
          title={
            pending
              ? 'Follow AI review'
              : report.archived
                ? 'Archived AI review'
                : 'Latest AI review'
          }
          hint={[
            report.reviewAreas?.map(area => reviewAreaLabels[area]).join(', '),
            report.outcome || (report.started ? 'In progress' : 'Start not confirmed'),
            reports.length > 1 ? reports.length + ' saved reviews' : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        />
      )}
      {enabled && options.isError && (
        <Stack direction="row" alignItems="center" gap={1} role="status">
          <Typography>Saved AI reviews unavailable.</Typography>
          <Button onClick={() => void options.refetch()}>Retry</Button>
        </Stack>
      )}
      <JourneyEntry product={productId} summary />
    </Stack>
  );
}
