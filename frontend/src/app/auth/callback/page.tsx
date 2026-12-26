'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import {
  AccessProgress,
  AccessResult,
  LoginLink,
} from '@/components/authentication/auth-forms/AccessLayout';
import { useSupabaseAuth } from '@/contexts/SupabaseAuthContext';
import { callbackChoice, startDestination } from '@/utils/founderStart';

export default function AuthCallback() {
  const router = useRouter();
  const { isAuthenticated, isLoading, user } = useSupabaseAuth();
  const [failed, setFailed] = useState(false);

  const [suffix, setSuffix] = useState('');
  const redirected = useRef(false);
  useEffect(() => {
    if (redirected.current || failed) return;
    const choice = callbackChoice();
    if (choice) setSuffix('?start=' + choice);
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
      redirected.current = true;
      let applying = false;
      try {
        const started = Number(sessionStorage.getItem('provider-sign-in'));
        sessionStorage.removeItem('provider-sign-in');
        applying = started > Date.now()-600000 && started <= Date.now();
      } catch { /* An ordinary sign-in does not require browser storage. */ }
      router.replace(applying?'/experts?view=apply':startDestination(user?.role));
      return;
    }
    const timer = window.setTimeout(() => setFailed(true), 15000);
    return () => window.clearTimeout(timer);
  }, [isAuthenticated, isLoading, router, user?.role, failed]);

  if (!failed) return <AccessProgress>Finishing sign-in…</AccessProgress>;
  return (
    <AccessResult
      status="issue"
      title="Sign-in didn’t finish"
      description="Try again with email or an available sign-in provider."
    >
      <LoginLink suffix={suffix} primary />
    </AccessResult>
  );
}
