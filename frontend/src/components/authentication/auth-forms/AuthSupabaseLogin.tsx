'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';

import { authConfig } from '@/config/authConfig';
import { useSupabaseAuth } from '@/contexts/SupabaseAuthContext';
import { MOCK_CREDENTIALS } from '@/data/mockUsers';
import base from '@/features/landing/public.module.css';
import { supabase } from '@/lib/supabase';
import { inviteOnly, registrationOpen, rememberStart } from '@/utils/founderStart';

import css from './access.module.css';
import { accessError, EmailField, PasswordField, Submit } from './AccessFields';
import { AccessLayout, AccessResult, useIntent } from './AccessLayout';
import ForgotPassword from './ForgotPassword';
import SocialLoginButtons from './SocialLoginButtons';

export default function AuthSupabaseLogin() {
  const { signIn } = useSupabaseAuth();
  const mock = authConfig.shouldUseMockAuth();
  const intent = useIntent();
  const forgot = useSearchParams()?.get('reset') === '1';
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [passwordSelected, setPasswordSelected] = useState(false);
  const [sentTo, setSentTo] = useState('');
  const [lastRequested, setLastRequested] = useState('');
  const cooldown = !!lastRequested && lastRequested === email.trim().toLowerCase();
  const linksEnabled = !mock && process.env.NEXT_PUBLIC_MAGIC_LINK_ENABLED === 'true';
  const password = !linksEnabled || passwordSelected;

  useEffect(() => {
    if (!lastRequested) return;
    const timer = window.setTimeout(() => setLastRequested(''), 60000);
    return () => window.clearTimeout(timer);
  }, [lastRequested]);

  function showForm(withPassword: boolean) {
    setPasswordSelected(withPassword);
    setError('');
    setSentTo('');
  }

  async function sendLink() {
    if (busy || cooldown) return;
    const address = email.trim();
    setBusy(true);
    setError('');
    try {
      rememberStart();
      const { error } = await supabase.auth.signInWithOtp({
        email: address,
        options: {
          shouldCreateUser: false,
          emailRedirectTo: window.location.origin + '/auth/callback' + intent.suffix,
        },
      });
      // Don't disclose which addresses have an account.
      if (
        error &&
        !['signup_disabled', 'user_not_found', 'otp_disabled'].includes(error.code ?? '')
      ) {
        throw error;
      }
      setLastRequested(address.toLowerCase());
      setSentTo(address);
    } catch (err) {
      setError(accessError(err));
    } finally {
      setBusy(false);
    }
  }

  async function login(address: string, password: string) {
    setBusy(true);
    setError('');
    try {
      await signIn(address, password);
    } catch (err) {
      setError(accessError(err));
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (password)
      void login(email.trim(), String(new FormData(event.currentTarget).get('password')));
    else void sendLink();
  }

  if (forgot && !mock) return <ForgotPassword email={email} onChange={setEmail} />;
  if (sentTo)
    return (
      <AccessResult
        status="mail"
        title="Check your email"
        description={
          <>
            If <strong>{sentTo}</strong> matches an account, you’ll receive a one-time sign-in link.
          </>
        }
      >
        {error && (
          <p role="alert" className={css.issue}>
            {error}
          </p>
        )}
        {!cooldown && (
          <button type="button" className={base.link} disabled={busy} onClick={sendLink}>
            {busy ? 'Sending…' : 'Send another link'}
          </button>
        )}
        <button type="button" className={base.link} disabled={busy} onClick={() => showForm(false)}>
          Back to sign in
        </button>
        <button type="button" className={base.link} disabled={busy} onClick={() => showForm(true)}>
          Sign in with password
        </button>
      </AccessResult>
    );
  return (
    <AccessLayout intent={intent} back={{ href: '/', label: 'Welcome' }}>
      <h1>{intent.choice ? 'Sign in to ProdUS' : 'Welcome back'}</h1>
      <p className={css.description}>
        {inviteOnly ? 'Sign in with the email address on your invitation.' : intent.description}
      </p>
      {!mock && <SocialLoginButtons disabled={busy} />}
      <form onSubmit={submit} className={css.fields}>
        <EmailField email={email} onChange={setEmail} disabled={busy} />
        {password && <PasswordField />}
        {error && (
          <p role="alert" className={css.issue}>
            {error}
          </p>
        )}
        {password ? (
          <Submit label="Sign in" pending="Signing in…" busy={busy} />
        ) : (
          <Submit
            label={cooldown ? 'Please wait to resend' : 'Email me a sign-in link'}
            pending="Sending…"
            busy={busy}
            disabled={cooldown}
          />
        )}
      </form>
      {!mock ? (
        <>
          <div className={css.alternatives}>
            {linksEnabled && (
              <button
                type="button"
                className={base.link}
                disabled={busy}
                onClick={() => showForm(!password)}
              >
                {password ? 'Use an email link instead' : 'Sign in with password'}
              </button>
            )}
            {password && (
              <Link
                className={base.link}
                href={intent.resetPath}
                onClick={event => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  setError('');
                  // Keep the address in this screen's state, not in the link or browser history.
                  window.history.pushState(null, '', intent.resetPath);
                  window.scrollTo(0, 0);
                }}
              >
                Forgot password?
              </Link>
            )}
          </div>
          {registrationOpen && (
            <div className={css.alternatives}>
              <Link className={base.link} href={'/register' + intent.suffix}>
                Create an account
              </Link>
            </div>
          )}
        </>
      ) : (
        <details className={css.local}>
          <summary>Local test accounts</summary>
          {Object.entries(MOCK_CREDENTIALS).map(([role, account]) => (
            <button
              key={role}
              type="button"
              disabled={busy}
              onClick={() => void login(account.email, account.password)}
            >
              {role}
            </button>
          ))}
        </details>
      )}
    </AccessLayout>
  );
}
