'use client';

import Link from 'next/link';
import { FormEvent, Suspense, useEffect, useRef, useState } from 'react';

import css from '@/components/authentication/auth-forms/access.module.css';
import {
  accessError,
  PasswordField,
  Submit,
} from '@/components/authentication/auth-forms/AccessFields';
import {
  AccessLayout,
  AccessProgress,
  AccessResult,
  LoginLink,
  useIntent,
} from '@/components/authentication/auth-forms/AccessLayout';
import base from '@/features/landing/public.module.css';
import { verifyRecovery } from '@/lib/passwordRecovery';

function ResetPassword() {
  const intent = useIntent();
  // Reuse the one-use verification across effect replays, never across page visits.
  const verification = useRef<ReturnType<typeof verifyRecovery> | null>(null);
  const [auth, setAuth] = useState<Awaited<ReturnType<typeof verifyRecovery>>>();
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    verification.current ??= verifyRecovery();
    void verification.current
      .then(client => {
        if (active) setAuth(client);
      })
      .catch(() => {
        if (active) setAuth(null);
      });
    return () => {
      active = false;
    };
  }, []);
  if (done)
    return (
      <AccessResult
        status="done"
        title="Password updated"
        description="Sign in with your new password."
      >
        <LoginLink suffix={intent.suffix} primary />
      </AccessResult>
    );
  if (auth === undefined) return <AccessProgress>Checking your reset link…</AccessProgress>;
  if (!auth)
    return (
      <AccessResult
        status="issue"
        title="This link no longer works"
        description="It may have expired or already been used. Request a fresh password reset link."
      >
        <Link replace href={intent.resetPath} className={base.primary}>
          Request a new link
        </Link>
        <LoginLink suffix={intent.suffix} />
      </AccessResult>
    );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !auth) return;
    const data = new FormData(event.currentTarget);
    const password = String(data.get('password'));
    if (password !== data.get('confirmation')) {
      setError('The passwords don’t match. Enter the same password twice.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { error } = await auth.updateUser({ password });
      if (error) {
        if (
          error.status === 401 ||
          error.status === 403 ||
          error.name === 'AuthSessionMissingError'
        ) {
          verification.current = null;
          setAuth(null);
          return;
        }
        throw error;
      }
      verification.current = null;
      setAuth(null);
      setDone(true);
      void auth.signOut({ scope: 'local' }).catch(() => {
        /* The reset client never saves its session. */
      });
    } catch (err) {
      setError(accessError(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <AccessLayout intent={intent} back={{ href: '/login' + intent.suffix, label: 'Sign in' }}>
      <h1>Choose a new password</h1>
      <p className={css.description}>Use a password you don’t use anywhere else.</p>
      <form className={css.fields} onSubmit={submit}>
        <PasswordField label="New password" create />
        <PasswordField label="Confirm new password" name="confirmation" create />
        {error && (
          <p role="alert" className={css.issue}>
            {error}
          </p>
        )}
        <Submit label="Save password" pending="Saving password…" busy={busy} />
      </form>
    </AccessLayout>
  );
}

export default function ResetPage() {
  return (
    <Suspense fallback={<AccessProgress>Checking your reset link…</AccessProgress>}>
      <ResetPassword />
    </Suspense>
  );
}
