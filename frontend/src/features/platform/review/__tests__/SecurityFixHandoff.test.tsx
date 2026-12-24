import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { postJson } from '../../api';
import { filters, reviewsFor } from '../../technical/reviews';
import SavedSecurityFix from '../../technical/SavedSecurityFix';
import type { ScannerRiskThread } from '../../types';
import EvidencePriorities from '../EvidencePriorities';
import type { ReviewReport } from '../reviewModel';

jest.mock('../../api', () => ({ postJson: jest.fn() }));
const post = jest.mocked(postJson);
const links = reviewsFor('owner-product');
const href = links.finding('selected', 'Security');
const advice = {
  fix: 'Update the affected package.',
  verification: 'Check the installed version.',
  limitation: 'Package version unknown.',
};
const report: ReviewReport = {
  productId: 'owner-product',
  scanId: 'run',
  ref: 'approved',
  started: true,
  jobState: 'completed',
  outcome: 'completed',
  deadline: null,
  expiresAt: Date.now() + 50000,
  evidenceIds: ['first', 'second'],
  evidence: { a: 'first', b: 'second' },
  evidenceUpdates: [
    { step: 1, focus: 'a', reason: 'CONFIDENCE', check: 'Check source.' },
    { step: 2, focus: 'b', reason: 'SEVERITY', check: 'Confirm version.', advice },
  ],
  timeline: [{ type: 'final', cursor: '1', status: 'completed' }],
};
const risk = {
  id: 'selected',
  productProfileId: report.productId,
  securityFinding: true,
  currentEvidenceId: 'second',
  currentFindingId: 'current',
  currentState: 'STILL_OPEN',
} as ScannerRiskThread;
const savedFix = {
  ...advice,
  id: 'fix-id',
  savedAt: '2026-12-24T08:00:00',
  findingId: 'current',
  category: 'DEPENDENCY_VULNERABILITY',
};
function show(item: ScannerRiskThread, review = report) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <EvidencePriorities
        review={review}
        names={new Map([['second', 'Dependency']])}
        related={
          new Map([
            [
              'first',
              {
                risk: { ...risk, id: 'other', currentEvidenceId: 'first' },
                href: links.finding('other'),
              },
            ],
            ['second', { risk: item, href }],
          ])
        }
      />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  post.mockReset();
});

test('saves only the examined finding, then navigates to service assignment without submitting work', async () => {
  post.mockResolvedValue({ riskId: 'selected', fixId: 'fix-id' });
  show(risk);
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Save suggested fix'));
  expect(await screen.findByRole('link', { name: 'Assign to workspace' })).toHaveAttribute(
    'href',
    href + '&task=service'
  );
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith('/scanner/reviews/approved/security-fix', {
    productId: 'owner-product',
    riskId: 'selected',
    evidenceId: 'second',
    previousFixId: null,
  });
});

test('already saved advice leads to the assigned workspace, without a second write', () => {
  show({ ...risk, workspaceId: 'w', savedFix });
  expect(screen.getByRole('link', { name: 'Open workspace finding' })).toHaveAttribute(
    'href',
    links.scopedWorkspace('w', href)
  );
  expect(post).not.toHaveBeenCalled();
});

test('a conflicting replacement does not claim success', async () => {
  post.mockRejectedValue(new Error('stale'));
  show({ ...risk, savedFix: { ...savedFix, fix: 'Earlier advice' } });
  fireEvent.click(screen.getByText('Replace saved suggestion'));
  expect(await screen.findByText(/Save not confirmed/)).toBeVisible();
  expect(post.mock.calls[0]?.[1]).toHaveProperty('previousFixId', 'fix-id');
  expect(screen.queryByText('Assign to workspace')).toBeNull();
});

test.each([
  { currentState: 'FIXED_BY_LATEST_SCAN' as const },
  { currentEvidenceId: 'replaced' },
  { productProfileId: 'other' },
  { securityFinding: false },
])('unavailable or mismatched findings cannot accept advice: %o', change => {
  show({ ...risk, ...change });
  expect(screen.queryByText('Save suggested fix')).toBeNull();
  expect(post).not.toHaveBeenCalled();
});

test.each([
  { outcome: 'partial' },
  { archived: true },
  { timeline: [] },
  { expiresAt: 1 },
  { awaitingFinal: true },
])('incomplete or historical reports show no save action: %o', change => {
  show(risk, { ...report, ...change });
  expect(screen.queryByText('Save suggested fix')).toBeNull();
});

test('security uses explicit classification and a new finding cannot inherit a stale fix', () => {
  expect(filters.Security(risk)).toBe(true);
  expect(filters.Security({ ...risk, securityFinding: false, title: 'Security' })).toBe(false);
  const { rerender } = render(<SavedSecurityFix risk={{ ...risk, savedFix }} />);
  expect(screen.getByText(advice.fix)).toBeVisible();
  rerender(<SavedSecurityFix risk={{ ...risk, savedFix, currentFindingId: 'new' }} />);
  expect(screen.queryByText(advice.fix)).toBeNull();
});
