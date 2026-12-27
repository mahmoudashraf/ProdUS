'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';

import { authConfig } from '@/config/authConfig';
import { useSupabaseAuth } from '@/contexts/SupabaseAuthContext';
import base from '@/features/landing/public.module.css';
import { inviteOnly, privacyUrl, registrationOpen, termsUrl } from '@/utils/founderStart';

import css from './access.module.css';
import { accessError, EmailField, PasswordField, Submit } from './AccessFields';
import { AccessLayout, AccessResult, LoginLink, useIntent } from './AccessLayout';
import SocialLoginButtons from './SocialLoginButtons';

export default function AuthSupabaseRegister() {
  const intent = useIntent();
  const { signUp } = useSupabaseAuth();
  const [email, setEmail] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  if (!registrationOpen || authConfig.shouldUseMockAuth())
    return (
      <AccessLayout intent={intent} back={{ href: '/', label: 'Welcome' }}>
        <h1>{inviteOnly ? 'Access by invitation' : 'Registration is closed'}</h1>
        <p className={css.description}>
          {inviteOnly
            ? 'Use the email on your invitation to sign in.'
            : 'You can still sign in with an existing account.'}
        </p>
        <div className={css.actions}>
          <Link className={base.primary} href={'/login' + intent.suffix}>
            Sign in
          </Link>
        </div>
      </AccessLayout>
    );
  if (sent)
    return (
      <AccessResult
        status="mail"
        title="Confirm your email"
        description={
          <>
            Open the link sent to <strong>{email}</strong> to finish creating your account.
          </>
        }
      >
        <LoginLink suffix={intent.suffix} primary />
        <button
          type="button"
          className={base.link}
          onClick={() => {
            setSent(false);
            setAgreed(false);
          }}
        >
          Change email
        </button>
      </AccessResult>
    );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !agreed) return;
    const data = new FormData(event.currentTarget);
    const firstName = String(data.get('firstName')).trim();
    const lastName = String(data.get('lastName')).trim();
    if (!firstName || !lastName) {
      setError('Enter your first and last name.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await signUp(email.trim(), String(data.get('password')), { firstName, lastName });
      setSent(true);
    } catch (err) {
      setError(accessError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AccessLayout intent={intent} back={{ href: '/', label: 'Welcome' }}>
      <h1>Create your account</h1>
      <p className={css.description}>{intent.description}</p>
      <form className={css.fields} onSubmit={submit}>
        <label className={css.consent}>
          <input
            required
            type="checkbox"
            checked={agreed}
            onChange={e => setAgreed(e.target.checked)}
          />
          <span>
            I agree to the{' '}
            <a href={termsUrl} target="_blank" rel="noopener noreferrer">
              Terms
            </a>{' '}
            and{' '}
            <a href={privacyUrl} target="_blank" rel="noopener noreferrer">
              Privacy Policy
            </a>
            .
          </span>
        </label>
        <SocialLoginButtons registration consent={agreed} />
        <div className={css.names}>
          <label className={css.field}>
            First name
            <input name="firstName" autoComplete="given-name" required maxLength={100} />
          </label>
          <label className={css.field}>
            Last name
            <input name="lastName" autoComplete="family-name" required maxLength={100} />
          </label>
        </div>
        <EmailField email={email} onChange={setEmail} />
        <PasswordField create />
        {error && (
          <p role="alert" className={css.issue}>
            {error}
          </p>
        )}
        <Submit busy={busy} label="Create account" pending="Creating account…" />
      </form>
      <div className={css.alternatives}>
        <Link className={base.link} href={'/login' + intent.suffix}>
          <span>Already registered?</span> Sign in
        </Link>
      </div>
    </AccessLayout>
  );
}
