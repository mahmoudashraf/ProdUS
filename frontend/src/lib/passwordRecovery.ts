import { createClient } from '@supabase/supabase-js';

type Recovery = ReturnType<typeof createClient>['auth'];

// A recovery link must neither replace a signed-in account nor reuse its session.
// Subscribe as the isolated client starts, before it consumes the one-use fragment.
export function verifyRecovery() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const params = new URLSearchParams(window.location.hash.slice(1));
  if (
    !url ||
    !key ||
    params.get('type') !== 'recovery' ||
    !params.get('access_token') ||
    params.has('error')
  )
    return Promise.resolve(null);
  const { auth } = createClient(url, key, {
    auth: {
      storageKey: 'produs-password-reset',
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: true,
      flowType: 'implicit',
    },
  });
  return new Promise<Recovery | null>(resolve => {
    const timeout = window.setTimeout(() => finish(null), 15000);
    const {
      data: { subscription },
    } = auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' && session?.user.id) finish(auth);
      else if (event === 'INITIAL_SESSION' && !session) finish(null);
    });
    function finish(result: Recovery | null) {
      window.clearTimeout(timeout);
      subscription.unsubscribe();
      if (window.location.pathname === '/auth/reset-password' && window.location.hash)
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      resolve(result);
    }
  });
}
