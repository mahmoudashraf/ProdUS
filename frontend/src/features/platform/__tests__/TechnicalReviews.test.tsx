import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { postJson, patchJson, putJson } from '../api';
import { assignFinding } from '../technical/serviceScope';
import { latestReview, filters, filterFor, rank, partial, reviewsFor, findingReturn } from '../technical/reviews';
import { findingSpecialist } from '../journey/journey';
import ProductDecision from '../technical/ProductDecision';
import type { OwnerLaunchStatus } from '../ownerWorkspaceModel';
import type { OwnerScannerProofSummary } from '../OwnerWorkspaceScannerProofAction';
import { linkedEvidence } from '../technical/FindingDetails';
import CheckFix from '../technical/CheckFix';
import { RunStatus } from '../technical/ReviewHistory';
import type { ProductScannerSummary, ScanRun, ScannerRiskThread } from '../types';
import ReviewSelectionForm from '../review/ReviewSelectionForm';

jest.mock('../api', () => ({ postJson: jest.fn(), putJson: jest.fn(), patchJson: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace: jest.fn() }) }));
const risk = {
  id: 'risk',
  updatedAt: '2026-12-20T09:00:00',
  title: 'Slow bookings',
  severity: 'HIGH',
  currentState: 'NEW',
  recommendedModule: { id: 'capacity' },
  sourceTool: 'Lighthouse',
  currentFindingId: 'finding',
  lastSeenScanRunId: 'last',
} as ScannerRiskThread;
const run = {
  id: 'last',
  productProfileId: 'product',
  depth: 'RUNTIME_BASELINE',
  triggerType: 'HOSTED_SCAN',
  status: 'COMPLETED',
  toolRuns: [{ toolName: 'Lighthouse', toolKey: 'lighthouse', status: 'COMPLETED' }],
} as ScanRun;
const summary = {
  product: { id: 'product' },
  recentRuns: [run],
  sources: [],
  findings: [{ id: 'finding', evidenceItemId: 'book' }],
  evidence: [],
} as unknown as ProductScannerSummary;
const post = jest.mocked(postJson);
const patch = jest.mocked(patchJson);
beforeEach(() => jest.clearAllMocks());

test('report intake is not a scan or a verification', () => {
  const imported = { ...run, triggerType: 'EXTERNAL_IMPORT' as const };
  const status = (r: ScanRun) => latestReview({ ...summary, recentRuns: [r] });
  expect(status(imported)?.label).toBe('Report imported');
  expect(status({ ...imported, status: 'FAILED' })?.label).toBe('Failed');
  const { rerender } = render(<RunStatus run={imported} />);
  expect(screen.getByRole('status')).toHaveTextContent('did not run a scan');
  expect(screen.getByRole('status')).not.toHaveTextContent('checks complete');
  rerender(<RunStatus run={run} />);
  expect(screen.getByRole('status')).toHaveTextContent('1 of 1 checks complete');
});

test('consultation returns only to a product-scoped finding and preserves the filter or report', () => {
  const path = (params: string) => findingReturn('p','r',new URLSearchParams(params));
  expect(path('returnTo=product')).toBe(reviewsFor('p').finding('r')+'&origin=product');
  expect(path('origin=dashboard')).toBe(reviewsFor('p').finding('r')+'&origin=dashboard');
  expect(path('show=Open&page=2')).toBe(reviewsFor('p').finding('r','Open',2));
  expect(path('show=Blockers&riskPage=3')).toBe(reviewsFor('p').finding('r','Blockers',3));
  expect(path('fromRun=report&returnTo=home')).toBe(reviewsFor('p').finding('r')+'&fromRun=report');
  expect(path('returnTo=https://example.org&show=anything&riskPage=-5')).toBe(reviewsFor('p').finding('r'));
});
test('keeps the service role when asking for expert help', () => {
  expect(findingSpecialist('Performance engineer')).toBe('Performance engineer');
  expect(findingSpecialist(undefined,'Security')).toBe('Security engineer');
  expect(findingSpecialist('DevOps engineer')).toBe('DevOps engineer');
  expect(findingSpecialist()).toBe('Software engineer');
});
test('product details links the top improvement to the same finding and expert, never a resolved one', () => {
  const improvement = { ...risk, productProfileId: 'p', severity:'MEDIUM' as const };
  const show = (value: ScannerRiskThread) => (
    <ProductDecision
      productId="p"
      risks={[]}
      plan={jest.fn()}
      launch={{label:'Evidence needed',blockerCount:0} as OwnerLaunchStatus}
      proof={{currentRisks:[value]} as OwnerScannerProofSummary}
    />
  );
  const screenView = render(show(improvement));
  const url = reviewsFor('p').finding('risk')+'&origin=product';
  expect(screen.getByRole('link',{name:'Review finding'})).toHaveAttribute('href',url);
  expect(screen.getByRole('link',{name:'Get expert help'})).toHaveAttribute('href',url+'&task=help');
  screenView.rerender(show({...improvement,currentState:'FIXED_BY_LATEST_SCAN'}));
  expect(screen.queryByText('Get expert help')).toBeNull();
  screenView.rerender(show({...improvement,productProfileId:'other'}));
  expect(screen.queryByText('Get expert help')).toBeNull();
  expect(screen.queryByText('Slow bookings')).toBeNull();
});

test('blockers are active only; accepted and verified items remain visible', () => {
  const fixed = { ...risk, currentState: 'FIXED_BY_LATEST_SCAN' as const };
  const accepted = { ...risk, currentState: 'ACCEPTED_RISK' as const };
  const improvement = { ...risk, severity: 'LOW' as const };
  const rows = [fixed, accepted, improvement, risk].sort(rank);
  expect(rows.slice(0, 2)).toEqual([risk, improvement]);
  expect(rows.filter(filters.Blockers)).toEqual([risk]);
  expect(rows.filter(filters['Accepted or dismissed'])).toEqual([accepted]);
  expect(rows.filter(filters.Fixed)).toEqual([fixed]);
  expect(rows.filter(filters['Not assigned'])).toHaveLength(2);
  expect(filterFor('toString')).toBe('All');
  expect(partial(run)).toBe(false);
  expect(partial({ ...run, toolRuns: [{ ...run.toolRuns[0]!, status: 'FAILED' }] })).toBe(true);
});
test('finding links keep the product, filter, page and exact workspace', () => {
  const links = reviewsFor('p');
  const target = links.scopedWorkspace('w', links.finding('f', 'In a workspace', 2));
  const url = new URL(target, 'http://localhost');
  expect(url.pathname).toBe('/products/p');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    tab: 'workspaces',
    workspace: 'w',
    workspaceView: 'proof',
    workspaceProofView: 'findings',
    finding: 'f',
    show: 'In a workspace',
    page: '2',
  });
});

test.each([
  [true, 'capacity', undefined],
  [false, 'capacity', undefined],
  [true, 'other', undefined],
  [false, 'new', 'work'],
] as const)('assigns a single finding atomically, existing: %s service: %s', async (existing, id, workspaceId) => {
  jest.mocked(putJson).mockResolvedValue({ ...risk, workspaceId:'work', recommendedModule:{id} });
  await assignFinding(workspaceId ? {...risk,workspaceId} : risk, 'work', id, existing);
  expect(putJson).toHaveBeenCalledWith('/workspaces/work/findings/risk/assignment',
    expect.objectContaining({ serviceModuleId:id, addService: !existing, expectedUpdatedAt:risk.updatedAt }));
  expect(post).not.toHaveBeenCalled();
  expect(patch).not.toHaveBeenCalled();
});
test('a mismatched assignment receipt is not a success', async () => {
  jest.mocked(putJson).mockResolvedValue(risk);
  await expect(assignFinding(risk, 'work', 'capacity', true)).rejects.toThrow('inclusion');
});
test('never silently transfers work between workspaces', async () => {
  await expect(
    assignFinding({ ...risk, workspaceId: 'work' }, 'another', 'capacity', true)
  ).rejects.toThrow();
  expect(post).not.toHaveBeenCalled();
  expect(patch).not.toHaveBeenCalled();
});
test('only preselects the exact linked evidence and never pre-approves a second opinion', () => {
  const start = jest.fn();
  const evidence = linkedEvidence(risk, summary);
  const choices = ['other', 'book'].map(id => ({
    evidenceId: id,
    scanId: 'last',
    title: id,
    severity: 'HIGH',
    confidence: 'HIGH',
    scanDate: '2026-12-20',
  }));
  render(
    <ReviewSelectionForm
      choices={choices}
      initialScanId="last"
      initialEvidence={evidence!}
      ownerEvidence
      syntheticReview={false}
      codexSnapshot={null}
      pending={false}
      onStart={start}
    />
  );
  expect(screen.getByText('1 of 2 selected')).toBeTruthy();
  expect(
    (screen.getByRole('button', { name: 'Start AI review' }) as HTMLButtonElement).disabled
  ).toBe(true);
  expect(start).not.toHaveBeenCalled();
});
test('fix checks require permission and repeat only the matching tool', async () => {
  post.mockResolvedValue({ ...run, id: 'next', status: 'QUEUED' });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CheckFix
        risk={risk}
        summary={summary}
        links={reviewsFor('product')}
        spaces={[]}
        href="/finding"
        runId=""
      />
    </QueryClientProvider>
  );
  const start = screen.getByText('Start check');
  fireEvent.click(start);
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(start);
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/scanner/runs/last/rescan',
      expect.objectContaining({ toolKeys: ['lighthouse'] })
    )
  );
});

test('review progress only describes the latest selected checks, not configured tools or older results', () => {
  expect(latestReview({ ...summary, recentRuns: [] })).toBeUndefined();
  const current = (r: ScanRun) => latestReview({ ...summary, recentRuns: [r, run] });
  expect(current(run)?.label).toBe('1 of 1 selected checks finished');
  expect(current({ ...run, status: 'RUNNING', toolRuns: [] })?.label).toBe('In progress');
  expect(current({ ...run, status: 'QUEUED', toolRuns: [] })?.label).toBe('Queued');
  expect(current({ ...run, status: 'FAILED', toolRuns: [] })?.label).toBe('Failed');
  expect(
    current({ ...run, toolRuns: [...run.toolRuns, { ...run.toolRuns[0]!, status: 'FAILED' }] })
      ?.label
  ).toBe('Incomplete · 1 of 2 selected checks finished');
});
