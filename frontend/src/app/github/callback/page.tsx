'use client';

import { Alert, Button, Container, LinearProgress, Stack, Typography } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { finishGitHub, reviewUrl } from '@/features/platform/review/githubAuthorization';

export default function GitHubCallback() {
  const started = useRef(false);
  const [failed, setFailed] = useState(false);
  const [product, setProduct] = useState('');
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.search);
    window.history.replaceState(window.history.state, '', '/github/callback');
    void finishGitHub(params, setProduct).catch(() => setFailed(true));
  }, []);
  return (
    <Container maxWidth="sm">
      <Stack spacing={2} sx={{ py: 8, alignItems: 'flex-start' }}>
        <Typography component="h1" variant="h3">
          Connect GitHub
        </Typography>
        {failed ? (
          <>
            <Alert severity="warning">
              GitHub access wasn&apos;t confirmed. Return to ProdUS and try again.
            </Alert>
            <Button href={product ? reviewUrl(product) : '/dashboard'}>Back to ProdUS</Button>
          </>
        ) : (
          <>
            <Typography role="status">Confirming your GitHub account…</Typography>
            <LinearProgress sx={{ width: '100%' }} />
          </>
        )}
      </Stack>
    </Container>
  );
}
