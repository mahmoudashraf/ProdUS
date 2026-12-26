import { act, render, screen } from '@testing-library/react';
import EngagePage from '@/app/engage/page';
import { watchPrivateAdapter } from '../engage/privateAdapter';

jest.mock('../engage/privateAdapter', () => ({ watchPrivateAdapter: jest.fn() }));
jest.mock('next/script', () => ({
  __esModule: true,
  default: ({ onReady }: { onReady: () => void }) => (
    <button onClick={onReady}>Widget ready</button>
  ),
}));

it('opens the product conversation without commerce defaults or an automatic send', () => {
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
    act(() => onReady({ 'X-CSRF-Token': 'fixture' }, 'demo'));
    expect(screen.getByText('Open product findings')).toHaveAttribute('href','/products/demo?tab=findings&view=risks');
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
