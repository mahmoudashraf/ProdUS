import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { postJson, putJson } from '../api';
import { errorMessageFromUnknown } from '../platformTheme';
import { useOwnerWorkspaceProductActions } from '../useOwnerWorkspaceProductActions';
import { useOwnerWorkspaceInteractionHandlers } from '../useOwnerWorkspaceInteractionHandlers';

jest.mock('../api', () => ({ postJson: jest.fn(), putJson: jest.fn() }));
const put = jest.mocked(putJson);
const post = jest.mocked(postJson);
const markup = '<html><body><h1>405 Not Allowed</h1>nginx</body></html>';
const service = { serviceModuleId: 'service', notes: 'Add this service' };
const draft = { id: 'cart', status: 'DRAFT', serviceItems: [], talentItems: [] };

function workspace(cart: object) {
  const client = new QueryClient();
  const form = { values: {}, handleSubmit: () => jest.fn(), setValue: jest.fn() };
  return renderHook(
    (productId: string) => {
      const selectedProduct = { id: productId, name: 'Demo' };
      const props = {
        cart, selectedProduct, productId, selectedProductId: productId, productList: [selectedProduct],
        setSelectedPackageId: jest.fn(), setProjectName: jest.fn(),
        productForm: form, requirementForm: form, setCartNotice: jest.fn(), setSelectedProductId: jest.fn(),
      };
      const actions = useOwnerWorkspaceProductActions(
        props as unknown as Parameters<typeof useOwnerWorkspaceProductActions>[0]
      );
      useOwnerWorkspaceInteractionHandlers({
        ...props, ...actions, updateFindingStatus: jest.fn(),
      } as unknown as Parameters<typeof useOwnerWorkspaceInteractionHandlers>[0]);
      return actions;
    },
    {
      initialProps: 'product',
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    }
  );
}

beforeEach(() => jest.resetAllMocks());

test('opening and switching products never writes to a plan or moves another product’s draft', async () => {
  const { result, rerender } = workspace({ ...draft, productProfile: { id: 'original' } });
  rerender('next');
  await act(async () => {
    await expect(result.current.addServiceToCart.mutateAsync(service)).rejects.toThrow('another product');
  });
  expect(put).not.toHaveBeenCalled();
  expect(post).not.toHaveBeenCalled();
});

test('an explicit service selection links a draft before posting, but navigation does not', async () => {
  const { result } = workspace(draft);
  expect(put).not.toHaveBeenCalled();
  put.mockResolvedValueOnce({ ...draft, productProfile: { id: 'product' } });
  await act(async () => { await result.current.addServiceToCart.mutateAsync(service); });
  expect(put).toHaveBeenCalledWith('/productization-cart/current', { productProfileId: 'product' });
  expect(post).toHaveBeenCalledWith('/productization-cart/services', service);
  expect(put.mock.invocationCallOrder[0]).toBeLessThan(post.mock.invocationCallOrder[0]!);
});

test('only a confirmed conversion returns the new workspace for the selected product', async () => {
  const { result } = workspace({ ...draft, productProfile: { id: 'product' } });
  const created = { packageInstance: { id: 'scope', productProfile: { id: 'product' } }, workspace: { id: 'new' } };
  post.mockResolvedValueOnce(created);
  expect(post).not.toHaveBeenCalled();
  await act(async () => { await expect(result.current.convertCart.mutateAsync()).resolves.toEqual(created); });
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith('/productization-cart/convert', { projectName: 'Demo product workspace' });
  expect(put).not.toHaveBeenCalled();
});

test('an unavailable write never adds talent to the wrong plan or displays proxy HTML', async () => {
  const { result } = workspace(draft);
  const failure = { response: { status: 405, data: markup } };
  put.mockRejectedValueOnce(failure);
  await act(async () => {
    await expect(result.current.addTalentToCart.mutateAsync({ itemType: 'TEAM', teamId: 'team' }))
      .rejects.toBe(failure);
  });
  expect(post).not.toHaveBeenCalled();
  expect(errorMessageFromUnknown(failure)).toBe('This action is not available here.');
});

test('HTML responses use a safe fallback while plain validation errors remain readable', () => {
  for (const data of [markup, { message: markup }, { errors: { title: [markup] } }]) {
    expect(errorMessageFromUnknown({ response: { data } }, 'Try again.')).toBe('Try again.');
  }
  expect(errorMessageFromUnknown(new Error(markup), 'Try again.')).toBe('Try again.');
  expect(errorMessageFromUnknown({ response: { data: { message: 'Choose a product.' } } }))
    .toBe('Choose a product.');
});
