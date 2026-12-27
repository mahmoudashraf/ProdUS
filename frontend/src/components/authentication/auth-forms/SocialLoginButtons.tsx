'use client';

import Apple from '@mui/icons-material/Apple';
import Facebook from '@mui/icons-material/Facebook';
import Google from '@mui/icons-material/Google';
import LinkedIn from '@mui/icons-material/LinkedIn';
import { useEffect, useState } from 'react';

import { useSupabaseAuth } from '@/contexts/SupabaseAuthContext';
import base from '@/features/landing/public.module.css';
import type { SocialProvider as Provider } from '@/types/auth';
import { privacyUrl, rememberStart, termsUrl } from '@/utils/founderStart';

import css from './access.module.css';

const options = [
  { provider: 'linkedin_oidc', name: 'LinkedIn', Icon: LinkedIn },
  { provider: 'google', name: 'Google', Icon: Google },
  { provider: 'apple', name: 'Apple', Icon: Apple },
  { provider: 'facebook', name: 'Facebook', Icon: Facebook },
] as const;

// Operators opt in only after verifying both callback routes for this release.
// A public client key alone says nothing about which providers are usable.
async function providers(registration: boolean, signal: AbortSignal): Promise<Provider[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const apikey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const allowed = process.env.NEXT_PUBLIC_SOCIAL_PROVIDERS?.split(',').map(p => p.trim());
  const candidates = options.filter(({ provider }) => allowed?.includes(provider));
  if (!url || !apikey || !candidates.length) return [];

  const res = await fetch(new URL(url.replace(/\/+$/, '') + '/auth/v1/settings'), {
    signal,
    headers: { apikey },
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
  });
  if (!res.ok) return [];
  const settings = await res.json();
  if (registration && settings?.disable_signup !== false) return [];
  return candidates
    .filter(({ provider }) => settings?.external?.[provider] === true)
    .map(({ provider }) => provider);
}

export default function SocialLoginButtons({
  registration = false,
  consent = false,
  disabled = false,
}: {
  registration?: boolean;
  consent?: boolean;
  disabled?: boolean;
}) {
  const { signInWithOAuth } = useSupabaseAuth();
  const [available, setAvailable] = useState<Provider[]>([]);
  const [loading, setLoading] = useState<Provider | null>(null);
  const [error, setError] = useState(false);
  const [needsConsent, setNeedsConsent] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 4000);
    setAvailable([]);
    void providers(registration, controller.signal)
      .then(list => {
        if (!controller.signal.aborted) setAvailable(list);
      })
      .catch(() => {
        /* Password sign-in stays usable when settings are unavailable. */
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [registration]);

  async function signIn(provider: Provider) {
    if (registration && !consent) {
      setNeedsConsent(true);
      return;
    }
    setLoading(provider);
    setError(false);
    try {
      rememberStart();
      await signInWithOAuth(provider);
      // The auth callback, not the start of a redirect, confirms the session.
    } catch {
      setError(true);
    } finally {
      setLoading(null);
    }
  }

  if (!available.length) return null;
  return (
    <div className={css.providers}>
      {error && (
        <p className={css.issue} role="alert">
          Could not start sign-in. Please try again or use email.
        </p>
      )}
      {needsConsent && !consent && (
        <p className={css.issue} role="alert">
          Agree to the Terms and Privacy Policy above to continue.
        </p>
      )}
      {options
        .filter(o => available.includes(o.provider))
        .map(({ provider, name, Icon }) => (
          <button
            key={provider}
            type="button"
            className={
              provider === 'linkedin_oidc' ? base.primary + ' ' + css.linkedin : base.secondary
            }
            onClick={() => void signIn(provider)}
            disabled={disabled || !!loading}
          >
            <Icon fontSize="small" />
            {loading === provider ? 'Connecting to ' : 'Continue with '}
            {name}
          </button>
        ))}
      {!registration && termsUrl && privacyUrl && (
        <p className={css.legal}>
          <a href={termsUrl} target="_blank" rel="noopener noreferrer">
            Terms of Service
          </a>{' '}
          and{' '}
          <a href={privacyUrl} target="_blank" rel="noopener noreferrer">
            Privacy Policy
          </a>
        </p>
      )}
      <div className={css.divider}>or use email</div>
    </div>
  );
}
