import { postJson } from '../api';
import { repositoriesPath } from './reviewModel';

export const githubPath = repositoriesPath + '/github';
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
  const body = { productId, challenge };
  const { url, state } = await postJson<{ url: string; state: string }, typeof body>(
    githubPath + '/start',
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
  return '/products/' + encodeURIComponent(productId) + '?tab=findings&view=review';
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
  const body = { productId, verifier, state, code };
  await postJson<void, typeof body>(githubPath + '/finish', body);
  sessionStorage.setItem(returned, productId);
  window.location.replace(reviewUrl(productId));
}
