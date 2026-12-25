'use client';

import Link from 'next/link';
import { reviewsFor } from '../technical/reviews';
import AddOutlined from '@mui/icons-material/AddOutlined';
import ArrowBack from '@mui/icons-material/ArrowBack';
import FactCheckOutlined from '@mui/icons-material/FactCheckOutlined';
import ManageSearchOutlined from '@mui/icons-material/ManageSearchOutlined';
import RefreshOutlined from '@mui/icons-material/RefreshOutlined';
import {
  Alert,
  Button,
  ButtonBase,
  Divider,
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { postJson } from '../api';

import { consumeReturn } from './githubAuthorization';
import RepositoryDialog from './RepositoryDialog';
import {
  dateLabel,
  repositoriesPath,
  type RepositoryScan,
  type ReviewRepositories,
  type ReviewRepository,
  type ReviewSelection,
} from './reviewModel';
import SourceReviewForm from './SourceReviewForm';
import useReviewOptions from './useReviewOptions';

export default function RepositoryReview({
  productId,
  repositories,
  privateRepositories,
  githubSelfService = false,
  repository,
  pending,
  onSelect,
  onFindings,
  allowFindings,
  onStart,
}: {
  productId: string;
  repositories: ReviewRepository[];
  privateRepositories: string[];
  githubSelfService?: boolean;
  repository: ReviewRepository | undefined;
  pending: boolean;
  onSelect: (id: string) => void;
  onFindings: (scanId: string) => void;
  allowFindings: boolean;
  onStart: (selection: ReviewSelection) => void;
}) {
  const client = useQueryClient();
  const [dialog, setDialog] = useState<'connect' | 'refresh' | null>(null);
  const [returned, setReturned] = useState(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    const requested = url.searchParams.get('connect');
    if (requested === 'github' || requested === 'private') {
      url.searchParams.delete('connect');
      window.history.replaceState(window.history.state, '', url);
      setReturned(githubSelfService && requested === 'private');
      setDialog('connect');
    } else if (githubSelfService && consumeReturn(productId)) {
      setReturned(true);
      setDialog('connect');
    }
  }, [githubSelfService, productId]);
  const options = useReviewOptions(productId, !!repository, repository);
  const scan = useMutation({
    mutationFn: (id: string) =>
      postJson<RepositoryScan, { productId: string }>(
        repositoriesPath + '/' + encodeURIComponent(id) + '/scan',
        { productId }
      ),
    retry: false,
    onSuccess: async () => {
      void client.invalidateQueries({ queryKey: ['scanner-summary', productId] });
      void client.invalidateQueries({ queryKey: ['scanner-current-risks', productId] });
      await client.invalidateQueries({ queryKey: ['review-options', productId] });
    },
  });
  const select = (id: string) => {
    scan.reset();
    onSelect(id);
  };
  const connected = (item: ReviewRepository) => {
    client.setQueryData<ReviewRepositories>(['review-repositories', productId], current => ({
      enabled: true,
      githubSelfService,
      privateRepositories: current?.privateRepositories ?? [],
      repositories: [
        item,
        ...(current?.repositories ?? []).filter(
          repo => repo.id !== item.id && repo.name.toLowerCase() !== item.name.toLowerCase()
        ),
      ],
    }));
    select(item.id);
    setDialog(null);
    setReturned(false);
    void client.invalidateQueries({ queryKey: ['review-options', productId], exact: true });
    if (item.id === repository?.id && item.revision === repository.revision) {
      void options.refetch();
    }
  };
  const busy = pending || scan.isPending;
  const { source, codexSnapshot, admissionNote, sourceAvailable, available } = options.data ?? {};
  const ready =
    !options.isError &&
    (sourceAvailable ?? available) &&
    !!source?.repositoryId &&
    source.revision === repository?.revision &&
    !!codexSnapshot;
  const result = scan.data;

  return (
    <Stack spacing={1.5}>
      {repository && (
        <Stack direction="row" flexWrap="wrap" justifyContent="space-between" gap={1}>
          <Button disabled={busy} startIcon={<ArrowBack />} onClick={() => select('')}>
            All reviews
          </Button>
          {allowFindings && (
            <Button
              disabled={busy}
              startIcon={<FactCheckOutlined />}
              onClick={() => onFindings(result?.scanId ?? '')}
            >
              Review saved findings
            </Button>
          )}
        </Stack>
      )}
      {!repository && repositories.length > 0 && (
        <Stack spacing={1}>
          <Typography variant="h4" component="h2">
            Connected code
          </Typography>
          <Stack sx={{ maxHeight: 260, overflowY: 'auto' }}>
            {repositories.map(repo => (
              <ButtonBase
                key={repo.id}
                disabled={busy}
                onClick={() => select(repo.id)}
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 1,
                  textAlign: 'left',
                  py: 1.5,
                  px: 1,
                  minHeight: 56,
                  flexShrink: 0,
                  borderBottom: 1,
                  borderColor: 'divider',
                  '&:hover,&:focus-visible': { bgcolor: 'action.hover' },
                }}
              >
                <Stack component="span" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                  <Typography component="span" variant="h5">
                    {repo.name}
                  </Typography>
                  <Typography component="span" color="text.secondary" variant="body2">
                    {repo.branch} · {repo.revision.slice(0, 7)}
                    {repo.privateRepositoryId ? ' · Private' : ''}
                  </Typography>
                </Stack>
                <Stack
                  component="span"
                  direction="row"
                  alignItems="center"
                  gap={0.75}
                  sx={{ fontWeight: 600, flexShrink: 0 }}
                >
                  Open <ManageSearchOutlined fontSize="small" />
                </Stack>
              </ButtonBase>
            ))}
          </Stack>
        </Stack>
      )}
      <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
        {repository ? (
          <TextField
            id="review-repository"
            select
            size="small"
            label="GitHub repository"
            sx={{ flex: '1 1 240px', minWidth: 0 }}
            disabled={busy}
            value={repository?.id ?? ''}
            onChange={event => select(event.target.value)}
          >
            {repositories.map(repo => (
              <MenuItem
                key={repo.id}
                value={repo.id}
                sx={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}
              >
                {repo.name} · {repo.branch}
                {repo.privateRepositoryId ? ' · Private' : ''}
              </MenuItem>
            ))}
          </TextField>
        ) : !repositories.length ? (
          <Typography variant="h4" component="h2" sx={{ flex: '1 1 200px' }}>
            Review code from GitHub
          </Typography>
        ) : null}
        {repository && (
          <Button
            startIcon={<RefreshOutlined />}
            disabled={busy}
            onClick={() => setDialog('refresh')}
          >
            Refresh GitHub commit
          </Button>
        )}
        <Button
          startIcon={<AddOutlined />}
          variant="outlined"
          disabled={busy}
          onClick={() => setDialog('connect')}
        >
          Connect GitHub repository
        </Button>
      </Stack>
      {!repository && (
        <Typography variant="body2" color="text.secondary">
          Check maintainability or choose a read-only AI review. Nothing runs until you start it.
        </Typography>
      )}
      {dialog && (
        <RepositoryDialog
          privateRepositories={privateRepositories}
          selfService={githubSelfService}
          returned={returned}
          productId={productId}
          refresh={dialog === 'refresh' && repository ? repository : null}
          onClose={() => {
            setDialog(null);
            setReturned(false);
          }}
          onConnected={connected}
        />
      )}
      {repository && (
        <>
          <Typography variant="body2" color="text.secondary" role="status" sx={{ overflowWrap: 'anywhere' }}>
            {repository.privateRepositoryId ? 'Private · ' : ''}Pinned commit {repository.revision}{' '}
            · Updated {dateLabel(repository.updatedAt)}
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} gap={1.5}>
            <Button
              variant="outlined"
              disabled={busy || options.isFetching}
              startIcon={<ManageSearchOutlined />}
              onClick={() => scan.mutate(repository.id)}
            >
              {scan.isPending ? 'Scanning…' : 'Run maintainability scan'}
            </Button>
            <Typography variant="body2" color="text.secondary">
              Lightweight check of this GitHub commit. No code is run or changed.
            </Typography>
          </Stack>
          {scan.isError && (
            <Alert severity="warning">
              Scan not confirmed. Check saved findings before trying again.
            </Alert>
          )}
          {result && (
            <Alert
              role="status"
              severity="success"
              action={
                result.findings > 0 ? (
                  <Button component={Link} href={reviewsFor(productId).list()}>
                    View findings
                  </Button>
                ) : null
              }
            >
              Scan complete: {result.files} {result.files === 1 ? 'file' : 'files'} checked,{' '}
              {result.findings} {result.findings === 1 ? 'finding' : 'findings'}.
            </Alert>
          )}
        </>
      )}
      <Divider />
      {repository && (
        <>
          <Stack direction="row" alignItems="center" flexWrap="wrap" justifyContent="space-between">
            <Typography variant="h3">Read-only AI review</Typography>
            {ready && (
              <Button
                size="small"
                disabled={pending || options.isFetching || scan.isPending}
                startIcon={<RefreshOutlined />}
                onClick={() => options.refetch()}
              >
                Refresh skills
              </Button>
            )}
          </Stack>
          {ready && admissionNote && <Alert severity="info">{admissionNote}</Alert>}
          {options.isLoading ? (
            <LinearProgress aria-label="Loading repository review" />
          ) : ready && source && options.data ? (
            <SourceReviewForm
              key={[productId, repository.id].join(':')}
              options={options.data}
              starting={pending}
              refreshing={scan.isPending || options.isFetching}
              onStart={onStart}
              showSource={source.repository !== repository.name}
            />
          ) : (
            <Alert
              severity={options.isError ? 'warning' : 'info'}
              action={
                <Button disabled={options.isFetching} onClick={() => options.refetch()}>
                  Retry
                </Button>
              }
            >
              {options.isError
                ? 'Could not load the review for this GitHub commit.'
                : admissionNote || 'AI review is unavailable for this GitHub commit.'}
            </Alert>
          )}
        </>
      )}
    </Stack>
  );
}
