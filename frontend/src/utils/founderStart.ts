import { DASHBOARD_PATH } from '@/config';

export const inviteOnly = process.env.NEXT_PUBLIC_INVITE_ONLY === 'true';

function policyLink(raw?: string) {
  if (!raw) return '';
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}
export const termsUrl = policyLink(process.env.NEXT_PUBLIC_TERMS_URL);
export const privacyUrl = policyLink(process.env.NEXT_PUBLIC_PRIVACY_URL);

export const registrationOpen = !inviteOnly && Boolean(termsUrl && privacyUrl);
export const entryPath = registrationOpen ? '/register' : '/login';

const paths = {
  idea: '/journey',
  product: '/products/new',
  services: '/catalog',
  teams: '/teams',
  experts: '/solo-experts',
};
const labels = {
  idea: 'Your private idea',
  product: 'Add your product',
  services: 'Browse services',
  teams: 'Meet teams',
  experts: 'Find an expert',
};
const key = 'produs.start';

export function startChoice(search: string) {
  const choice = new URLSearchParams(search).get('start');
  return choice && Object.hasOwn(paths, choice) ? (choice as keyof typeof paths) : null;
}
export function startHint(search: string) {
  const choice = startChoice(search);
  return { suffix: choice ? '?start=' + choice : '', label: choice ? labels[choice] : '' };
}
export function rememberStart() {
  const choice = startChoice(window.location.search);
  try {
    // Starting a regular sign-in supersedes any abandoned expert application.
    sessionStorage.removeItem('provider-sign-in');
    if (choice) sessionStorage.setItem(key, JSON.stringify({ choice, until: Date.now() + 900000 }));
    else sessionStorage.removeItem(key);
  } catch {
    /* Sign-in still works without storage. */
  }
}

export function callbackChoice() {
  const direct = startChoice(window.location.search);
  if (direct) return direct;
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (
      saved?.until > Date.now() &&
      typeof saved.choice === 'string' &&
      Object.hasOwn(paths, saved.choice)
    ) {
      return saved.choice as keyof typeof paths;
    }
  } catch {
    // Private browsing can disable storage.
  }
  return null;
}

export function startDestination(role?: string) {
  const choice =
    window.location.pathname === '/auth/callback'
      ? callbackChoice()
      : startChoice(window.location.search);
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Direct links work without storage.
  }
  return role === 'PRODUCT_OWNER' && choice ? paths[choice] : DASHBOARD_PATH;
}
