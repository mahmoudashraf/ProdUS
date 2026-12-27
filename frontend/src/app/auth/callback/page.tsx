'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import {
  AccessProgress,
  AccessResult,
  LoginLink,
} from '@/components/authentication/auth-forms/AccessLayout';
import { useSupabaseAuth } from '@/contexts/SupabaseAuthContext';
import base from '@/features/landing/public.module.css';
import { callbackChoice, startDestination } from '@/utils/founderStart';

function consumeExpertIntent() {
  try {
    const started = Number(sessionStorage.getItem('provider-sign-in'));
    sessionStorage.removeItem('provider-sign-in');
    return started > Date.now() - 600000 && started <= Date.now();
  } catch {
    return false;
  }
}

export default function AuthCallback() {
  const router = useRouter();
  const { isAuthenticated, isLoading, user } = useSupabaseAuth();
  const [failure, setFailure] = useState<'expired' | 'expert' | 'login' | null>(null);

  const [suffix, setSuffix] = useState('');
  const finished = useRef(false);
  useEffect(() => {
    if (finished.current) return;
    const choice = callbackChoice();
    if (choice) setSuffix('?start=' + choice);
    const parts = [window.location.search, window.location.hash].map(
      part => new URLSearchParams(part.slice(1))
    );
    const rejected = parts.some(
      params => params.has('error') || params.has('error_code') || params.has('error_description')
    );
    function fail() {
      finished.current = true;
      const applying = consumeExpertIntent();
      const expired = parts.some(params => params.get('error_code') === 'otp_expired');
      setFailure(expired ? 'expired' : applying ? 'expert' : 'login');
    }
    if (rejected || (!isLoading && !isAuthenticated)) {
      fail();
      return;
    }
    // Wait for the app profile, not just an OAuth redirect or a cached session.
    if (!isLoading && isAuthenticated) {
      finished.current = true;
      router.replace(consumeExpertIntent() ? '/experts?view=apply' : startDestination(user?.role));
      return;
    }
    const timer = window.setTimeout(fail, 15000);
    return () => window.clearTimeout(timer);
  }, [isAuthenticated, isLoading, router, user?.role]);

  if (!failure) return <AccessProgress>Finishing sign-in…</AccessProgress>;
  if (failure === 'expert')
    return (
      <AccessResult
        status="issue"
        title="LinkedIn sign-in didn’t finish"
        description="Sign in with LinkedIn to continue your expert application."
      >
        <Link href="/join-experts" replace className={base.primary}>
          Back to expert application
        </Link>
        <LoginLink suffix={suffix} />
      </AccessResult>
    );
  const expired = failure === 'expired';
  return (
    <AccessResult
      status="issue"
      title={expired ? 'This link is no longer valid' : 'Sign-in didn’t finish'}
      description={
        expired
          ? 'Request a new link and open the latest email from ProdUS.'
          : 'Try again with email or an available sign-in provider.'
      }
    >
      <LoginLink suffix={suffix} primary />
    </AccessResult>
  );
}
