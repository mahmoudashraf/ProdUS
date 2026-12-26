import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { getJson, postJson } from '../../api';
import RepositoryDialog from '../RepositoryDialog';
import { finishGitHub, githubPath, consumeReturn } from '../githubAuthorization';

jest.mock('../../api', () => ({ getJson: jest.fn(), postJson: jest.fn() }));
const get = jest.mocked(getJson);
const post = jest.mocked(postJson);
const state = {
  enabled: true,
  login: 'demo',
  repositories: ['example/shop'],
  reconnect: false,
  installUrl: 'https://github.com/apps/example/installations/new',
};

function open() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RepositoryDialog
        selfService
        returned
        productId="product"
        refresh={null}
        privateRepositories={[]}
        onConnected={jest.fn()}
        onClose={jest.fn()}
      />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  sessionStorage.clear();
  get.mockReset();
  post.mockReset();
});

test('private access works without a pre-provisioned grant or a review', async () => {
  get.mockResolvedValue({ ...state, login: null, repositories: [] });
  open();
  expect(await screen.findByRole('button', { name: 'Authorize GitHub' })).toBeVisible();
  expect(screen.queryByText('Connect')).toBeNull();
  expect(post).not.toHaveBeenCalled();
});

test('return from installing grants allows an explicit private choice and separate connection', async () => {
  get.mockResolvedValueOnce({ ...state, repositories: [] }).mockResolvedValue(state);
  post.mockResolvedValue({});
  open();
  expect(
    await screen.findByRole('link', { name: 'Choose repositories on GitHub' })
  ).toHaveAttribute('href', state.installUrl);
  fireEvent.click(screen.getByText('Refresh list'));
  const field = await screen.findByRole('combobox', { name: 'Private repository' });
  fireEvent.mouseDown(field);
  fireEvent.click(await screen.findByRole('option', { name: 'example/shop' }));
  const submit = screen.getByRole('button', { name: 'Connect' });
  expect(submit).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: /permission to connect/ }));
  fireEvent.click(submit);
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  expect(post).toHaveBeenCalledWith('/scanner/reviews/repositories', {
    productId: 'product',
    url: 'https://github.com/example/shop',
    privateAccess: true,
    authorized: true,
  });
  expect(post).toHaveBeenCalledTimes(1);
});

test('disconnect needs confirmation and rechecks access', async () => {
  get.mockResolvedValueOnce(state).mockResolvedValue({ ...state, login: null, repositories: [] });
  post.mockResolvedValue({ revoked: true });
  open();
  fireEvent.click(await screen.findByText('Disconnect GitHub'));
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Confirm disconnect'));
  expect(await screen.findByText('GitHub disconnected.')).toBeVisible();
  expect(post).toHaveBeenCalledWith(githubPath + '/disconnect', { productId: 'product' });
  expect(screen.queryByText('@demo')).toBeNull();
});

test('callback rejects wrong state, cancellation, expiry and replay before sending a code', async () => {
  const attempt = {
    productId: 'product',
    state: 'one',
    verifier: 'proof',
    expires: Date.now() + 60000,
  };
  const pending = 'produs:github:pending';
  sessionStorage.setItem(pending, JSON.stringify(attempt));
  const finish = (query: string) => finishGitHub(new URLSearchParams(query), jest.fn());
  await expect(finish('state=two&code=wrong')).rejects.toThrow();
  await expect(finish('state=one&error=access_denied')).rejects.toThrow();
  await expect(finish('state=one&code=replay')).rejects.toThrow();
  sessionStorage.setItem(pending, JSON.stringify({ ...attempt, expires: 0 }));
  await expect(finish('state=one&code=late')).rejects.toThrow();
  expect(post).not.toHaveBeenCalled();
  expect(consumeReturn('product')).toBe(false);
});
