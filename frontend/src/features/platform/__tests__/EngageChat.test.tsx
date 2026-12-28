import { act, render, screen } from '@testing-library/react';
import EngagePage from '@/app/engage/page';
import { engage, watchPrivateAdapter } from '../engage/privateAdapter';

jest.mock('../engage/privateAdapter', () => ({
  engage: jest.fn(),
  watchPrivateAdapter: jest.fn(),
}));
jest.mock('next/script', () => ({
  __esModule: true,
  default: ({ onReady }: { onReady: () => void }) => (
    <button onClick={onReady}>Widget ready</button>
  ),
}));

it('opens the product conversation without commerce defaults or an automatic send', async () => {
  jest.mocked(engage).mockResolvedValueOnce({ active: false, canStart: true, turns: [] });
  let onReady!: Parameters<typeof watchPrivateAdapter>[0];
  let onClose!: Parameters<typeof watchPrivateAdapter>[1];
  const unsubscribe = jest.fn();
  jest.mocked(watchPrivateAdapter).mockImplementation((ready, close) => {
    onReady = ready;
    onClose = close;
    return unsubscribe;
  });
  const previous = window.MaxMode;
  const widget = { init: jest.fn(), open: jest.fn(), destroy: jest.fn(), sendMessage: jest.fn() };
  window.MaxMode = widget;
  try {
    const { unmount } = render(<EngagePage />);
    expect(screen.queryByText('Widget ready')).not.toBeInTheDocument();
    await act(async () => onReady({ 'X-CSRF-Token': 'fixture' }, 'demo'));
    expect(screen.getByText('Open product findings')).toHaveAttribute(
      'href',
      '/products/demo?tab=findings&view=risks'
    );
    act(() => screen.getByText('Widget ready').click());
    expect(widget.init).toHaveBeenCalledWith(
      expect.objectContaining({
        integrationMode: 'backend-mediated-private-runtime',
        apiConfig: expect.objectContaining({ specialistConversations: true }),
        host: expect.objectContaining({
          assistantLabel: 'ProdUS AI',
          welcomeMessage: expect.stringMatching(/repository review needs your approval/i),
        }),
        features: expect.objectContaining({ cart: false, quickActions: false }),
      })
    );
    expect(widget.open).toHaveBeenCalledTimes(1);
    expect(widget.sendMessage).not.toHaveBeenCalled();
    act(() => onClose());
    expect(screen.queryByText('Open product findings')).not.toBeInTheDocument();
    expect(widget.destroy).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toHaveTextContent('unavailable');
    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  } finally {
    window.MaxMode = previous;
  }
});

it('restores the reviewed exchange on each visit and clears it on logout without loading a sender', async () => {
  const headers = { 'X-CSRF-Token': 'fixture' };
  let end!: () => void;
  jest.mocked(watchPrivateAdapter).mockImplementation((ready, close) => {
    end = close;
    ready(headers, 'demo');
    return jest.fn();
  });
  jest
    .mocked(engage)
    .mockClear()
    .mockResolvedValue({
      active: false,
      canStart: false,
      productName: 'Booking',
      turns: [
        {
          question: 'Check this list',
          answer: 'Reviewed <b>source</b>.',
          askedAt: '2026-01-03T00:01:00Z',
          answeredAt: '2026-01-03T00:02:00Z',
        },
      ],
    });
  for (const visit of [1, 2]) {
    const view = render(<EngagePage />);
    expect(await screen.findByText('Reviewed <b>source</b>.')).toBeInTheDocument();
    expect(screen.getByText('Check this list')).toBeVisible();
    expect(screen.queryByText('Widget ready')).not.toBeInTheDocument();
    expect(engage).toHaveBeenCalledTimes(visit);
    expect(engage).toHaveBeenLastCalledWith('/history', headers);
    act(() => end());
    expect(screen.queryByText('Check this list')).not.toBeInTheDocument();
    view.unmount();
  }
});

it('distinguishes history unavailability from a new conversation', async () => {
  jest.mocked(watchPrivateAdapter).mockImplementation(ready => {
    ready({}, 'demo');
    return jest.fn();
  });
  jest.mocked(engage).mockRejectedValueOnce(new Error());
  render(<EngagePage />);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Could not load the saved conversation'
  );
  expect(screen.queryByText('Widget ready')).not.toBeInTheDocument();
});
