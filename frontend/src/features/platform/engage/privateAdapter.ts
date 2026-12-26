import type { Session } from '@supabase/supabase-js';
import { jwtDecode } from 'jwt-decode';
import { privateEngageEnabled } from '@/config/demoCapabilities';
import { supabase } from '@/lib/supabase';

const base = '/api/engage';

export async function engage<T>(
  path: string,
  headers: Record<string, string>,
  body?: unknown
): Promise<T> {
  const response = await fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    credentials: 'include',
    cache: 'no-store',
    redirect: 'error',
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error('Private session unavailable');
  return (
    response.headers.get('content-type')?.includes('application/json')
      ? await response.json()
      : undefined
  ) as T;
}

type Bootstrap = {
  productId?: string;
  schemaVersion: string;
  chatBaseUrl: string;
  fetchCredentials: string;
  defaultHeaders: { 'X-CSRF-Token': string };
  features: { specialistConversations: boolean };
  routes: { conversationMessageUrlTemplate: string };
};

// UI lifetime only. The server independently authenticates the token and pins the login.
function loginKey(token?: string) {
  if (!token) return null;
  try {
    const { sub, session_id } = jwtDecode<{ sub?: string; session_id?: string }>(token);
    return sub && session_id ? JSON.stringify([sub, session_id]) : null;
  } catch {
    return null;
  }
}

async function privateAdapter() {
  if (!privateEngageEnabled()) throw new Error('Private session unavailable');
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  const login = loginKey(token);
  if (!login) throw new Error('Sign in required');
  await engage('/session', { Authorization: 'Bearer ' + token }, {});
  const config = await engage<Bootstrap>('/bootstrap', {}, {});
  if (
    config.schemaVersion !== 'loomai-workspace-private-adapter-v1' ||
    config.chatBaseUrl !== location.origin ||
    config.fetchCredentials !== 'include' ||
    config.features.specialistConversations !== true ||
    config.routes.conversationMessageUrlTemplate !==
      base + '/conversations/{conversationId}/messages' ||
    !config.defaultHeaders['X-CSRF-Token']
  )
    throw new Error('Private session unavailable');
  return { login, product: config.productId, headers: { 'X-CSRF-Token': config.defaultHeaders['X-CSRF-Token'] } };
}

export function watchPrivateAdapter(
  ready: (headers: Record<string, string>, product?: string) => void,
  close: () => void
) {
  let active = true;
  let login: string | undefined;
  const stop = () => {
    if (active) close();
    active = false;
  };
  // Returning from the approval tab can emit SIGNED_IN again for the same session.
  const { data } = supabase.auth.onAuthStateChange((event: string, session: Session | null) => {
    if (!active) return;
    const next = loginKey(session?.access_token);
    if (!next || event === 'SIGNED_OUT' || event === 'USER_UPDATED' || (login && login !== next)) {
      stop();
      return;
    }
    login = next;
  });
  void privateAdapter()
    .then(adapter => {
      if (!active) return;
      if (login && adapter.login !== login) return stop();
      login = adapter.login;
      if (adapter.product) ready(adapter.headers, adapter.product);
      else ready(adapter.headers);
    })
    .catch(stop);
  return () => {
    active = false;
    data.subscription.unsubscribe();
  };
}

export async function endEngageSession() {
  const config = await engage<Bootstrap>('/bootstrap', {}, {});
  await engage('/logout', { 'X-CSRF-Token': config.defaultHeaders['X-CSRF-Token'] }, {});
}
