'use client';
import { Alert, Button, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { IconBrandLinkedin } from '@tabler/icons-react';
import useAuth from '@/hooks/useAuth';

export default function JoinExperts() {
  const { signInWithOAuth } = useAuth();
  const [failed, set] = useState(false);
  return (
    <Stack spacing={2.5} sx={{ mx: 'auto', maxWidth: 540, px: 3, pt: 10 }}>
      <Typography variant="h2">Apply as an expert</Typography>
      <Typography>
        Start with LinkedIn, then submit your services and examples of your work. Your application
        stays private during review.
      </Typography>
      {failed && <Alert severity="error">Could not start LinkedIn sign-in.</Alert>}
      <Button
        variant="contained"
        startIcon={<IconBrandLinkedin />}
        onClick={async () => {
          try {
            sessionStorage.setItem('provider-sign-in', String(Date.now()));
            await signInWithOAuth('linkedin_oidc');
          } catch {
            set(true);
          }
        }}
      >
        Sign in with LinkedIn
      </Button>
      <Button href="/teams">Back to teams</Button>
    </Stack>
  );
}
