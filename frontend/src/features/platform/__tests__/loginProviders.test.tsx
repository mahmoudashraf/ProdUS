import { act, fireEvent, render, screen } from '@testing-library/react';
import { useRouter } from 'next/navigation';

import AuthCallback from '@/app/auth/callback/page';
import { DASHBOARD_PATH } from '@/config';
import SocialLoginButtons from '@/components/authentication/auth-forms/SocialLoginButtons';
import { SupabaseAuthProvider } from '@/contexts/SupabaseAuthContext';
import { supabase } from '@/lib/supabase';

jest.mock('next/navigation', () => ({ useRouter: jest.fn() }));
jest.mock('axios', () => ({ get: async () => ({ data: { id: 'test-owner' } }) }));
jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      signInWithOAuth: jest.fn(async () => ({ data: null, error: { message: 'cancelled' } })),
      getSession: jest.fn(async () => ({ data: { session: null } })),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }),
    },
  },
}));

const buttons = (registration = false) => (
  <SupabaseAuthProvider>
    <SocialLoginButtons registration={registration} />
  </SupabaseAuthProvider>
);

const original = process.env;
const originalFetch = global.fetch;
const settings = jest.fn();
beforeEach(() => {
  process.env = {
    ...original,
    NEXT_PUBLIC_SUPABASE_URL: 'https://auth.example.org',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'public-test-client',
    NEXT_PUBLIC_SOCIAL_PROVIDERS: 'google,linkedin_oidc',
  };
  settings.mockReset();
  global.fetch = settings;
});
afterEach(() => {
  process.env = original;
  global.fetch = originalFetch;
});

test('email-only deployments have no divider, legal notice or settings request', async () => {
  delete process.env.NEXT_PUBLIC_SOCIAL_PROVIDERS;
  await act(async () => {
    render(buttons());
  });
  expect(document.body.textContent).toBe('');
  expect(settings).not.toHaveBeenCalled();
});

test.each([
  { ok: false },
  { ok: true, json: async () => ({ external: { google: 'true', apple: true } }) },
  {
    ok: true,
    json: async () => {
      throw new Error('offline');
    },
  },
])('unknown, blocked and unapproved providers stay hidden', async response => {
  settings.mockResolvedValue(response);
  await act(async () => {
    render(buttons());
  });
  expect(settings).toHaveBeenCalledTimes(1);
  expect(document.body.textContent).toBe('');
});

test('only the approved and enabled provider starts, with the actual OIDC identifier', async () => {
  settings.mockResolvedValue({
    ok: true,
    json: async () => ({
      external: { google: false, linkedin_oidc: true, facebook: true },
      disable_signup: true,
    }),
  });
  const view = render(buttons());
  const linkedin = await screen.findByRole('button', { name: 'Continue with LinkedIn' });
  expect(screen.getAllByRole('button')).toHaveLength(1);
  fireEvent.click(linkedin);
  expect(supabase.auth.signInWithOAuth).toHaveBeenCalledWith({
    provider: 'linkedin_oidc',
    options: { scopes: 'openid profile email', redirectTo: location.origin + '/auth/callback' },
  });
  expect(await screen.findByRole('alert')).toBeTruthy();
  await act(async () => {
    view.rerender(buttons(true));
  });
  expect(screen.queryByRole('button')).toBeNull();
});

test('approved sign-up methods use the configured auth base and the public key only', async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://auth.example.org/shared/';
  process.env.NEXT_PUBLIC_SOCIAL_PROVIDERS = 'apple, facebook,google';
  settings.mockResolvedValue({
    ok: true,
    json: async () => ({
      external: { google: true, apple: true, facebook: true, linkedin_oidc: true },
      disable_signup: false,
    }),
  });
  render(buttons(true));
  await screen.findByRole('button', { name: 'Continue with Facebook' });
  expect(screen.getAllByRole('button')).toHaveLength(3);
  expect(settings.mock.calls[0][0].href).toBe('https://auth.example.org/shared/auth/v1/settings');
  expect(settings.mock.calls[0][1]).toMatchObject({
    credentials: 'omit',
    redirect: 'error',
    headers: { apikey: 'public-test-client' },
  });
});

test.each(['missing', 'rejected', 'authenticated'])('callback: %s', async state => {
  const replace = jest.fn();
  (useRouter as jest.Mock).mockReturnValue({ replace });
  if (state !== 'missing') {
    (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
      data: { session: { access_token: 'stub' } },
    });
  }
  history.replaceState(
    {},
    '',
    state === 'rejected' ? '/auth/callback#error=access_denied' : '/auth/callback'
  );
  await act(async () => {
    render(
      <SupabaseAuthProvider>
        <AuthCallback />
      </SupabaseAuthProvider>
    );
  });
  if (state === 'authenticated') expect(replace).toHaveBeenCalledWith(DASHBOARD_PATH);
  else {
    expect(replace).not.toHaveBeenCalled();
    expect(await screen.findByRole('link', { name: 'Back to sign in' })).toBeTruthy();
  }
  history.replaceState({}, '', '/');
});
