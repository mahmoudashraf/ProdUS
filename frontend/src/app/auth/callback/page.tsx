'use client';

import { Alert, Button, CircularProgress, Stack, Typography } from '@mui/material';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { startDestination } from '@/utils/founderStart';
import { useSupabaseAuth } from '@/contexts/SupabaseAuthContext';

export default function AuthCallback() {
  const router = useRouter();
  const { isAuthenticated, isLoading, user } = useSupabaseAuth();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const rejected = [window.location.search, window.location.hash].some(part => {
      const params = new URLSearchParams(part.slice(1));
      return params.has('error') || params.has('error_code') || params.has('error_description');
    });
    if (rejected || (!isLoading && !isAuthenticated)) {
      setFailed(true);
      return;
    }
    // Wait for the app profile, not just an OAuth redirect or a cached session.
    if (!isLoading && isAuthenticated) {
      router.replace(startDestination(user?.role));
      return;
    }
    const timer = window.setTimeout(() => setFailed(true), 15000);
    return () => window.clearTimeout(timer);
  }, [isAuthenticated, isLoading, router, user?.role]);

  return (
    <Stack
      spacing={2}
      justifyContent="center"
      alignItems="center"
      sx={{ minHeight: '100vh', p: 3 }}
    >
      {failed ? (
        <>
          <Alert severity="error">
            We could not finish signing you in. Try again or use email.
          </Alert>
          <Button component={Link} href="/login" replace variant="contained">
            Back to sign in
          </Button>
        </>
      ) : (
        <>
          <CircularProgress />
          <Typography>Finishing sign-in...</Typography>
        </>
      )}
    </Stack>
  );
}
