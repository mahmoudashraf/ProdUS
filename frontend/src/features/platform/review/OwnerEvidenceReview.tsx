'use client';

import ArrowBack from '@mui/icons-material/ArrowBack';
import ChevronRight from '@mui/icons-material/ChevronRight';
import CodeOutlined from '@mui/icons-material/CodeOutlined';
import FactCheckOutlined from '@mui/icons-material/FactCheckOutlined';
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
  const [mode, setMode] = useState<'source' | 'evidence' | null>(null);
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
  const combined = !!(source && options.data.ownerEvidence);
  const choose = combined && !mode;
  const showCode = !!source && (!combined || mode === 'source');
  const documents = !!codexSnapshot && !source && !options.data.ownerEvidence;
  const ready =
    (showCode ? options.data.sourceAvailable : options.data.evidenceAvailable) ?? available;
  const back = () => {
    start.reset();
    setMode(null);
  };
  if (ref)
    return (
      <ReviewResult
        key={ref}
        productId={productId}
        reviewRef={ref}
        choices={choices}
        onBack={() => {
          back();
          setRef('');
          void options.refetch();
        }}
      />
    );

  return (
    <Surface>
      <Stack spacing={2.5}>
        {mode && (
          <Button
            startIcon={<ArrowBack />}
            onClick={back}
            disabled={start.isPending}
            sx={{ alignSelf: 'flex-start' }}
          >
            All reviews
          </Button>
        )}
        {choose ? (
          <Stack spacing={1}>
            <Typography variant="h3">What would you like to review?</Typography>
            {(
              [
                [
                  'source',
                  CodeOutlined,
                  'Review code',
                  source?.repositoryId
                    ? 'Explore this repository for performance and reliability issues.'
                    : 'Check performance and reliability in selected files.',
                ],
                [
                  'evidence',
                  FactCheckOutlined,
                  'Review saved findings',
                  'Decide what to check first, without sharing code.',
                ],
              ] as const
            ).map(([value, Icon, title, detail]) => (
              <ButtonBase
                key={value}
                onClick={() => setMode(value)}
                sx={{
                  gap: 2,
                  px: 1,
                  py: 2,
                  textAlign: 'left',
                  borderBottom: 1,
                  borderColor: 'divider',
                  '&:hover, &:focus-visible': { bgcolor: 'action.hover' },
                }}
              >
                <Icon color="primary" />
                <Box flex={1}>
                  <Typography fontWeight={600}>{title}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {detail}
                  </Typography>
                </Box>
                <ChevronRight color="primary" />
              </ButtonBase>
            ))}
          </Stack>
        ) : (
          <Box>
            <Typography variant="h3">
              {showCode
                ? 'Code readiness review'
                : documents
                  ? 'Release documentation review'
                  : 'AI evidence review'}
            </Typography>
            <Typography color="text.secondary" mt={0.5}>
              {showCode
                ? 'Check how your code handles real use, from busy periods to unexpected failures.'
                : documents
                  ? 'Review release steps, rollback plans and testing instructions with Codex and LoomAI.'
                  : 'Get a second opinion on saved findings without running a new scan.'}
            </Typography>
          </Box>
        )}
        {!mode && recent.length > 0 && (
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
                      {(item.mode ? item.mode === 'SOURCE' : source)
                        ? source?.repositoryId
                          ? 'repository'
                          : item.selected === 1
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
        {choose ? null : ready && showCode && source && codexSnapshot ? (
          <SourceReviewForm
            key={(sourceScanId ?? 'export') + codexSnapshot}
            source={source}
            scanId={sourceScanId ?? null}
            snapshot={codexSnapshot}
            pending={start.isPending}
            onStart={selection => start.mutate(selection)}
          />
        ) : ready && !showCode && mode !== 'source' ? (
          <ReviewSelectionForm
            key={
              options.data.codexSnapshot ??
              String(options.data.syntheticReview) + String(options.data.ownerEvidence)
            }
            ownerEvidence={!!options.data.ownerEvidence}
            codexSnapshot={documents ? codexSnapshot : null}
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
