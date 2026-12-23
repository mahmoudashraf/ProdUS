import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { getJson, postJson } from '../api';
import ConnectRepository from '../onboarding/ConnectRepository';
import { finishGitHub, githubTarget, reviewUrl } from '../review/githubAuthorization';
import { buildProductCreationActionPayload } from '../productOnboardingAiPayloads';
import type { AiAssistedProductAnalysisResponse, ServiceModuleRecommendation } from '../types';

jest.mock('../api', () => ({ getJson: jest.fn(), postJson: jest.fn() }));
const post = jest.mocked(postJson);
const get = jest.mocked(getJson);
const renderStep = (returned = '') => {
  const done = jest.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConnectRepository returned={returned} from="idea" onVerified={done} />
    </QueryClientProvider>
  );
  return done;
};
beforeEach(() => {
  sessionStorage.clear();
  post.mockReset();
  get.mockReset();
});

it('requires permission for the exact public link and only verifies on submit', async () => {
  const done = renderStep();
  const check = screen.getByRole('button', { name: 'Check repository' });
  const url = screen.getByLabelText('Repository URL');
  fireEvent.change(url, { target: { value: 'https://github.com/studio/one' } });
  expect(check).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.change(url, { target: { value: 'https://github.com/studio/two' } });
  expect(check).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox'));
  expect(post).not.toHaveBeenCalled();
  post
    .mockResolvedValueOnce({ id: 's', privateEnabled: true })
    .mockResolvedValueOnce({ verification: 'ok' });
  fireEvent.click(check);
  await waitFor(() => expect(done.mock.calls[0]?.[0]).toEqual({ verification: 'ok' }));
  expect(post).toHaveBeenNthCalledWith(2, '/products/setup/verify', {
    productId: 's',
    authorized: true,
    url: 'https://github.com/studio/two',
  });
  expect(post).toHaveBeenCalledTimes(2);
});

it('keeps connection errors recoverable without creating a profile', async () => {
  const done = renderStep();
  post
    .mockResolvedValueOnce({ id: 's', privateEnabled: true })
    .mockRejectedValueOnce(new Error('Unavailable'));
  fireEvent.change(screen.getByLabelText('Repository URL'), {
    target: { value: 'https://github.com/studio/two' },
  });
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Check repository' }));
  expect(await screen.findByText(/No product was created/)).toBeVisible();
  expect(done).not.toHaveBeenCalled();
});

it('uses the setup endpoint for a private repository and returns to the originating idea', async () => {
  const scope = 'setup:abc:idea';
  expect(githubTarget(scope)).toMatchObject({ id: 'abc', path: '/products/setup/github' });
  expect(reviewUrl(scope)).toBe('/products/new?setup=abc&from=idea');
  get.mockResolvedValue({
    enabled: true,
    login: 'demo',
    repositories: ['studio/bookings'],
    installUrl: 'https://github.com/apps/demo',
    reconnect: false,
  });
  const done = renderStep('abc');
  const field = await screen.findByRole('combobox', { name: 'Private repository' });
  fireEvent.mouseDown(field);
  fireEvent.click(await screen.findByRole('option', { name: 'studio/bookings' }));
  fireEvent.click(screen.getByRole('checkbox'));
  post.mockResolvedValue({ verification: 'ok' });
  fireEvent.click(screen.getByRole('button', { name: 'Check repository' }));
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(post).toHaveBeenCalledWith('/products/setup/verify', {
    productId: 'abc',
    url: 'https://github.com/studio/bookings',
    privateAccess: true,
    authorized: true,
  });
});
it('does not link on cancelled GitHub sign-in', async () => {
  const returnTo = jest.fn();
  sessionStorage.setItem(
    'produs:github:pending',
    JSON.stringify({
      productId: 'setup:abc:idea',
      state: 'one',
      verifier: 'test',
      expires: Date.now() + 5000,
    })
  );
  await expect(
    finishGitHub(new URLSearchParams('state=one&error=access_denied'), returnTo)
  ).rejects.toThrow();
  expect(returnTo).toHaveBeenCalledWith('setup:abc:idea');
  expect(post).not.toHaveBeenCalled();
});
it('keeps the selected repository and honors opting out of every suggested service', () => {
  const suggestion = { moduleCode: 'demo', accepted: true } as ServiceModuleRecommendation;
  const payload = buildProductCreationActionPayload({
    aiAnalysis: {
      intent: { id: 'x' },
      analysis: { repositoryUrl: 'https://github.com/not/selected' },
    } as AiAssistedProductAnalysisResponse,
    profile: {
      repositoryUrl: 'https://github.com/studio/bookings',
      name: 'Bookings',
      businessStage: 'PROTOTYPE',
      summary: 'Booking',
      techStack: '',
      productUrl: '',
      riskProfile: '',
    },
    selectedServiceCodes: [],
    reviewedServiceRecommendations: [suggestion],
  });
  expect(payload.repositoryUrl).toBe('https://github.com/studio/bookings');
  expect(payload.recommendedServiceModules).toMatchObject([{ accepted: false }]);
});
