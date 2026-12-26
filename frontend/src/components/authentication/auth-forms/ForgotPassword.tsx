import { FormEvent, useState } from 'react';

import base from '@/features/landing/public.module.css';
import { supabase } from '@/lib/supabase';

import css from './access.module.css';
import { accessError, EmailField, Submit } from './AccessFields';
import { AccessLayout, AccessResult, LoginLink, useIntent } from './AccessLayout';

export default function ForgotPassword({
  email,
  onChange,
}: {
  email: string;
  onChange: (next: string) => void;
}) {
  const intent = useIntent();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: window.location.origin + '/auth/reset-password' + intent.suffix,
      });
      if (error) throw error;
      setSent(true);
    } catch (err) {
      setError(accessError(err));
    } finally {
      setBusy(false);
    }
  }
  if (sent)
    return (
      <AccessResult
        status="mail"
        title="Check your email"
        description={
          <>
            If an account matches <strong>{email}</strong>, you’ll get a link to reset your
            password.
          </>
        }
      >
        <LoginLink suffix={intent.suffix} primary />
        <button
          type="button"
          className={base.link}
          onClick={() => {
            onChange('');
            setSent(false);
          }}
        >
          Use another email
        </button>
      </AccessResult>
    );
  return (
    <AccessLayout intent={intent} back={{ href: '/login' + intent.suffix, label: 'Sign in' }}>
      <h1>Reset your password</h1>
      <p className={css.description}>We’ll email you a link to choose a new password.</p>
      <form onSubmit={submit} className={css.fields}>
        <EmailField email={email} onChange={onChange} />
        {error && (
          <p role="alert" className={css.issue}>
            {error}
          </p>
        )}
        <Submit busy={busy} label="Send reset link" pending="Sending link…" />
      </form>
    </AccessLayout>
  );
}
