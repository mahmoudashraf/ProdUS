import { IconArrowRight, IconEye, IconEyeOff, IconLoader2 } from '@tabler/icons-react';
import { useState } from 'react';

import base from '@/features/landing/public.module.css';

import css from './access.module.css';

export function EmailField({
  email,
  onChange,
  disabled = false,
}: {
  email: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className={css.field}>
      Email address
      <input
        name="email"
        type="email"
        disabled={disabled}
        value={email}
        onChange={e => onChange(e.target.value)}
        autoComplete="email"
        required
        maxLength={254}
        pattern=".+@.+[.].+"
        title="Enter your full email address, including the domain."
        autoCapitalize="none"
        spellCheck={false}
      />
    </label>
  );
}

export function PasswordField({
  label = 'Password',
  name = 'password',
  create = false,
}: {
  label?: string;
  name?: string;
  create?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const action = (visible ? 'Hide ' : 'Show ') + label.toLowerCase();
  return (
    <div className={css.field}>
      <label htmlFor={name}>{label}</label>
      <div className={css.secret}>
        <input
          id={name}
          name={name}
          type={visible ? 'text' : 'password'}
          autoComplete={create ? 'new-password' : 'current-password'}
          required
          minLength={create ? 6 : undefined}
        />
        <button
          type="button"
          aria-label={action}
          title={action}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <IconEyeOff size={20} /> : <IconEye size={20} />}
        </button>
      </div>
    </div>
  );
}

export function Submit({
  busy,
  label,
  pending,
  disabled = false,
}: {
  busy: boolean;
  label: string;
  pending: string;
  disabled?: boolean;
}) {
  return (
    <button className={base.primary} type="submit" disabled={busy || disabled}>
      {busy ? (
        <>
          <IconLoader2 className={css.spinner} size={20} />
          {pending}
        </>
      ) : (
        <>
          {label}
          <IconArrowRight size={19} />
        </>
      )}
    </button>
  );
}

export function accessError(error: unknown) {
  const { code, message, status } = (error || {}) as {
    code?: string;
    message?: string;
    status?: number;
  };
  if (message === 'profile_unavailable')
    return 'We couldn’t load your ProdUS account. Try again in a moment.';
  if (code === 'invalid_credentials' || message === 'Invalid login credentials')
    return 'The email or password didn’t match. Please try again.';
  if (code === 'email_not_confirmed')
    return 'Confirm your email using the link in your inbox, then sign in.';
  if (code === 'weak_password')
    return 'Choose a longer password with a mix of letters, numbers and symbols.';
  if (code === 'same_password') return 'Choose a password different from your current one.';
  if (status === 429) return 'Too many attempts. Wait a few minutes and try again.';
  return 'We couldn’t finish that request. Please try again in a moment.';
}
