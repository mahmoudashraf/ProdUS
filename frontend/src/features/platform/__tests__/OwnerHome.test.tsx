import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { getJson } from '../api';
import ProductReviewPaths from '../ProductReviewPaths';
import ProductizationLaunchpad from '../ProductizationLaunchpad';
import { hasDraft, pageNumber } from '../home/homeModel';
import { pendingWork } from '../journey/pendingWork';
import type { Journey } from '../journey/journey';
import type { ProductizationCart } from '../types';

const mockOwner = { id: 'founder', role: 'PRODUCT_OWNER' };
jest.mock('@/contexts/SupabaseAuthContext', () => ({
  SupabaseAuthContext: require('react').createContext({
    user: { id: 'founder', role: 'PRODUCT_OWNER' },
  }),
}));
jest.mock('../api', () => ({ getJson: jest.fn(), deleteJson: jest.fn() }));
jest.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: jest.fn() }),
}));

const studio = {
  id: 'studio',
  name: 'Studio Bookings',
  businessStage: 'PROTOTYPE',
  summary: 'A booking calendar.',
};
const flags = { enabled: true, help: true };
const empty = { id: null, flags, product: null, entries: [] };
const draft = {
  status: 'DRAFT',
  title: 'Product Plan',
  businessGoal: '',
  serviceItems: [],
  talentItems: [],
} as unknown as ProductizationCart;
const quotes = [
  {
    id: 'b1',
    state: 'quoted',
    quote: {
      scope: 'Buyer interview',
      currency: 'USD',
      total: 8000,
      valid: '2099-01-01',
      due: '2099-01-02',
    },
    brief: { offer: { name: 'Amira' } },
  },
];

function home(products: object[] = [], idea: object = empty, cart: object = draft) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  for (const key of ['packages', 'workspaces', 'requirements']) client.setQueryData([key], []);
  client.setQueryData(['products'], products);
  client.setQueryData(['productization-cart'], cart);
  client.setQueryData(['journey-capabilities', mockOwner.id], flags);
  client.setQueryData(['journey', mockOwner.id, ''], idea);
  const show = () =>
    render(
      <QueryClientProvider client={client}>
        <ProductizationLaunchpad />
      </QueryClientProvider>
    );
  return { show, client };
}
const href = (name: RegExp) => screen.getByRole('link', { name }).getAttribute('href');
beforeEach(() => {
  window.history.replaceState(null, '', '/dashboard');
  jest.mocked(getJson).mockReset();
});

it('offers two starts without assuming a project or counting an empty cart', () => {
  home().show();
  expect(screen.getAllByRole('link')[0]).toHaveTextContent('I have a product');
  expect(href(/I have an idea/)).toBe('/journey');
  expect(href(/I have a product/)).toBe('/products/new');
  expect(screen.queryByText(/Review draft plan|%|Open product/)).toBeNull();
});

const applied = {
  ...empty,
  id: 'journal',
  product: studio.id,
  entries: [
    { kind: 'goal', version: 1, data: { goal: 'Is checkout reliable?' } },
    {
      kind: 'apply',
      version: 2,
      data: {
        steps: [
          { ref: 'old', title: 'Already checked' },
          { ref: 'retry', title: 'Check for duplicate deposits' },
        ],
      },
    },
  ],
  outstanding: ['2:retry'],
} as unknown as Journey;

it('links Home to the pending task rather than opening the question or a completed task', () => {
  const { client, show } = home([studio]);
  client.setQueryData(['journey', mockOwner.id, studio.id], applied);
  client.setQueryData(['scanner-current-risks', studio.id], { groups: [] });
  show();
  expect(screen.getByText('To verify: Check for duplicate deposits')).toBeVisible();
  expect(href(/Verify work/)).toBe('/products/studio/journey?step=proof:2:retry&from=dashboard');
  expect(href(/Open product/)).toBe('/products/studio');
});

it('does not direct verification to an old goal, closed decision or unrecognized receipt', () => {
  expect(pendingWork({ ...applied, closed: true })).toBeUndefined();
  expect(pendingWork({ ...applied, outstanding: [] })).toBeUndefined();
  expect(pendingWork({ ...applied, outstanding: ['2:unknown'] })?.href).toBe(
    '/products/studio/journey?step=proof'
  );
  const goal = { ...applied.entries[0]!, version: 3 };
  expect(pendingWork({ ...applied, entries: [...applied.entries, goal] })?.title).not.toContain(
    'duplicate deposits'
  );
});

it('prioritizes an ongoing AI review and separates pending work from optional notes', () => {
  const { client } = home([studio]);
  client.setQueryData(['journey', mockOwner.id, studio.id], applied);
  client.setQueryData(['review-repositories', studio.id], { enabled: false });
  client.setQueryData(['review-options', studio.id], {
    recent: [
      { ref: 'old', started: true, archived: true, expiresAt: 0 },
      { ref: 'expired', started: true, expiresAt: 0 },
      {
        ref: 'current',
        started: true,
        expiresAt: Date.now() + 60000,
        reviewAreas: ['RELIABILITY'],
      },
    ],
  });
  render(
    <QueryClientProvider client={client}>
      <ProductReviewPaths productId={studio.id} enabled onViewProof={jest.fn()} />
    </QueryClientProvider>
  );
  expect(href(/Follow AI review/)).toBe(
    '/products/studio?tab=findings&view=review&report=current&origin=product'
  );
  expect(href(/Verify work/)).toBe('/products/studio/journey?step=proof:2:retry&from=product');
  expect(href(/Notes and decisions/)).toBe('/products/studio/journey');
  expect(screen.queryByText(/Already checked/)).toBeNull();
  expect(getJson).not.toHaveBeenCalled();
});
it('shows the real question alongside a named but unlinked draft', () => {
  home(
    [],
    { ...empty, id: 'idea', entries: [{ kind: 'goal', data: { goal: 'Who pays?' } }] },
    { ...draft, title: 'Price test' }
  ).show();
  expect(screen.getByRole('heading', { name: 'Who pays?' })).toBeTruthy();
  expect(href(/Continue my idea/)).toBe('/journey');
  expect(href(/Review draft plan/)).toBe('/owner/project-cart');
  expect(screen.getByText('Price test')).toBeTruthy();
  expect(
    hasDraft({
      ...draft,
      title: 'Studio Bookings Product Plan',
      productProfile: studio,
    } as ProductizationCart)
  ).toBe(false);
});
it('shows a next step and quote for the only product and routes directly back to Home', () => {
  const { client, show } = home([studio]);
  client.setQueryData(['journey', 'founder', studio.id], {
    ...empty,
    id: 'j',
    product: studio.id,
    entries: [{ kind: 'goal', data: { goal: 'Who would switch?' } }],
    next: 'Review the pilot',
    briefs: quotes,
  });
  show();
  expect(screen.getByRole('heading', { name: studio.name })).toBeTruthy();
  expect(screen.queryByText('Review the pilot')).toBeNull();
  expect(screen.getByText('Who would switch?')).toBeTruthy();
  expect(href(/Open product/)).toBe('/products/studio');
  expect(href(/Quote from Amira/)).toBe('/products/studio/journey?step=responses&from=dashboard');
});
it('never shows a decision that belongs to another product', () => {
  const { client, show } = home([studio]);
  client.setQueryData(['journey', 'founder', studio.id], {
    ...empty,
    id: 'j',
    product: 'wrong',
    next: 'Private',
    briefs: quotes,
  });
  show();
  expect(screen.getByText(studio.summary)).toBeTruthy();
  expect(screen.queryByText(/Amira|Private/)).toBeNull();
});
it('leads with blocked work and limits decision reads to the four previews', async () => {
  const other = Array.from({ length: 8 }, (_, i) => ({
    ...studio,
    name: 'Product ' + i,
    id: String(i),
  }));
  const { client, show } = home([...other, studio]);
  client.setQueryData(
    ['workspaces'],
    [{ name: 'Payments', status: 'BLOCKED', packageInstance: { productProfile: studio } }]
  );
  jest.mocked(getJson).mockResolvedValue(empty);
  show();
  expect(screen.getAllByRole('link')[1]?.getAttribute('href')).toBe('/products/studio');
  expect(screen.getByText('Blocked: Payments')).toBeTruthy();
  expect(href(/View all 9/)).toBe('/products');
  expect(screen.queryByText('Open product')).toBeNull();
  const urls = jest.mocked(getJson).mock.calls.map(([path]) => path);
  expect(urls.filter(p => p.startsWith('/journeys?'))).toHaveLength(4);
  expect(urls.filter(p => p.endsWith('/risks/current'))).toHaveLength(4);
  expect(urls).toHaveLength(8);
  expect(pageNumber('99', 9)).toBe(2);
});
it('keeps declined requests in Replies and shows actual feedback on Home', () => {
  const idea = {
    ...empty,
    id: 'idea',
    briefs: [
      { state: 'declined', id: 'old', brief: { question: 'Old request' } },
      {
        state: 'replied',
        id: 'new',
        feedback: { note: 'Ask the buyer' },
        brief: { question: 'Which customer?' },
      },
    ],
  };
  const view = home([], idea).show();
  expect(href(/Feedback from/)).toBe('/journey?step=responses&from=dashboard');
  expect(screen.queryByText('Old request')).toBeNull();
  view.unmount();
  window.history.replaceState(null, '', '/dashboard?focus=replies');
  home([], idea).show();
  expect(href(/Old request/)).toBe('/journey?step=responses&from=replies');
});
it('does not show a false first visit on a failed load and can recover', async () => {
  const { client, show } = home();
  client.removeQueries({ queryKey: ['products'] });
  jest.mocked(getJson).mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce([]);
  show();
  expect(await screen.findByText(/product list is unavailable/)).toBeTruthy();
  expect(screen.queryByText('I have an idea')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('I have an idea')).toBeTruthy();
});

it.each([false, true])(
  'keeps both review routes and offers recovery for missing code: %s',
  connected => {
    const { client } = home([studio]);
    client.setQueryData(['journey', 'founder', 'studio'], { ...empty, product: 'studio' });
    client.setQueryData(['review-options', 'studio'], { recent: [] });
    client.setQueryData(['review-repositories', 'studio'], {
      enabled: true,
      repositories: connected
        ? [{ provider: 'GITHUB', name: 'studio/bookings', branch: 'main' }]
        : [],
    });
    render(
      <QueryClientProvider client={client}>
        <ProductReviewPaths productId="studio" enabled onViewProof={jest.fn()} />
      </QueryClientProvider>
    );
    expect(screen.getAllByRole('heading')[0]).toHaveTextContent('Technical review');
    expect(href(connected ? /Open reviews/ : /Reconnect repository/)).toBe(
      '/products/studio?tab=findings' + (connected ? '' : '&view=review&connect=github')
    );
    if (!connected)
      expect(href(/Open saved reviews/)).toBe('/products/studio?tab=findings&view=review');
    expect(href(/Ask a business question/)).toBe('/products/studio/journey');
  }
);

it('leads with the current launch blocker but not a verified or accepted risk', async () => {
  const { show, client } = home([studio]);
  client.setQueryData(['journey', 'founder', studio.id], {
    ...empty,
    id: 'j',
    product: studio.id,
    entries: [{ kind: 'goal', data: { goal: 'Who will pay?' } }],
  });
  const risk = {
    id: 'r',
    severity: 'HIGH',
    currentState: 'NEW',
    title: 'Deposits time out',
    productProfileId: studio.id,
  };
  jest.mocked(getJson).mockResolvedValue({
    productProfileId: studio.id,
    groups: [
      {
        risks: [
          risk,
          { ...risk, id: 'old', currentState: 'FIXED_BY_LATEST_SCAN' },
          { ...risk, id: 'ok', currentState: 'ACCEPTED_RISK' },
        ],
      },
    ],
  });
  show();
  expect(await screen.findByText('Launch blocker: Deposits time out')).toBeVisible();
  expect(href(/Open product/)).toBe('/products/studio');
});

it('uses one scoped portfolio read and opens the exact blocker without downloading full reports', async () => {
  const { client, show } = home([studio]);
  client.setQueryData(['journey-capabilities', mockOwner.id], { ...flags, portfolio: true });
  client.setQueryData(['journey', mockOwner.id, studio.id], applied);
  jest
    .mocked(getJson)
    .mockResolvedValue([
      { product: studio.id, title: 'Slow booking', finding: 'urgent', blockers: 1 },
    ]);
  show();
  expect(await screen.findByText('Launch blocker: Slow booking')).toBeVisible();
  expect(href(/Review blocker/)).toContain('finding=urgent');
  expect(screen.queryByText('Verify work')).toBeNull();
  expect(jest.mocked(getJson).mock.calls.map(([url]) => url)).toEqual([
    '/scanner/portfolio?products=studio',
  ]);
});
