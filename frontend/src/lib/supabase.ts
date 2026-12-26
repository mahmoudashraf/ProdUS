import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const isDevelopment = process.env.NEXT_PUBLIC_ENVIRONMENT === 'development';
const isStaging = process.env.NEXT_PUBLIC_ENVIRONMENT === 'staging';
const mockAuthEnabled = process.env.NEXT_PUBLIC_MOCK_AUTH_ENABLED === 'true';
const stagingMockAuthEnabled = process.env.NEXT_PUBLIC_ALLOW_STAGING_MOCK_AUTH === 'true';
const shouldUseMockAuth =
  mockAuthEnabled && (isDevelopment || (isStaging && stagingMockAuthEnabled));

// Surface missing auth configuration in the browser without polluting static builds.
if (typeof window !== 'undefined' && (!supabaseUrl || !supabaseAnonKey) && !shouldUseMockAuth) {
  console.warn(
    'Supabase configuration missing. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.'
  );
}

// Create a mock client if credentials are missing to prevent crashes
const createMockClient = () => ({
  auth: {
    signUp: async () => ({ data: null, error: { message: 'Supabase not configured' } }),
    signIn: async () => ({ data: null, error: { message: 'Supabase not configured' } }),
    signInWithPassword: async () => ({ data: null, error: { message: 'Supabase not configured' } }),
    resetPasswordForEmail: async () => ({
      data: null,
      error: { message: 'Supabase not configured' },
    }),
    signOut: async () => ({ error: null }),
    getSession: async () => ({ data: { session: null }, error: null }),
    refreshSession: async () => ({
      data: { session: null },
      error: { message: 'Supabase not configured' },
    }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
  },
});

export const supabase =
  !supabaseUrl || !supabaseAnonKey
    ? (createMockClient() as any)
    : createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl:
            typeof window === 'undefined' ||
            !['/github/callback', '/auth/reset-password'].includes(window.location.pathname),
          flowType: 'implicit',
        },
      });
