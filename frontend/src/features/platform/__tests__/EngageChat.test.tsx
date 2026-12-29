import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

const linked = {
  productName: 'Booking',
  active: false,
  canStart: true,
  repositoryChat: true,
  turns: [],
};
const headers = { 'X-CSRF-Token': 'session' };
const room = { conversationId: 'room' };
const accepted = { ...room, workId: 'work', goal: { state: 'ACTIVE', requestRevision: 1 } };
function connected() {
  jest.mocked(watchPrivateAdapter).mockImplementation(ready => {
    ready(headers, 'product');
    return jest.fn();
  });
  Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: () => 'client-key' });
  return jest.mocked(engage).mockReset();
}

it('sends only a question once and restores the saved answer without asking for approval', async () => {
  const query = 'My app is slow. Can you check the SQL queries?';
  const answer = 'Reviewed the connected repository.';
  const api = connected()
    .mockResolvedValueOnce(linked)
    .mockResolvedValueOnce(room)
    .mockResolvedValueOnce({
      ...accepted,
      goal: { state: 'COMPLETE', terminal: true, reviewedByManager: true, answer },
    })
    .mockResolvedValueOnce({
      ...linked,
      turns: [{ question: query, answer, askedAt: '2026-01-02', answeredAt: '2026-01-03' }],
    });
  render(<EngagePage />);
  const input = await screen.findByLabelText('Ask ProdUS AI');
  await waitFor(() => expect(input).toBeEnabled());
  expect(api).toHaveBeenCalledTimes(2);
  expect(screen.queryByText('Widget ready')).not.toBeInTheDocument();
  expect(screen.queryByText(/approv/i)).not.toBeInTheDocument();
  fireEvent.change(input, { target: { value: query } });
  const send = screen.getByRole('button', { name: 'Send' });
  fireEvent.click(send);
  fireEvent.click(send);
  expect(await screen.findByText(answer)).toBeVisible();
  expect(api).toHaveBeenNthCalledWith(
    3,
    '/conversations/room/messages',
    { ...headers, 'Idempotency-Key': 'client-key' },
    { query }
  );
  expect(api).toHaveBeenCalledTimes(4);
  expect(api).toHaveBeenLastCalledWith('/history', headers);
});

it('restores paused work and sends a clarification as a control, never a new review', async () => {
  const api = connected()
    .mockResolvedValueOnce({ ...linked, active: true })
    .mockResolvedValueOnce({ ...room, workId: 'work' })
    .mockResolvedValueOnce({
      ...accepted,
      goal: {
        state: 'PAUSED',
        requestRevision: 3,
        canResume: true,
        questions: ['Which screen?'],
        nextAction: 'ANSWER_AND_RESUME',
      },
    })
    .mockResolvedValueOnce(accepted);
  render(<EngagePage />);
  expect(await screen.findByText('Which screen?')).toBeVisible();
  expect(screen.getByText('Cancel request')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Your reply'), { target: { value: 'Bookings' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  expect(await screen.findByText('Working on your question...')).toBeVisible();
  expect(api).toHaveBeenLastCalledWith(
    '/conversations/room/work/work/control',
    { ...headers, 'Idempotency-Key': 'client-key' },
    { command: 'RESUME', requestRevision: 3, directive: { query: 'Bookings' } }
  );
  expect(api).toHaveBeenCalledTimes(4);
});

it('distinguishes a stopped review from a running parent without another send', async () => {
  const api = connected()
    .mockResolvedValueOnce({ ...linked, active: true })
    .mockResolvedValueOnce({ ...room, workId: 'work' })
    .mockResolvedValueOnce({
      ...accepted,
      reviewStopped: true,
      goal: { state: 'RUNNING', assignments: [{ execution: 'EXTERNAL', state: 'ACTIVE' }] },
    });
  render(<EngagePage />);
  expect(await screen.findByText(/review stopped.*chat to close/i)).toBeVisible();
  expect(screen.queryByText(/reviewing the repository/i)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Send' })).not.toBeInTheDocument();
  expect(api).toHaveBeenCalledTimes(3);
});

it('does not retry a send with an unknown result', async () => {
  const api = connected()
    .mockResolvedValueOnce(linked)
    .mockResolvedValueOnce(room)
    .mockRejectedValueOnce(new Error());
  render(<EngagePage />);
  const input = await screen.findByLabelText('Ask ProdUS AI');
  await waitFor(() => expect(input).toBeEnabled());
  fireEvent.change(input, { target: { value: 'Check the queries' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not confirm');
  expect(screen.queryByRole('button', { name: 'Send' })).not.toBeInTheDocument();
  expect(api).toHaveBeenCalledTimes(3);
});
