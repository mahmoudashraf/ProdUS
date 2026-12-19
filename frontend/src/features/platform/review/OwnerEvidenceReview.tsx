'use client';

import ChevronRight from '@mui/icons-material/ChevronRight';
import { Alert, Box, Button, ButtonBase, LinearProgress, Stack, Typography } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { getJson, postJson } from '../api';
import { Surface } from '../PlatformComponents';

import {
  dateLabel,
  reviewPath,
  type ReviewOptions,
  type ReviewReport,
  type ReviewSelection,
} from './reviewModel';
import ReviewResult from './ReviewResult';
import ReviewSelectionForm from './ReviewSelectionForm';
import SourceReviewForm from './SourceReviewForm';

export default function OwnerEvidenceReview({
  productId,
  enabled,
  loading,
}: {
  productId: string;
  enabled: boolean;
  loading: boolean;
}) {
  const client = useQueryClient();
  const [ref, setRef] = useState('');
  const options = useQuery({
    queryKey: ['review-options', productId],
    queryFn: () => getJson<ReviewOptions>(reviewPath + '?productId=' + productId),
    enabled,
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
  const start = useMutation({
    mutationFn: (selection: ReviewSelection) =>
      postJson<ReviewReport, ReviewSelection & { productId: string }>(reviewPath, {
        ...selection,
        productId,
      }),
    retry: false,
    onSuccess(report) {
      client.setQueryData(['owner-review', productId, report.ref], report);
      setRef(report.ref);
    },
    onSettled: () => {
      void options.refetch();
    },
  });

  if (loading || options.isLoading) return <LinearProgress aria-label="Loading review options" />;
  if (!enabled) return <Alert severity="info">AI reviews are not enabled for this product.</Alert>;
  if (!options.data)
    return (
      <Alert severity="warning" action={<Button onClick={() => options.refetch()}>Retry</Button>}>
        We couldn&apos;t load your reviews.
      </Alert>
    );
  const { recent, choices, available, source, codexSnapshot, sourceScanId } = options.data;
  if (ref)
    return (
      <ReviewResult
        key={ref}
        productId={productId}
        reviewRef={ref}
        choices={choices}
        onBack={() => {
          start.reset();
          setRef('');
          void options.refetch();
        }}
      />
    );

  return (
    <Surface>
      <Stack spacing={2.5}>
        <Box>
          <Typography variant="h3">
            {source
              ? 'Code readiness review'
              : codexSnapshot
                ? 'Release documentation review'
                : 'AI evidence review'}
          </Typography>
          <Typography color="text.secondary" mt={0.5}>
            {source
              ? 'Check how your code handles real use, from busy periods to unexpected failures.'
              : codexSnapshot
                ? 'Review release steps, rollback plans and testing instructions with Codex and LoomAI.'
                : 'Get a second opinion on saved findings without running a new scan.'}
          </Typography>
        </Box>
        {recent.length > 0 && (
          <Box>
            <Typography variant="h5" mb={0.5}>
              Recent reviews
            </Typography>
            <Box sx={{ maxHeight: 168, overflowY: 'auto' }}>
              {recent.map(item => (
                <ButtonBase
                  key={item.ref}
                  disabled={start.isPending}
                  onClick={() => setRef(item.ref)}
                  sx={{
                    width: '100%',
                    py: 1,
                    gap: 1,
                    textAlign: 'left',
                    justifyContent: 'space-between',
                    borderBottom: 1,
                    borderColor: 'divider',
                    '&:hover, &:focus-visible': { bgcolor: 'action.hover' },
                  }}
                >
                  <Box>
                    <Typography fontWeight={600}>
                      {item.selected}{' '}
                      {source
                        ? item.selected === 1
                          ? 'file'
                          : 'files'
                        : item.selected === 1
                          ? 'finding'
                          : 'findings'}{' '}
                      · {item.outcome ?? (item.started ? 'In progress' : 'Start not confirmed')}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Available until {dateLabel(item.expiresAt)}
                    </Typography>
                  </Box>
                  <ChevronRight color="primary" />
                </ButtonBase>
              ))}
            </Box>
          </Box>
        )}
        {start.isError && (
          <Alert severity="warning">
            Start not confirmed. Check recent reviews or retry the same selection.
          </Alert>
        )}
        {available && source && codexSnapshot && sourceScanId ? (
          <SourceReviewForm
            key={sourceScanId + codexSnapshot}
            source={source}
            scanId={sourceScanId}
            snapshot={codexSnapshot}
            pending={start.isPending}
            onStart={selection => start.mutate(selection)}
          />
        ) : available && !source ? (
          <ReviewSelectionForm
            key={
              options.data.codexSnapshot ??
              String(options.data.syntheticReview) + String(options.data.ownerEvidence)
            }
            ownerEvidence={!!options.data.ownerEvidence}
            codexSnapshot={options.data.codexSnapshot ?? null}
            syntheticReview={!!options.data.syntheticReview}
            choices={choices}
            pending={start.isPending}
            onStart={selection => start.mutate(selection)}
          />
        ) : (
          <Alert
            severity="info"
            action={<Button onClick={() => options.refetch()}>Refresh</Button>}
          >
            New reviews are temporarily unavailable.
          </Alert>
        )}
      </Stack>
    </Surface>
  );
}
