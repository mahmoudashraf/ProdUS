import { Box, Button, Stack, Typography } from '@mui/material';
import { IconArrowRight, IconCode, IconChartBar } from '@tabler/icons-react';
import NextLink from 'next/link';

import { useHomeCapabilities } from './home/useHomeData';
import JourneyEntry from './journey/JourneyEntry';
import useCodeAccess from './technical/useCodeAccess';
import { reviewUrl } from './review/githubAuthorization';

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
  const flags = useHomeCapabilities();
  const { repos, options, first, usable, managed, access, unavailable, reconnect, lostPrivate } =
    useCodeAccess(productId, enabled);
  const recent =
    (enabled && options.data?.recent?.filter(r => r.archived || r.expiresAt > Date.now()).length) ||
    0;
  const business = flags.data?.enabled !== false;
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
  const technical = (
    <Stack spacing={1.25} alignItems="flex-start" sx={{ minWidth: 0 }}>
      <Stack direction="row" alignItems="center" gap={1}>
        <IconCode size={23} stroke={1.75} />
        <Typography component="h2" variant="h4">
          Technical review
        </Typography>
      </Stack>
      <Typography color="text.secondary">{description}</Typography>
      {recent > 0 && (
        <Typography variant="body2">
          {recent} saved {recent === 1 ? 'review' : 'reviews'}
        </Typography>
      )}
      <Box sx={{ flex: 1, '&&': { marginTop: 0 } }} />
      {enabled ? (
        <Button
          variant={secondary ? "outlined" : "contained"}
          component={NextLink}
          href={
            reconnect
              ? reviewUrl(productId) + '&connect=' + (lostPrivate ? 'private' : 'github')
              : '/products/' + productId + '?tab=findings'
          }
          endIcon={<IconArrowRight size={18} />}
          sx={{ minHeight: 44 }}
        >
          {reconnect ? 'Reconnect repository' : 'Open reviews'}
        </Button>
      ) : (
        <Button variant="outlined" onClick={onViewProof} endIcon={<IconArrowRight size={18} />}>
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
  );
  const market = business && (
    <Stack spacing={1.25} sx={{ minWidth: 0 }}>
      <Stack direction="row" alignItems="center" gap={1}>
        <IconChartBar size={23} stroke={1.75} />
        <Typography component="h2" variant="h4">
          Business review
        </Typography>
      </Stack>
      <JourneyEntry product={productId} summary primary={false} />
    </Stack>
  );
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: {
          xs: 'minmax(0,1fr)',
          sm: business ? 'repeat(2,minmax(0,1fr))' : 'minmax(0,1fr)',
        },
        gap: 3,
        pb: 3,
        borderBottom: 1,
        borderColor: 'divider',
      }}
    >
      {technical}
      {market}
    </Box>
  );
}
