'use client';

import { GitHub, ArrowForward, LockOutlined, Public } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { postJson } from '../api';
import GitHubAccess, { useGitHubAccess } from '../review/GitHubAccess';
import { setupPath } from '../review/githubAuthorization';
import { isGitHubRepositoryUrl, type RepositoryConnection } from '../review/reviewModel';

export type VerifiedRepository = {
  verification: string;
  name: string;
  branch: string;
  revision: string;
  description: string;
  language: string;
  homepage: string;
  expiresAt: number;
};
type Setup = { id: string; privateEnabled: boolean };

export default function ConnectRepository({
  returned,
  from,
  onVerified,
}: {
  returned: string;
  from: string;
  onVerified: (repo: VerifiedRepository) => void;
}) {
  const [setup, setSetup] = useState<Setup | null>(
    returned ? { id: returned, privateEnabled: true } : null
  );
  const [privateMode, setPrivateMode] = useState(!!returned);
  const [name, setName] = useState('');
  const [branch, setBranch] = useState('');
  const [authorized, setAuthorized] = useState(false);
  const [url, setUrl] = useState('');
  const [privateUnavailable, setUnavailable] = useState(false);
  const scope = 'setup:' + (setup?.id || '') + ':' + from;
  const github = useGitHubAccess(scope, !!setup && privateMode);
  const start = async () => {
    const session = await postJson<Setup, object>(setupPath, {});
    setSetup(session);
    return session;
  };
  const begin = useMutation({
    mutationFn: start,
    retry: false,
    onSuccess: session => setUnavailable(!session.privateEnabled),
  });
  const verify = useMutation({
    mutationFn: async () => {
      const session = setup || (await start());
      const body: RepositoryConnection = {
        productId: session.id,
        authorized: true,
        url: privateMode ? 'https://github.com/' + name : url.trim(),
        ...(branch.trim() ? { branch: branch.trim() } : {}),
        ...(privateMode ? { privateAccess: true } : {}),
      };
      return postJson<VerifiedRepository, RepositoryConnection>(setupPath + '/verify', body);
    },
    retry: false,
    onSuccess: onVerified,
  });
  const ready = privateMode
    ? !!name &&
      !github.isError &&
      !!github.data?.login &&
      !github.data.reconnect &&
      github.data.repositories.includes(name)
    : isGitHubRepositoryUrl(url);
  const busy = verify.isPending || begin.isPending;
  const reset = () => {
    setAuthorized(false);
    verify.reset();
  };
  const restart = () => {
    setSetup(null);
    setName('');
    reset();
    begin.reset();
    if (privateMode) begin.mutate();
  };
  return (
    <Stack
      component="form"
      spacing={2.5}
      onSubmit={e => {
        e.preventDefault();
        if (ready && authorized && !busy) verify.mutate();
      }}
    >
      <Stack direction="row" alignItems="center" spacing={1.2}>
        <GitHub />
        <Typography component="h2" variant="h4">
          GitHub repository
        </Typography>
      </Stack>
      <ToggleButtonGroup
        aria-label="Repository visibility"
        exclusive
        fullWidth
        disabled={busy}
        value={privateMode ? 'private' : 'public'}
        onChange={(_, v) => {
          if (!v) return;
          setPrivateMode(v === 'private');
          setBranch('');
          setName('');
          reset();
          if (v === 'private' && !setup) begin.mutate();
        }}
      >
        <ToggleButton sx={{ minHeight: 44, gap: 1 }} value="public">
          <Public fontSize="small" />
          Public
        </ToggleButton>
        <ToggleButton sx={{ minHeight: 44, gap: 1 }} value="private">
          <LockOutlined fontSize="small" />
          Private
        </ToggleButton>
      </ToggleButtonGroup>
      {privateMode ? (
        begin.isPending ? (
          <Typography role="status">Checking GitHub access...</Typography>
        ) : privateUnavailable ? (
          <Alert severity="info">
            Private repositories are not available on this installation.
          </Alert>
        ) : (
          setup &&
          !github.isError && (
            <GitHubAccess
              productId={scope}
              name={name}
              query={github}
              onChoose={n => {
                setName(n);
                reset();
              }}
              refresh={false}
              disabled={busy}
            />
          )
        )
      ) : (
        <TextField
          label="Repository URL"
          placeholder="https://github.com/your-team/your-app"
          type="url"
          autoComplete="off"
          fullWidth
          disabled={busy}
          value={url}
          onChange={e => {
            setUrl(e.target.value);
            reset();
          }}
          error={!!url && !ready}
          helperText={
            url && !ready
              ? 'Enter a GitHub repository link, without a file or branch.'
              : 'Example: https://github.com/studio/bookings'
          }
        />
      )}
      {(!privateMode || ready) && (
        <>
          <details>
            <summary style={{ cursor: 'pointer' }}>
              Branch: {branch.trim() || 'GitHub default'}
            </summary>
            <Box mt={1.75}>
              <TextField
                disabled={busy}
                size="small"
                fullWidth
                label="Branch (optional)"
                value={branch}
                onChange={e => {
                  setBranch(e.target.value);
                  reset();
                }}
              />
            </Box>
          </details>
          <Typography variant="body2" color="text.secondary">
            Connecting includes read-only AI access. OpenAI and LoomAI may process code
            when you ask about this product. ProdUS saves findings and citations.
          </Typography>
          <FormControlLabel
            control={
              <Checkbox
                checked={authorized}
                disabled={busy}
                onChange={(_, on) => setAuthorized(on)}
              />
            }
            label="I have permission to connect this repository."
          />
        </>
      )}
      {(verify.isError || (privateMode && (begin.isError || github.isError))) && (
        <Alert severity="warning" action={<Button onClick={restart}>Start over</Button>}>
          {verify.isError
            ? 'GitHub could not confirm this repository. Check the link, branch and permissions.'
            : 'GitHub setup is unavailable or expired.'}{' '}
          No product was created.
        </Alert>
      )}
      {(!privateMode || ready) && (
        <Box>
          <Button
            type="submit"
            size="large"
            variant="contained"
            disabled={!ready || !authorized || busy}
            endIcon={<ArrowForward />}
            sx={{ minHeight: 46, width: { xs: '100%', sm: 'auto' } }}
          >
            {verify.isPending ? 'Checking GitHub...' : 'Check repository'}
          </Button>
        </Box>
      )}
    </Stack>
  );
}
