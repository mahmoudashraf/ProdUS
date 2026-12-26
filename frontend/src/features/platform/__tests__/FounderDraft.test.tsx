import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { deleteJson, putJson } from '../api';
import ProductizationLaunchpad from '../ProductizationLaunchpad';

jest.mock('../api', () => ({ getJson: jest.fn(), deleteJson: jest.fn(), putJson: jest.fn() }));
jest.mock('../journey/JourneyEntry', () => () => null);
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  useSearchParams: () => new URLSearchParams('clearSelectedProduct=1'),
  usePathname: () => '/dashboard',
}));

it('returning Home clears navigation only and keeps the draft with its original product', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const product = { id: 'product-one', name: 'Studio' };
  for (const list of ['packages', 'workspaces', 'requirements']) client.setQueryData([list], []);
  client.setQueryData(['products'], [product, { id: 'two', name: 'Another product' }]);
  client.setQueryData(['productization-cart'], {
    status: 'DRAFT',
    productProfile: product,
    businessGoal: 'Keep this goal',
    serviceItems: [],
    talentItems: [],
  });
  render(
    <QueryClientProvider client={client}>
      <ProductizationLaunchpad />
    </QueryClientProvider>
  );
  expect(await screen.findByText('Keep this goal')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Review draft plan' }).getAttribute('href')).toBe(
    '/products/product-one?tab=services&view=plan'
  );
  expect(putJson).not.toHaveBeenCalled();
  expect(deleteJson).not.toHaveBeenCalled();
});
