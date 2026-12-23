'use client';

import GitHub from '@mui/icons-material/GitHub';
import OpenInNew from '@mui/icons-material/OpenInNew';
import Refresh from '@mui/icons-material/Refresh';
import {
  Alert,
  Autocomplete,
  Button,
  Stack,
  TextField,
  type TextFieldProps,
  Typography,
} from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { getJson, postJson } from '../api';

import { authorize, githubTarget } from './githubAuthorization';

type Status = {
  enabled: boolean;
  login: string | null;
  reconnect: boolean;
  installUrl: string;
  repositories: string[];
};

export function useGitHubAccess(productId: string, enabled: boolean) {
  const github = githubTarget(productId);
  return useQuery({
    queryKey: ['review-github', productId],
    queryFn: () =>
      getJson<Status>(github.path + '/status?' + new URLSearchParams({ productId: github.id })),
    enabled,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: true,
  });
}

export default function GitHubAccess({
  productId,
  query,
  name,
  onChoose,
  refresh,
  disabled,
}: {
  productId: string;
  query: ReturnType<typeof useGitHubAccess>;
  name: string;
  onChoose: (name: string) => void;
  refresh: boolean;
  disabled: boolean;
}) {
  const client = useQueryClient();
  const github = githubTarget(productId);
  const [confirm, setConfirm] = useState(false);
  const connect = useMutation({ mutationFn: () => authorize(productId), retry: false });
  const disconnect = useMutation({
    mutationFn: () =>
      postJson<{ revoked: boolean }, { productId: string }>(github.path + '/disconnect', {
        productId: github.id,
      }),
    retry: false,
    onSuccess: async () => {
      setConfirm(false);
      onChoose('');
      await Promise.all(
        ['review-github', 'review-repositories', 'review-options'].map(key =>
          client.invalidateQueries({ queryKey: [key, productId] })
        )
      );
    },
  });
  const busy = disabled || connect.isPending || disconnect.isPending;
  const { data } = query;
  if (query.isLoading) return <Typography role="status">Checking GitHub access…</Typography>;
  if (query.isError || !data?.enabled)
    return (
      <Alert severity="warning" action={<Button onClick={() => query.refetch()}>Retry</Button>}>
        Couldn&apos;t load GitHub access.
      </Alert>
    );
  if (confirm)
    return (
      <Stack spacing={1}>
        <Typography fontWeight={600}>
          Disconnect @{data.login} from {github.id === productId ? 'this product' : 'setup'}?
        </Typography>
        <Typography variant="body2">
          {github.id === productId
            ? 'New private checks will stop. Saved reports stay available.'
            : 'The selected repository will be cleared.'}{' '}
          Other products keep their connections.
        </Typography>
        <Stack direction="row" spacing={1}>
          <Button
            disabled={busy}
            color="error"
            variant="contained"
            onClick={() => disconnect.mutate()}
          >
            Confirm disconnect
          </Button>
          <Button disabled={busy} onClick={() => setConfirm(false)}>
            Keep access
          </Button>
        </Stack>
        {disconnect.isError && (
          <Alert severity="warning">Disconnect was not confirmed. Try again.</Alert>
        )}
      </Stack>
    );
  if (!data.login || data.reconnect)
    return (
      <Stack spacing={1.5} alignItems="flex-start">
        {disconnect.isSuccess && (
          <Alert severity={disconnect.data.revoked ? 'success' : 'warning'}>
            {disconnect.data.revoked
              ? 'GitHub disconnected.'
              : 'Disconnected here. Check authorized apps on GitHub to finish revoking access.'}
          </Alert>
        )}
        <Typography variant="body2">
          {data.reconnect
            ? 'GitHub needs your approval again.'
            : 'ProdUS requests read-only access. You choose which repositories to share on GitHub.'}
        </Typography>
        <Button
          disabled={busy}
          variant="contained"
          startIcon={<GitHub />}
          onClick={() => connect.mutate()}
        >
          {data.reconnect ? 'Reconnect GitHub' : 'Authorize GitHub'}
        </Button>
        {data.login && (
          <Button disabled={busy} onClick={() => setConfirm(true)}>
            Disconnect GitHub
          </Button>
        )}
        {connect.isError && (
          <Alert severity="warning">Couldn&apos;t open GitHub. Please try again.</Alert>
        )}
      </Stack>
    );
  const canChoose = data.repositories.length > 0 && !refresh;
  return (
    <Stack spacing={1.5}>
      <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
        <GitHub fontSize="small" />
        <Typography fontWeight={600}>@{data.login}</Typography>
        <Typography color="text.secondary" variant="body2">
          Read only · Renews automatically
        </Typography>
      </Stack>
      {canChoose ? (
        <Autocomplete
          size="small"
          disabled={busy}
          options={data.repositories}
          value={data.repositories.includes(name) ? name : null}
          onChange={(_, value) => onChoose(value || '')}
          renderInput={params => (
            <TextField {...(params as TextFieldProps)} size="small" label="Private repository" />
          )}
        />
      ) : !data.repositories.length || !data.repositories.includes(name) ? (
        <Typography variant="body2">
          Allow the ProdUS app to read your repository on GitHub. Then return here and refresh the
          list.
        </Typography>
      ) : null}
      <Stack direction="row" flexWrap="wrap" gap={0.5}>
        <Button
          component="a"
          href={data.installUrl}
          target="_blank"
          rel="noopener noreferrer"
          disabled={busy}
          variant={data.repositories.length ? 'text' : 'contained'}
          endIcon={<OpenInNew />}
        >
          {data.repositories.length ? 'Manage repositories' : 'Choose repositories on GitHub'}
        </Button>
        <Button
          disabled={busy || query.isFetching}
          startIcon={<Refresh />}
          onClick={() => query.refetch()}
        >
          Refresh list
        </Button>
        <Button
          color="inherit"
          disabled={busy}
          onClick={() => {
            onChoose('');
            setConfirm(true);
          }}
        >
          Disconnect GitHub
        </Button>
      </Stack>
    </Stack>
  );
}
