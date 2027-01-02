import { fireEvent, render, screen } from '@testing-library/react';

import ExpertLanding from '@/features/landing/ExpertLanding';
import Welcome from '@/features/landing/Welcome';
import useAuth from '@/hooks/useAuth';
import { callbackChoice, entryPath, rememberStart, startDestination } from '@/utils/founderStart';

jest.mock('@/hooks/useAuth', () => jest.fn());
jest.mock('@/config/authConfig', () => ({ authConfig: { shouldUseMockAuth: () => false } }));
const account = useAuth as jest.Mock;

afterEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState({}, '', '/');
});

test('visitors get one sign-in link and distinct paths; the example can be revisited', () => {
  account.mockReturnValue({ isLoggedIn: false });
  render(<Welcome />);
  const href = (name: string) => screen.getByRole('link', { name }).getAttribute('href');
  expect(href('Sign in')).toBe('/login');
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Check your code/);
  expect(screen.getAllByRole('link', { name: /I have/ })[0]).toHaveTextContent('I have a product');
  expect(href('I have an idea')).toBe(entryPath + '?start=idea');
  expect(href('I have a product')).toBe(entryPath + '?start=product');
  expect(href('For Experts')).toBe('/join-experts');
  fireEvent.click(screen.getByRole('button', { name: 'Idea example' }));
  fireEvent.click(screen.getByRole('button', { name: 'See what changed' }));
  expect(screen.getByText(/Fix duplicate bookings/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'First decision' }));
  expect(screen.getByText(/chasing a separate invoice/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Product example' }));
  expect(screen.getByText('property-booking-app')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'See scan results' }));
  expect(screen.getByText('2 for 1 room')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Meet the experts' }));
  expect(screen.getByText(/Lina · QA/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'See the retest' }));
  expect(screen.getByText('Retest passed: blocker cleared')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Compare with the original' }));
  expect(screen.getByText(/Hold launch/)).toBeVisible();
});

test('expert briefs and application guidance follow the specialty; only sign-in starts OAuth', () => {
  const signInWithOAuth = jest.fn().mockResolvedValue(undefined);
  account.mockReturnValue({ isLoggedIn: false, signInWithOAuth });
  render(<ExpertLanding />);
  expect(screen.getByRole('link', { name: 'For Owners' })).toHaveAttribute('href', '/');
  for (const [area, project] of [
    ['Product engineering', 'Booking app'],
    ['Security', 'Client portal'],
    ['Architecture', 'Online store'],
    ['DevOps', 'Scheduling platform'],
    ['Support', 'Subscription app'],
  ]) {
    const btn = screen.getByRole('button', { name: area });
    fireEvent.click(btn);
    expect(btn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(new RegExp(project + ' /'))).toBeVisible();
    expect(screen.getByText(area + ' · What to bring')).toBeVisible();
  }
  expect(screen.getByRole('link', { name: 'Apply as an expert' })).toHaveAttribute(
    'href',
    '#apply'
  );
  expect(signInWithOAuth).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in with LinkedIn' }));
  expect(signInWithOAuth).toHaveBeenCalledWith('linkedin_oidc');
  expect(sessionStorage.getItem('provider-sign-in')).toBeTruthy();
});

test('signed-in experts continue directly to the existing application', () => {
  account.mockReturnValue({ isLoggedIn: true });
  render(<ExpertLanding />);
  expect(screen.getByRole('link', { name: 'Continue to application' })).toHaveAttribute(
    'href',
    '/experts?view=apply'
  );
  expect(screen.queryByRole('button', { name: /LinkedIn/ })).toBeNull();
});

test.each([
  ['PRODUCT_OWNER', '/journey', '/products/new'],
  ['SPECIALIST', '/dashboard', '/dashboard'],
])('signed-in %s gets only permitted destinations', (role, idea, product) => {
  account.mockReturnValue({ isLoggedIn: true, user: { role } });
  render(<Welcome />);
  expect(screen.getByRole('link', { name: 'I have an idea' }).getAttribute('href')).toBe(idea);
  expect(screen.getByRole('link', { name: 'I have a product' }).getAttribute('href')).toBe(product);
  expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
});

test('checking a canceled callback does not lose the choice; an explicit email link takes precedence', () => {
  history.replaceState({}, '', '/login?start=product');
  rememberStart();
  history.replaceState({}, '', '/auth/callback#error=access_denied');
  expect(callbackChoice()).toBe('product');
  expect(callbackChoice()).toBe('product');
  history.replaceState({}, '', '/auth/callback?start=idea');
  expect(startDestination('PRODUCT_OWNER')).toBe('/journey');
  history.replaceState({}, '', '/auth/callback');
  expect(callbackChoice()).toBeNull();
});

test('stale and malformed sign-in choices are not used', () => {
  for (const value of [
    'bad',
    JSON.stringify({ choice: 'idea', until: 1 }),
    JSON.stringify({ choice: '__proto__', until: Date.now() + 1e4 }),
  ]) {
    sessionStorage.setItem('produs.start', value);
    expect(callbackChoice()).toBeNull();
  }
});
