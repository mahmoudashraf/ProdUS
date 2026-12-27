import { act, fireEvent, render, screen } from '@testing-library/react';
import { useRouter } from 'next/navigation';

import AuthCallback from '@/app/auth/callback/page';
import AuthSupabaseLogin from '@/components/authentication/auth-forms/AuthSupabaseLogin';
import AuthSupabaseRegister from '@/components/authentication/auth-forms/AuthSupabaseRegister';
import { DASHBOARD_PATH } from '@/config';
import SocialLoginButtons from '@/components/authentication/auth-forms/SocialLoginButtons';
import { SupabaseAuthProvider } from '@/contexts/SupabaseAuthContext';
import { supabase } from '@/lib/supabase';

jest.mock('next/navigation', () => ({
  useRouter: jest.fn(),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
jest.mock('@/config/authConfig', () => ({ authConfig: { shouldUseMockAuth: () => false } }));
jest.mock('@/utils/founderStart', () => ({
  ...jest.requireActual('@/utils/founderStart'),
  inviteOnly: false,
  registrationOpen: true,
  termsUrl: 'https://example.org/terms',
  privacyUrl: 'https://example.org/privacy',
}));
jest.mock('axios', () => ({
  get: async () => ({ data: { id: 'test-owner', role: 'PRODUCT_OWNER' } }),
}));
jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      signInWithOtp: jest.fn(async () => ({ error: null })),
      signInWithPassword: jest.fn(async () => ({ error: { code: 'invalid_credentials' } })),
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
    NEXT_PUBLIC_MAGIC_LINK_ENABLED: 'false',
  };
  settings.mockReset();
  global.fetch = settings;
});
afterEach(() => {
  jest.useRealTimers();
  window.sessionStorage.clear();
  window.history.replaceState({}, '', '/');
  jest.clearAllMocks();
  process.env = original;
  global.fetch = originalFetch;
});

function renderEmailLogin() {
  process.env.NEXT_PUBLIC_MAGIC_LINK_ENABLED = 'true';
  settings.mockResolvedValue({
    ok: true,
    json: async () => ({ external: { linkedin_oidc: true, email: true } }),
  });
  render(
    <SupabaseAuthProvider>
      <AuthSupabaseLogin />
    </SupabaseAuthProvider>
  );
  fireEvent.change(screen.getByLabelText('Email address'), {
    target: { value: 'owner@example.org' },
  });
  return screen.getByRole('button', { name: 'Email me a sign-in link' });
}

test('email links are explicit, sign-in only, and return to an allowed owner destination', async () => {
  history.replaceState({}, '', '/login?start=product&next=https://other.example.org');
  sessionStorage.setItem('provider-sign-in', String(Date.now()));
  const send = renderEmailLogin();
  const linkedin = await screen.findByRole('button', { name: 'Continue with LinkedIn' });
  expect(linkedin.compareDocumentPosition(send)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(screen.queryByLabelText('Password')).toBeNull();
  expect(supabase.auth.signInWithOtp).not.toHaveBeenCalled();
  fireEvent.click(send);
  expect(send).toBeDisabled();
  fireEvent.click(send);
  expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeTruthy();
  expect(supabase.auth.signInWithOtp).toHaveBeenCalledTimes(1);
  expect(supabase.auth.signInWithOtp).toHaveBeenCalledWith({
    email: 'owner@example.org',
    options: {
      shouldCreateUser: false,
      emailRedirectTo: location.origin + '/auth/callback?start=product',
    },
  });
  expect(sessionStorage.getItem('provider-sign-in')).toBeNull();
  expect(location.href).not.toContain('owner@example.org');
  expect(screen.queryByRole('button', { name: 'Send another link' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Back to sign in' }));
  expect(screen.getByRole('button', { name: 'Please wait to resend' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Email address'), {
    target: { value: 'other@example.org' },
  });
  expect(screen.getByRole('button', { name: 'Email me a sign-in link' })).toBeEnabled();
  await screen.findByRole('button', { name: 'Continue with LinkedIn' });
});

test('a resend requires a new click after the cooldown', async () => {
  jest.useFakeTimers();
  const send = renderEmailLogin();
  await act(async () => {
    fireEvent.click(send);
  });
  act(() => jest.advanceTimersByTime(60000));
  expect(supabase.auth.signInWithOtp).toHaveBeenCalledTimes(1);
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Send another link' }));
  });
  expect(supabase.auth.signInWithOtp).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('button', { name: 'Send another link' })).toBeNull();
});

test.each(['signup_disabled', 'user_not_found', 'otp_disabled'])(
  'does not reveal an unknown address: %s',
  async code => {
    supabase.auth.signInWithOtp.mockResolvedValueOnce({ error: { code } });
    fireEvent.click(renderEmailLogin());
    expect(await screen.findByRole('status')).toHaveTextContent('matches an account');
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with password' }));
    expect(screen.getByLabelText('Email address')).toHaveValue('owner@example.org');
    expect(screen.getByLabelText('Password')).toHaveValue('');
    await screen.findByRole('button', { name: 'Continue with LinkedIn' });
  }
);

test('rate limit leaves password and recovery available without sending another link', async () => {
  supabase.auth.signInWithOtp.mockResolvedValueOnce({ error: { status: 429 } });
  fireEvent.click(renderEmailLogin());
  expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts');
  fireEvent.click(screen.getByRole('button', { name: 'Sign in with password' }));
  expect(screen.getByRole('link', { name: 'Forgot password?' })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-only' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('didn’t match');
  expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith({
    email: 'owner@example.org',
    password: 'test-only',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Use an email link instead' }));
  expect(screen.getByLabelText('Email address')).toHaveValue('owner@example.org');
  expect(screen.queryByLabelText('Password')).toBeNull();
  expect(supabase.auth.signInWithOtp).toHaveBeenCalledTimes(1);
});

test('expired links show recovery instead of redirecting a cached account', async () => {
  const replace = jest.fn();
  (useRouter as jest.Mock).mockReturnValue({ replace });
  supabase.auth.getSession.mockResolvedValueOnce({ data: { session: { access_token: 'stub' } } });
  history.replaceState({}, '', '/auth/callback?start=idea#error_code=otp_expired');
  render(
    <SupabaseAuthProvider>
      <AuthCallback />
    </SupabaseAuthProvider>
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('This link is no longer valid');
  expect(screen.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute(
    'href',
    '/login?start=idea'
  );
  expect(replace).not.toHaveBeenCalled();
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

test('LinkedIn coexists with enabled providers without showing duplicate buttons', async () => {
  process.env.NEXT_PUBLIC_SOCIAL_PROVIDERS = 'linkedin_oidc,google,linkedin_oidc';
  settings.mockResolvedValue({
    ok: true,
    json: async () => ({ external: { google: true, linkedin_oidc: true, apple: true } }),
  });
  render(buttons());
  await screen.findByRole('button', { name: 'Continue with LinkedIn' });
  expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeTruthy();
  expect(screen.getAllByRole('button')).toHaveLength(2);
  expect(screen.getAllByRole('button')[0]).toHaveTextContent('Continue with LinkedIn');
});

test('owner sign-in leads with LinkedIn, preserving email and replacing stale expert intent', async () => {
  history.replaceState({}, '', '/login?start=product');
  sessionStorage.setItem('provider-sign-in', String(Date.now()));
  settings.mockResolvedValue({
    ok: true,
    json: async () => ({ external: { linkedin_oidc: true }, disable_signup: true }),
  });
  render(
    <SupabaseAuthProvider>
      <AuthSupabaseLogin />
    </SupabaseAuthProvider>
  );
  const linkedin = await screen.findByRole('button', { name: 'Continue with LinkedIn' });
  const email = screen.getByLabelText('Email address');
  expect(linkedin.compareDocumentPosition(email)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  expect(screen.getByRole('link', { name: 'Forgot password?' })).toBeTruthy();
  fireEvent.click(linkedin);
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(sessionStorage.getItem('provider-sign-in')).toBeNull();
  expect(JSON.parse(sessionStorage.getItem('produs.start')!).choice).toBe('product');
});

test('registration offers LinkedIn without email fields but still requires consent', async () => {
  settings.mockResolvedValue({
    ok: true,
    json: async () => ({ external: { linkedin_oidc: true }, disable_signup: false }),
  });
  render(
    <SupabaseAuthProvider>
      <AuthSupabaseRegister />
    </SupabaseAuthProvider>
  );
  const linkedin = await screen.findByRole('button', { name: 'Continue with LinkedIn' });
  expect(linkedin.compareDocumentPosition(screen.getByLabelText('First name'))).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING
  );
  fireEvent.click(linkedin);
  expect(screen.getByRole('alert')).toHaveTextContent('Agree to the Terms');
  expect(supabase.auth.signInWithOAuth).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(linkedin);
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not start');
  expect(supabase.auth.signInWithOAuth).toHaveBeenCalledTimes(1);
});

test('cancelled LinkedIn enrollment offers the expert path without leaving a stale intent', async () => {
  const replace = jest.fn();
  (useRouter as jest.Mock).mockReturnValue({ replace });
  history.replaceState({}, '', '/auth/callback#error=access_denied');
  sessionStorage.setItem('provider-sign-in', String(Date.now()));
  render(
    <SupabaseAuthProvider>
      <AuthCallback />
    </SupabaseAuthProvider>
  );
  expect(await screen.findByRole('link', { name: 'Back to expert application' })).toHaveAttribute(
    'href',
    '/join-experts'
  );
  expect(sessionStorage.getItem('provider-sign-in')).toBeNull();
  expect(replace).not.toHaveBeenCalled();
});

test('an explicit expert sign-in still opens the private application', async () => {
  const replace = jest.fn();
  (useRouter as jest.Mock).mockReturnValue({ replace });
  (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
    data: { session: { access_token: 'stub' } },
  });
  history.replaceState({}, '', '/auth/callback');
  sessionStorage.setItem('provider-sign-in', String(Date.now()));
  await act(async () => {
    render(
      <SupabaseAuthProvider>
        <AuthCallback />
      </SupabaseAuthProvider>
    );
  });
  expect(replace).toHaveBeenCalledWith('/experts?view=apply');
  expect(sessionStorage.getItem('provider-sign-in')).toBeNull();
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
