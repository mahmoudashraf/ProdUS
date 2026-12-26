import { postJson } from '../api';

import { repositoriesPath } from './reviewModel';

export const githubPath = repositoriesPath + '/github';
export const setupPath = '/products/setup';
export function githubTarget(id: string) {
  const [prefix, setupId, from] = id.split(':');
  if (prefix === 'setup' && setupId) {
    const params = new URLSearchParams({ setup: setupId });
    if (from === 'idea' || from === 'service-catalog') params.set('from', from);
    return { path: setupPath + '/github', id: setupId, destination: '/products/new?' + params };
  }
  return {
    path: githubPath,
    id,
    destination: '/products/' + encodeURIComponent(id) + '?tab=findings&view=review',
  };
}
const pending = 'produs:github:pending';
const returned = 'produs:github:connected';
type Attempt = { productId: string; verifier: string; state: string; expires: number };

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...Array.from(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function authorize(productId: string) {
  const verifier = encode(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = encode(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  );
  const github = githubTarget(productId);
  const body = { productId: github.id, challenge };
  const { url, state } = await postJson<{ url: string; state: string }, typeof body>(
    github.path + '/start',
    body
  );
  const target = new URL(url);
  if (
    target.origin !== 'https://github.com' ||
    target.pathname !== '/login/oauth/authorize' ||
    !state ||
    target.searchParams.get('state') !== state
  )
    throw new Error('Invalid GitHub redirect');
  const attempt: Attempt = { productId, verifier, state, expires: Date.now() + 600000 };
  sessionStorage.setItem(pending, JSON.stringify(attempt));
  window.location.assign(target.href);
}

export function consumeReturn(productId: string) {
  if (sessionStorage.getItem(returned) !== productId) return false;
  sessionStorage.removeItem(returned);
  return true;
}

export function reviewUrl(productId: string) {
  return githubTarget(productId).destination;
}

export async function finishGitHub(params: URLSearchParams, onProduct: (id: string) => void) {
  const attempt: Attempt | null = JSON.parse(sessionStorage.getItem(pending) || 'null');
  if (!attempt || attempt.state !== params.get('state') || !attempt.productId || !attempt.verifier)
    throw new Error('Missing request');
  sessionStorage.removeItem(pending);
  const { productId, verifier, state } = attempt;
  onProduct(productId);
  const code = params.get('code');
  if (params.has('error') || !code || attempt.expires < Date.now())
    throw new Error('Incomplete authorization');
  const github = githubTarget(productId);
  const body = { productId: github.id, verifier, state, code };
  await postJson<void, typeof body>(github.path + '/finish', body);
  if (github.path === githubPath) sessionStorage.setItem(returned, productId);
  window.location.replace(reviewUrl(productId));
}
