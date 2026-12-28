import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ReviewApproval from '@/app/engage/review/[conversationId]/page';
import { engage, watchPrivateAdapter } from '../engage/privateAdapter';

jest.mock('next/navigation', () => ({ useParams: () => ({ conversationId: 'room' }) }));
jest.mock('../engage/privateAdapter', () => ({
  engage: jest.fn(),
  watchPrivateAdapter: jest.fn(),
}));

const send = jest.mocked(engage);
const path = '/conversations/room/specialist-approvals';
const headers = { 'X-CSRF-Token': 'fixture' };

beforeEach(() => {
  send.mockReset();
  jest.mocked(watchPrivateAdapter).mockImplementation(ready => {
    ready(headers);
    return jest.fn();
  });
  send.mockResolvedValueOnce({
    decisionId: 'intent',
    query: 'Will bookings survive?',
    revision: 'a'.repeat(40),
    repository: 'acme/booking',
    specialist: 'repository-review',
    expiresAt: Date.now() + 300000,
    maxAreas: 2,
    perTurn: 100000,
    skills: [
      {
        area: 'SK_LIB_PERFORMANCE',
        name: 'Performance',
        category: 'Operations',
        description: 'Load',
        digest: 'p',
      },
      {
        area: 'SK_LIB_RELIABILITY',
        name: 'Reliability',
        category: 'Operations',
        description: 'Retry',
        digest: 'r',
      },
    ],
  });
});

it('requires fresh consent for each scope change and does not send a message on approval', async () => {
  render(<ReviewApproval />);
  const button = await screen.findByRole('button', { name: 'Approve for this message' });
  expect(button).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: /Reliability/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: /I approve/ }));
  expect(button).toBeEnabled();
  fireEvent.click(screen.getByRole('checkbox', { name: /Performance/ }));
  expect(button).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: /I approve/ }));
  send.mockResolvedValueOnce({ state: 'APPROVED' });
  fireEvent.click(button);
  await screen.findByText(/Return to your conversation/);
  expect(send).toHaveBeenCalledTimes(2);
  expect(send).toHaveBeenLastCalledWith(path + '/decision', headers, {
    approve: true,
    retainFindings: true,
    decisionId: 'intent',
    revision: 'a'.repeat(40),
    repository: 'acme/booking',
    specialist: 'repository-review',
    reservationMicros: 300000,
    areas: ['SK_LIB_RELIABILITY', 'SK_LIB_PERFORMANCE'],
    digests: { SK_LIB_RELIABILITY: 'r', SK_LIB_PERFORMANCE: 'p' },
  });
});

it('discloses private access and approves only the pinned profile and one message', async () => {
  send.mockReset().mockResolvedValueOnce({
    decisionId: 'intent', query: 'Review this', repository: 'acme/booking', revision: 'a'.repeat(40),
    privateRepository: true,
    specialist: 'repository-review', expiresAt: Date.now() + 300000, maxAreas: 1, perTurn: 300000,
    decisionProfile: { pin: 'approved-pin', profile: { id: 'adaptive.v2' }, maxFollowUps: 1, maxSteers: 6, deadlineSeconds: 600 },
    skills: [{ area: 'SK_LIB_PERFORMANCE', name: 'Performance', category: 'Performance',
      description: 'Load', digest: 'p' }],
  }).mockResolvedValueOnce({ state: 'APPROVED' });
  render(<ReviewApproval />);
  fireEvent.click(await screen.findByRole('checkbox', { name: /Performance/ }));
  expect(screen.getByText(/1 optional follow-up.*discover findings.*0.90/)).toBeVisible();
  expect(screen.getByText('Review runs for up to 10 minutes after it starts.')).toBeVisible();
  expect(screen.getByText('Private GitHub repository')).toBeVisible();
  expect(screen.getByText(/recheck read-only access.*Codex may send.*LoomAI receives/)).toBeVisible();
  fireEvent.click(screen.getByRole('checkbox', { name: /I approve.*entire private repository/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Approve for this message' }));
  await screen.findByText(/Return to your conversation/);
  expect(send).toHaveBeenLastCalledWith(path + '/decision', headers, expect.objectContaining({
    approvedDecisionProfile: 'approved-pin', reservationMicros: 900000, retainFindings: true,
    approvePrivateRepository: true,
  }));
  expect(send).toHaveBeenCalledTimes(2);
});

it('distinguishes tracking from a free review and binds consent without sending', async () => {
  const trackingConsent = 'c'.repeat(64);
  send.mockReset().mockResolvedValueOnce({
    decisionId: 'intent', query: 'Review this', repository: 'acme/booking', revision: 'a'.repeat(40),
    privateRepository: true, trackingConsent, specialist: 'repository-review',
    expiresAt: Date.now() + 300000, maxAreas: 1, perTurn: 0,
    decisionProfile: { pin: 'pin', profile: { id: 'adaptive.v2' }, maxFollowUps: 1, maxSteers: 6, deadlineSeconds: 600 },
    skills: [{ area: 'SK_LIB_PERFORMANCE', name: 'Performance', category: 'Performance', description: 'Load', digest: 'p' }],
  }).mockResolvedValueOnce({ state: 'APPROVED' });
  render(<ReviewApproval />);
  fireEvent.click(await screen.findByRole('checkbox', { name: /Performance/ }));
  expect(screen.getByText(/without a token or spending cap.*Provider charges still apply/)).toBeVisible();
  expect(screen.queryByText(/Worker reservation/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox', { name: /I approve/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Approve for this message' }));
  await screen.findByText(/Return to your conversation/);
  expect(send).toHaveBeenLastCalledWith(path + '/decision', headers, expect.objectContaining({
    approvedDecisionProfile: 'pin', trackingConsent, reservationMicros: 0, approvePrivateRepository: true,
  }));
  expect(send).toHaveBeenCalledTimes(2);
});

it('allows declining without selecting or sending any skills', async () => {
  render(<ReviewApproval />);
  send.mockResolvedValueOnce({ state: 'DECLINED' });
  fireEvent.click(await screen.findByRole('button', { name: 'Decline' }));
  await waitFor(() =>
    expect(send).toHaveBeenLastCalledWith(path + '/decision', headers, {
      decisionId: 'intent',
      approve: false,
    })
  );
  await screen.findByText(/Declined/);
});
