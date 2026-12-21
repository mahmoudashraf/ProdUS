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

import RepositoryReview from './RepositoryReview';
import {
  checkLabels,
  dateLabel,
  hasPlanningWindow,
  planningDeadline,
  repositoriesPath,
  reviewPath,
  reviewPlan,
  type ReviewReport,
  type ReviewRepositories,
  type ReviewSelection,
} from './reviewModel';
import ReviewResult from './ReviewResult';
import ReviewSelectionForm from './ReviewSelectionForm';
import SourceReviewForm from './SourceReviewForm';
import useReviewOptions from './useReviewOptions';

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
  const [repositoryId, setRepositoryId] = useState('');
  const [scanId, setScanId] = useState('');
  const options = useReviewOptions(productId, enabled);
  const repositories = useQuery({
    queryKey: ['review-repositories', productId],
    queryFn: () =>
      getJson<ReviewRepositories>(repositoriesPath + '?' + new URLSearchParams({ productId })),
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
      void client.invalidateQueries({ queryKey: ['review-options', productId] });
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
  const { choices, available, source, codexSnapshot, admissionNote } = options.data;
  const recent = options.data.recent.filter(item => item.archived || item.expiresAt > Date.now());
  const reservationChanged = (start.error as { response?: { status?: number } } | null)?.response?.status === 412;
  const connections = repositories.data?.enabled
    ? repositories.data.repositories.filter(item => item.provider === 'GITHUB')
    : [];
  const repository = connections.find(item => item.id === repositoryId);
  const combined = !!(source && options.data.ownerEvidence);
  const choose = combined && !mode;
  const showCode = !!source && (!combined || mode === 'source');
  const documents = !!codexSnapshot && !source && !options.data.ownerEvidence;
  const ready = showCode
    ? !options.isError && (options.data.sourceAvailable ?? available) && !!codexSnapshot
    : (options.data.evidenceAvailable ?? available) && mode !== 'source';
  const back = () => {
    start.reset();
    setMode(null);
    setRepositoryId('');
    setScanId('');
  };
  if (ref)
    return (
      <ReviewResult
        key={ref}
        productId={productId}
        reviewRef={ref}
        archived={!!options.data.recent.find(item => item.ref === ref)?.archived}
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
      <Stack spacing={2} sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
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
        {!mode && repositories.isError && (
          <Alert
            severity="warning"
            action={<Button onClick={() => repositories.refetch()}>Retry</Button>}
          >
            Couldn&apos;t load GitHub repositories.
          </Alert>
        )}
        {!mode && repositories.data?.enabled && (
          <RepositoryReview
            productId={productId}
            repositories={connections}
            privateRepositories={repositories.data.privateRepositories ?? []}
            githubSelfService={!!repositories.data.githubSelfService}
            repository={repository}
            pending={start.isPending}
            onSelect={id => {
              start.reset();
              setRepositoryId(id);
            }}
            onFindings={id => {
              back();
              setScanId(id);
              setMode('evidence');
            }}
            allowFindings={!!options.data.ownerEvidence || (!source && !codexSnapshot)}
            onStart={selection => start.mutate(selection)}
          />
        )}
        {!repository && (choose || ready) && admissionNote && (
          <Alert severity="info">{admissionNote}</Alert>
        )}
        {repository ? null : choose ? (
          <Stack spacing={1}>
            <Typography variant="h3">What would you like to review?</Typography>
            {(
              [
                [
                  'source',
                  CodeOutlined,
                  'Review code',
                  source?.repositoryId
                    ? 'Choose engineering skills for a read-only review of this commit.'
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
                ? source?.repositoryId
                  ? 'Choose the scope and order of this read-only repository review.'
                  : 'Check how your code handles real use, from busy periods to unexpected failures.'
                : documents
                  ? 'Review release steps, rollback plans and testing instructions with Codex and LoomAI.'
                  : 'Get a second opinion on saved findings without running a new scan.'}
            </Typography>
          </Box>
        )}
        {!mode && !repository && recent.length > 0 && (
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
                  <Box minWidth={0}>
                    <Typography fontWeight={600}>
                      {item.selected}{' '}
                      {(item.mode ? item.mode === 'SOURCE' : source)
                        ? source?.repositoryId || repositories.data?.enabled
                          ? 'repository'
                          : item.selected === 1
                            ? 'file'
                            : 'files'
                        : item.selected === 1
                          ? 'finding'
                          : 'findings'}{' '}
                      · {item.outcome ?? (item.started ? 'In progress' : 'Start not confirmed')}
                    </Typography>
                    {(item.mode === 'SOURCE' || !!item.reviewAreas?.length) && (
                      <Typography variant="body2">
                        {reviewPlan(item.reviewAreas)
                          .map(topic => checkLabels[topic])
                          .join(' / ')}
                      </Typography>
                    )}
                    <Typography variant="body2" color="text.secondary">
                      {item.archived
                        ? 'Archived report (read-only)'
                        : hasPlanningWindow(item)
                          ? 'Plan by ' + planningDeadline(item.expiresAt)
                          : 'Available until ' + dateLabel(item.expiresAt)}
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
            {reservationChanged
              ? 'No review started. Check the updated reservation and approve it again.'
              : 'Start not confirmed. Check recent reviews or retry the same selection.'}
          </Alert>
        )}
        {repository || choose ? null : ready && showCode && source && codexSnapshot ? (
          <SourceReviewForm
            key={productId}
            options={options.data}
            starting={start.isPending}
            refreshing={options.isFetching}
            onStart={selection => start.mutate(selection)}
          />
        ) : ready && !showCode ? (
          <ReviewSelectionForm
            key={
              options.data.codexSnapshot ??
              String(options.data.syntheticReview) + String(options.data.ownerEvidence)
            }
            ownerEvidence={!!options.data.ownerEvidence}
            codexSnapshot={documents ? codexSnapshot : null}
            syntheticReview={!!options.data.syntheticReview}
            choices={choices}
            initialScanId={scanId}
            pending={start.isPending}
            onStart={selection => start.mutate(selection)}
          />
        ) : (
          <Alert
            severity="info"
            action={<Button onClick={() => options.refetch()}>Refresh</Button>}
          >
            {admissionNote || 'New reviews are temporarily unavailable.'}
          </Alert>
        )}
      </Stack>
    </Surface>
  );
}
