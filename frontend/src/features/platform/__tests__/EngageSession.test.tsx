import { waitFor } from '@testing-library/react';
import { supabase } from '@/lib/supabase';
import { privateEngageEnabled } from '@/config/demoCapabilities';
import { watchPrivateAdapter } from '../engage/privateAdapter';

jest.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: jest.fn(), onAuthStateChange: jest.fn() } },
}));

const originalFetch = global.fetch;
const originalEnvironment = process.env.NEXT_PUBLIC_ENVIRONMENT;
const originalEnv = process.env;
const session = (sub = 'owner', session_id = 'original', at = 1) => ({
  access_token: 'fixture.' + btoa(JSON.stringify({ sub, session_id, at })) + '.test',
});

afterEach(() => {
  process.env = originalEnv;
  global.fetch = originalFetch;
  if (originalEnvironment === undefined) delete process.env.NEXT_PUBLIC_ENVIRONMENT;
  else process.env.NEXT_PUBLIC_ENVIRONMENT = originalEnvironment;
});

it('only enables the production build of private chat for the invite-only owner demo', () => {
  process.env = {
    ...originalEnv,
    NEXT_PUBLIC_ENVIRONMENT: 'production',
    NEXT_PUBLIC_OWNER_DEMO: 'true',
    NEXT_PUBLIC_INVITE_ONLY: 'true',
  };
  expect(privateEngageEnabled()).toBe(true);
  process.env.NEXT_PUBLIC_INVITE_ONLY = 'false';
  expect(privateEngageEnabled()).toBe(false);
  process.env.NEXT_PUBLIC_OWNER_DEMO = 'false';
  process.env.NEXT_PUBLIC_INVITE_ONLY = 'true';
  expect(privateEngageEnabled()).toBe(false);
});

it.each([
  ['SIGNED_OUT', null],
  ['SIGNED_IN', session('other')],
  ['SIGNED_IN', session('owner', 'different')],
] as const)(
  'keeps a returning login but closes on changed identity or logout (%s)',
  async (event, next) => {
    process.env.NEXT_PUBLIC_ENVIRONMENT = 'staging';
    const ready = jest.fn();
    const close = jest.fn();
    const unsubscribe = jest.fn();
    let notify!: (event: string, value: ReturnType<typeof session> | null) => void;
    supabase.auth.onAuthStateChange.mockImplementation((fn: typeof notify) => {
      notify = fn;
      return { data: { subscription: { unsubscribe } } };
    });
    supabase.auth.getSession.mockResolvedValue({ data: { session: session() } });
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({
        schemaVersion: 'loomai-workspace-private-adapter-v1',
        chatBaseUrl: location.origin,
        fetchCredentials: 'include',
        features: { specialistConversations: true },
        routes: {
          conversationMessageUrlTemplate: '/api/engage/conversations/{conversationId}/messages',
        },
        defaultHeaders: { 'X-CSRF-Token': 'test' },
      }),
    });
    const stop = watchPrivateAdapter(ready, close);
    await waitFor(() => expect(ready).toHaveBeenCalledWith({ 'X-CSRF-Token': 'test' }));
    notify('TOKEN_REFRESHED', session('owner', 'original', 2));
    notify('SIGNED_IN', session('owner', 'original', 2));
    expect(close).not.toHaveBeenCalled();
    expect(ready).toHaveBeenCalledTimes(1);
    notify(event, next);
    expect(close).toHaveBeenCalledTimes(1);
    stop();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  }
);
