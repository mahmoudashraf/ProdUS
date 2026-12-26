import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { postJson } from '../api';
import OwnerReportImport from '../technical/OwnerReportImport';
import { reviewsFor } from '../technical/reviews';

jest.mock('../api', () => ({ postJson: jest.fn() }));
const post = jest.mocked(postJson);
const product = { id: 'test-owner-product', name: 'Test product' };
const receipt = { productId: product.id, count: 1, sample: ['Update dependency'], existing: false };

beforeEach(() => {
  post.mockReset();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <OwnerReportImport product={product} />
    </QueryClientProvider>
  );
  fireEvent.change(screen.getByLabelText('Or paste report contents'), {
    target: { value: 'report' },
  });
});

test('previews before saving and opens the persisted report', async () => {
  post.mockResolvedValueOnce(receipt).mockResolvedValueOnce({ ...receipt, runId: 'run' });
  fireEvent.click(screen.getByText('Preview findings'));
  expect(await screen.findByText('Update dependency')).toBeInTheDocument();
  const body = { productId: product.id, artifactPayload: 'report', provider: 'SARIF' };
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith('/scanner/imports/report', { ...body, confirm: false });
  fireEvent.click(screen.getByText('Save findings'));
  expect(await screen.findByText('Open report')).toHaveAttribute(
    'href',
    reviewsFor(product.id).run('run')
  );
  expect(post).toHaveBeenLastCalledWith('/scanner/imports/report', { ...body, confirm: true });
  expect(screen.queryByText('Save findings')).not.toBeInTheDocument();
});

test('does not offer a second save of the same report', async () => {
  post.mockResolvedValueOnce({ ...receipt, runId: 'existing', existing: true });
  fireEvent.click(screen.getByText('Preview findings'));
  expect(await screen.findByText('Report already saved')).toBeInTheDocument();
  expect(screen.queryByText('Save findings')).not.toBeInTheDocument();
});

test('refuses a preview for another product', async () => {
  post.mockResolvedValueOnce({ ...receipt, productId: 'another' });
  fireEvent.click(screen.getByText('Preview findings'));
  expect(await screen.findByText(/Nothing was saved/)).toBeInTheDocument();
  expect(screen.queryByText('Save findings')).not.toBeInTheDocument();
});

test('does not assume completion or retry after a network error', async () => {
  post.mockResolvedValueOnce(receipt).mockRejectedValueOnce(Error('offline'));
  fireEvent.click(screen.getByText('Preview findings'));
  fireEvent.click(await screen.findByText('Save findings'));
  expect(await screen.findByText(/Save not confirmed/)).toBeInTheDocument();
  expect(post).toHaveBeenCalledTimes(2);
  expect(screen.queryByText('Report imported')).not.toBeInTheDocument();
});
