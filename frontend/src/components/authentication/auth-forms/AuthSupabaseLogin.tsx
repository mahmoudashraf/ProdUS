'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { FormEvent, useState } from 'react';

import { authConfig } from '@/config/authConfig';
import { useSupabaseAuth } from '@/contexts/SupabaseAuthContext';
import { MOCK_CREDENTIALS } from '@/data/mockUsers';
import base from '@/features/landing/public.module.css';
import { inviteOnly, registrationOpen } from '@/utils/founderStart';

import css from './access.module.css';
import { accessError, EmailField, PasswordField, Submit } from './AccessFields';
import { AccessLayout, useIntent } from './AccessLayout';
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
    if (!busy) void login(email.trim(), String(new FormData(event.currentTarget).get('password')));
  }

  if (forgot && !mock) return <ForgotPassword email={email} onChange={setEmail} />;
  return (
    <AccessLayout intent={intent} back={{ href: '/', label: 'Welcome' }}>
      <h1>{intent.choice ? 'Sign in to ProdUS' : 'Welcome back'}</h1>
      <p className={css.description}>
        {inviteOnly ? 'Use the email on your invitation.' : intent.description}
      </p>
      <form onSubmit={submit} className={css.fields}>
        <EmailField email={email} onChange={setEmail} />
        <PasswordField />
        {error && (
          <p role="alert" className={css.issue}>
            {error}
          </p>
        )}
        <Submit label="Sign in" pending="Signing in…" busy={busy} />
      </form>
      {!mock ? (
        <>
          <div className={css.alternatives}>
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
          </div>
          <SocialLoginButtons />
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
