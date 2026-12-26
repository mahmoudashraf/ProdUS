import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import apiClient from '@/lib/api-client';

import { getJson, postJson } from '../api';
import type { Context, Entry, Fields, Journey } from '../journey/journey';
import JourneyPage from '../journey/JourneyPage';
import { Work } from '../journey/Work';
import { baseline as assignedTask } from '../journey/WorkProof';
import type { Step } from '../journey/PlanEditor';
import type { ReviewOptions, ReviewReport, ReviewRepository } from '../review/reviewModel';

jest.mock('../api', () => ({ getJson: jest.fn(), postJson: jest.fn() }));
jest.mock('@/lib/api-client', () => ({ post: jest.fn() }));
jest.mock('@/hooks/useAuth', () => () => ({ user: { id: 'test-owner' } }));
const mockPush = jest.fn();
let mockStep = '';
jest.mock('next/navigation', () => ({
  useParams: () => ({ id: 'test-product' }),
  useSearchParams: () => new URLSearchParams({ step: mockStep }),
  useRouter: () => ({ push: mockPush }),
}));

const get = jest.mocked(getJson);
const post = jest.mocked(postJson);
const write = jest.mocked(apiClient.post);
const path = '/scanner/reviews';
const repositories = path + '/repositories';
const productId = 'test-product';
const journey = '10000000-0000-4000-8000-000000000001';
const baseline = 'a'.repeat(40);
const target = 'b'.repeat(40);
const pin: ReviewRepository = {
  provider: 'GITHUB', id: 'connection', name: 'test-account/orders', branch: 'main',
  revision: target, updatedAt: Date.now(),
};
const source = { repositoryId: 'checkout', repository: pin.name, revision: target, files: [] };
const options: ReviewOptions = {
  available: true, sourceAvailable: true, source, codexSnapshot: 'c'.repeat(64),
  maxAreas: 2, availableAreas: ['RELIABILITY', 'PERFORMANCE', 'CONTROLS'],
  reservationMicrosPerTurn: 125000, choices: [], recent: [],
};
const citation = { step: 1, index: 0, topic: 'RELIABILITY' as const, path: 'orders.ts', line: 42 };
const finding = {
  text: 'Duplicate orders on retry', repository: pin.name, revision: baseline,
  review: 'superseded', citations: [citation], planningEligible: false,
};
const fix = {
  kind: 'fix', ref: 'repair', title: 'Deduplicate orders', proof: 'One order per request',
  evidenceRefs: ['e2', 'e3'], dependsOn: [], assignee: 'Test owner',
};
const verification = { journey, work: 4, step: fix.ref, note: 2 };
const entry = (version: number, kind: string, data: Fields): Entry =>
  ({ command: 'test-' + version, version, kind, data, time: Date.now() });
function journal(step: Fields = fix, note: Fields = finding): Journey {
  return {
    id: journey, product: productId, version: 4,
    flags: { enabled: true, drafts: true, execution: true, assistance: false, help: false, reassessment: false },
    entries: [
      entry(1, 'goal', { goal: 'Check orders', revision: baseline }),
      entry(2, 'finding', note),
      entry(3, 'fact', { text: 'Two orders' }),
      entry(4, 'apply', {
        scope: 1, revision: baseline, steps: [step], receipts: { repair: { state: 'brief-ready' } },
      }),
    ],
  };
}
const proof = { outcome: 'supported' as const, reason: 'Reuses the request ID.', path: 'store.ts', line: 18 };
function report(): ReviewReport {
  return {
    productId, ref: 'checked', source, reviewAreas: ['RELIABILITY'], archived: false,
    started: true, jobState: 'completed', outcome: 'completed', expiresAt: Date.now() + 60000,
    scanId: null, deadline: null, evidence: {}, evidenceIds: [source.repositoryId],
    timeline: [{ type: 'final', cursor: 'end', status: 'completed', summary: 'Run the retry test.' }],
    verification: {
      ...verification, baseline, target, title: fix.title, proof: fix.proof, text: finding.text,
      path: citation.path, line: citation.line, topic: citation.topic, repository: pin.name,
    },
    sourceUpdates: [
      { topic: 'OVERVIEW', revision: target, findings: [], focus: [] },
      { topic: citation.topic, revision: target, findings: [], focus: [1], verification: proof },
    ],
  };
}
function recent(ref = 'checked'): ReviewOptions['recent'][number] {
  return {
    mode: 'SOURCE', ref, selected: 1, started: true, scanId: null,
    expiresAt: Date.now() + 60000, outcome: null, reviewAreas: [citation.topic],
  };
}

const button = (name: string) => screen.getByRole('button', { name });
const open = () => fireEvent.click(button('Check fix with Codex'));
const approve = () => screen.getByRole('checkbox', { name: /I approve a read-only review/ });
const start = () => {
  fireEvent.click(approve());
  fireEvent.click(button('Review repository'));
};
let j: Journey;
let connected: ReviewRepository[];
let available: ReviewOptions;
let reports: Record<string, ReviewReport>;
beforeEach(() => {
  mockPush.mockClear();
  write.mockReset();
  post.mockReset();
  get.mockReset();
  mockStep = '';
  j = journal();
  connected = [pin];
  available = options;
  reports = { checked: report() };
  Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: () => 'request' });
  get.mockImplementation(async url => {
    if (url === '/journeys?product=' + productId) return j;
    if (url === repositories + '?productId=' + productId) return { enabled: true, repositories: connected };
    if (url === path + '?productId=' + productId + '&repositoryId=' + pin.id) return available;
    const ref = Object.keys(reports).find(key => url === path + '/' + key);
    if (ref) return reports[ref];
    throw new Error('Unexpected read: ' + url);
  });
});

function show() {
  const ctx: Context = { j, busy: false, save: jest.fn(), go: jest.fn(), page: 'apply' };
  const view = render(<QueryClientProvider client={new QueryClient()}><Work {...ctx} /></QueryClientProvider>);
  open();
  return { ...view, ...ctx };
}

test('a named goal can recheck a quick assignment only against its own cited commit', () => {
  j.entries[0]!.data.revision = 'Pilot';
  j.entries[1]!.data.identity = 'team-query';
  const applied = j.entries[3]!;
  Object.assign(applied.data, {
    revision: 'Pilot',
    findingRevision: baseline,
    findingIdentity: 'team-query',
  });
  const task = () => assignedTask(j, applied, fix as Step);
  expect(task().fix?.baseline).toBe(baseline);
  applied.data.findingIdentity = 'another';
  expect(task().fix).toBeUndefined();
});

test('a fix recheck keeps its original product skill and requires fresh approval', async () => {
  j = journal(fix, { ...finding, citations: [{ ...citation, topic: 'DATA_INTEGRITY' }] });
  available = { ...options, availableAreas: ['RELIABILITY', 'DATA_INTEGRITY', 'PAYMENTS'] };
  post.mockResolvedValue({ ref: 'checked' });
  show();
  expect(await screen.findByText('Recheck: Data integrity')).toBeVisible();
  expect(screen.queryByText('Choose skills')).toBeNull();
  expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  expect(approve()).not.toBeChecked();
  expect(button('Review repository')).toBeDisabled();
  start();
  await waitFor(() => expect(post).toHaveBeenCalledWith(path, expect.objectContaining({
    verification, reviewAreas: ['DATA_INTEGRITY'], approvedReservationMicros: 250000,
  })));
});

test('refreshes only after confirmation, approves exactly two turns and reads the new report before saving', async () => {
  connected = [{ ...pin, id: 'old', revision: baseline }];
  post.mockResolvedValueOnce(pin).mockResolvedValueOnce({ ...report(), outcome: null });
  const ctx = show();
  expect(screen.getByText(/Pinned baseline/)).toHaveTextContent(baseline);
  expect(screen.getByText(/Original issue/)).toHaveTextContent(finding.text);
  expect(await screen.findByText(/Previous review details may no longer be available/)).toBeVisible();
  const refresh = button('Refresh GitHub commit');
  expect(refresh).toBeDisabled();
  expect(screen.queryByText('Review repository')).toBeNull();
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText(/I have permission to refresh/));
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(refresh);
  const submit = await screen.findByRole('button', { name: 'Review repository' });
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith(repositories, {
    productId, url: 'https://github.com/test-account/orders', branch: 'main', authorized: true,
  });
  expect(submit).toBeDisabled();
  expect(approve()).not.toBeChecked();
  expect(screen.getByText(/Pinned commit:/)).toHaveTextContent(target);
  expect(screen.getByText(/Allowance:/)).toHaveTextContent('2 turns (1 overview + 1 selected topic)');
  expect(screen.getByText(/Budget reservation/)).toHaveTextContent('USD 0.25');
  expect(screen.queryByText(/Performance|Documented safeguards/)).toBeNull();
  start();
  expect(await screen.findByText('Codex: Fix supported by source')).toBeVisible();
  expect(post).toHaveBeenLastCalledWith(path, {
    productId, requestId: 'request', scanId: null, evidenceIds: ['checkout'],
    approveNativeCheckout: true, approveReadOnlyReview: true, approvedCodexSnapshot: options.codexSnapshot,
    approvedSourceRevision: target, approvedReservationMicros: 250000, reviewAreas: ['RELIABILITY'],
    verification,
  });
  expect(get).toHaveBeenCalledWith(path + '/checked');
  expect(screen.getByText('store.ts:18 · Reuses the request ID.')).toBeVisible();
  expect(screen.getByText('Run the retry test.')).toBeVisible();
  expect(ctx.save).not.toHaveBeenCalled();
  await waitFor(() => expect(button('Accept verification')).toBeEnabled());
  fireEvent.click(button('Accept verification'));
  expect(ctx.save).toHaveBeenCalledWith('proof', {
    work: 4, step: 'repair', review: 'checked', accept: true,
  }, 'proof:4:repair');
  expect(screen.queryByText(/^Verification: Fixed/)).toBeNull();
  expect(post).toHaveBeenCalledTimes(2);
});

test('reopens the exact task from home without the old report, then shows the journal readback', async () => {
  j = journal(fix, { ...finding, basis: 'owner', topic: citation.topic, citations: [{ ...citation, step: 0 }] });
  available = { ...options, recent: [recent('superseded'), recent()], sourceAvailable: false, maxAreas: 0 };
  const page = () => render(
    <QueryClientProvider client={new QueryClient()}><JourneyPage /></QueryClientProvider>
  );
  const home = page();
  fireEvent.click(await screen.findByRole('button', { name: 'Work saved' }));
  expect(mockPush).toHaveBeenCalledWith('/products/test-product/journey?step=apply');
  home.unmount();
  mockStep = 'proof:4:repair';
  write.mockImplementationOnce(async () => {
    const receipt = entry(5, 'proof', {
      work: 4, step: 'repair', review: 'checked', accept: true, target, baseline, comparable: true,
      reviewer: 'test-owner', status: 'fixed', path: proof.path, line: proof.line, coverage: 'Journal proof',
    });
    j = { ...j, version: 5, entries: [...j.entries, receipt] };
    return { data: receipt };
  });
  const view = page();
  fireEvent.click(await screen.findByRole('button', { name: 'Check fix with Codex' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Accept verification' }));
  expect(await screen.findByText('Verification: Fixed. Journal proof')).toBeVisible();
  expect(write).toHaveBeenCalledWith('/journeys/' + journey, {
    command: 'request', version: 4, kind: 'proof',
    data: { work: 4, step: 'repair', review: 'checked', accept: true },
  }, expect.anything());
  expect(screen.getByText(/Source only.*store.ts:18/)).toBeVisible();
  expect(screen.getByText(/Reviewer: test-owner/)).toBeVisible();
  expect(screen.getByText('Baseline: ' + baseline)).toBeVisible();
  expect(screen.getByText('Checked commit: ' + target)).toBeVisible();
  expect(button('Record my review')).toBeDisabled();
  view.unmount();
  page();
  await screen.findByText('Verification: Fixed. Journal proof');
  open();
  await screen.findByText(/is unavailable for this commit/);
  expect(screen.queryByText('Accept verification')).toBeNull();
  expect(get).not.toHaveBeenCalledWith(path + '/superseded');
  expect(post).not.toHaveBeenCalled();
  expect(write).toHaveBeenCalledTimes(1);
});

test('mixed tasks, stale notes, direct observations and non-engineering citations stay manual', () => {
  const mixed = journal();
  mixed.entries[2] = entry(3, 'finding', { ...finding, text: 'Another problem' });
  for (const state of [
    mixed,
    journal({ ...fix, observation: { review: 'superseded', step: 1, index: 0 } }),
    journal({ ...fix, kind: 'test' }),
    journal({ ...fix, evidenceRefs: ['e3'] }),
    journal({ ...fix, evidenceRefs: ['e2', 'e9'] }),
    journal(fix, { ...finding, revision: target }),
    journal(fix, { ...finding, citations: [{ ...citation, topic: 'CONTROLS' }, citation] }),
    journal(fix, { ...finding, citations: [{ ...citation, topic: 'OVERVIEW' }] }),
    journal(fix, { ...finding, citations: [] }),
    { ...j, optedOut: true },
    { ...j, flags: { ...j.flags, execution: false } },
    { ...j, entries: [...j.entries, entry(5, 'goal', { goal: 'Other goal', revision: baseline })] },
  ]) {
    const { unmount } = render(<Work j={state} go={jest.fn()} busy={false} page="apply" save={jest.fn()} />);
    expect(screen.queryByText('Check fix with Codex')).toBeNull();
    expect(screen.getByText('Check this task')).toBeVisible();
    unmount();
  }
  expect(get).not.toHaveBeenCalled();
  expect(post).not.toHaveBeenCalled();
});

test('private connections and different checkout options cannot supply approval', async () => {
  connected = [{ ...pin, privateRepositoryId: 1 }];
  const view = show();
  await screen.findByText(/matching public GitHub connection is required/);
  expect(screen.queryByText('Refresh GitHub commit')).toBeNull();
  view.unmount();
  connected = [pin];
  available = { ...options, source: { ...source, repository: 'test-account/different' } };
  show();
  await screen.findByText(/Could not confirm review options/);
  expect(screen.queryByText('Review repository')).toBeNull();
  expect(post).not.toHaveBeenCalled();
});

test('changing the approved pin clears checkout consent even when no newer commit is found', async () => {
  post.mockResolvedValueOnce(pin);
  show();
  await screen.findByText('Review repository');
  fireEvent.click(approve());
  expect(button('Review repository')).toBeEnabled();
  fireEvent.click(button('Use a newer commit'));
  expect(screen.queryByText('Review repository')).toBeNull();
  expect(button('Refresh GitHub commit')).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/I have permission to refresh/));
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(button('Refresh GitHub commit'));
  await screen.findByText('Review repository');
  expect(approve()).not.toBeChecked();
  expect(button('Review repository')).toBeDisabled();
  expect(post).toHaveBeenCalledTimes(1);
});

test('a matching start response is not proof when readback points to another note', async () => {
  const saved = report();
  post.mockResolvedValueOnce(saved);
  reports.checked = { ...saved, verification: { ...saved.verification!, note: 9 } };
  const ctx = show();
  await screen.findByText('Review repository');
  start();
  await screen.findByText(/Cannot confirm the check for this task/);
  expect(screen.queryByText('Accept verification')).toBeNull();
  expect(screen.queryByText('Run the retry test.')).toBeNull();
  reports.checked = saved;
  fireEvent.click(button('Read again'));
  await screen.findByText('Accept verification');
  expect(ctx.save).not.toHaveBeenCalled();
  expect(post).toHaveBeenCalledTimes(1);
});

test('recovering an uncertain start reads only matching history and polls without repeating approval', async () => {
  jest.useFakeTimers();
  try {
    const good = report();
    reports = {
      unrelated: { ...good, ref: 'unrelated', verification: { ...good.verification!, work: 8 },
        timeline: [{ type: 'final', cursor: 'x', summary: 'Unrelated task' }] },
      checked: { ...good, outcome: null, jobState: 'running', timeline: [], sourceUpdates: [] },
    };
    post.mockImplementationOnce(async () => {
      available = { ...options, recent: [recent('unrelated'), recent()] };
      throw new Error('Lost response');
    });
    const ctx = show();
    await screen.findByText('Review repository');
    start();
    await screen.findByText('Reviewing your code');
    expect(screen.queryByText('Use a newer commit')).toBeNull();
    expect(screen.queryByText('Unrelated task')).toBeNull();
    expect(screen.queryByText('Accept verification')).toBeNull();
    reports.checked = good;
    await act(async () => { await jest.advanceTimersByTimeAsync(5100); });
    const accept = await screen.findByRole('button', { name: 'Accept verification' });
    expect(accept).toBeEnabled();
    expect(get.mock.calls.filter(([url]) => url === path + '/unrelated')).toHaveLength(1);
    expect(get.mock.calls.filter(([url]) => url === path + '/checked')).toHaveLength(2);
    await act(async () => { await jest.advanceTimersByTimeAsync(60000); });
    expect(screen.queryByText('Accept verification')).toBeNull();
    expect(screen.getByText(/This check expired/)).toBeVisible();
    expect(post).toHaveBeenCalledTimes(1);
    expect(ctx.save).not.toHaveBeenCalled();
  } finally {
    jest.useRealTimers();
  }
});

test('a changed quote requires new consent without replay', async () => {
  post.mockImplementationOnce(async () => {
    available = { ...options, reservationMicrosPerTurn: 250000 };
    throw { response: { status: 412 } };
  });
  show();
  await screen.findByText('Review repository');
  start();
  await screen.findByText(/Check the updated reservation/);
  await screen.findByText(/USD 0.50/);
  expect(approve()).not.toBeChecked();
  expect(button('Review repository')).toBeDisabled();
  expect(post).toHaveBeenCalledTimes(1);
});

test.each(['inconclusive', 'still-open'] as const)('keeps %s distinct from the manager prose', async outcome => {
  const saved = report();
  saved.sourceUpdates![1]!.verification = { ...proof, outcome };
  saved.timeline[0]!.summary = 'The issue looks fixed.';
  available = { ...options, recent: [recent()] };
  reports.checked = saved;
  const ctx = show();
  await screen.findByText('The issue looks fixed.');
  expect(screen.getByText(outcome === 'still-open' ? 'Codex: Still open' : 'Codex: Inconclusive')).toBeVisible();
  fireEvent.click(button('Accept verification'));
  expect(ctx.save).toHaveBeenCalledWith('proof', {
    work: 4, step: 'repair', review: 'checked', accept: true,
  }, 'proof:4:repair');
  expect(post).not.toHaveBeenCalled();
});

test.each(['other target', 'missing evidence', 'missing final', 'partial'])('never accepts %s', async fault => {
  const saved = report();
  if (fault === 'other target') saved.sourceUpdates![1]!.revision = baseline;
  if (fault === 'missing evidence') delete saved.sourceUpdates![1]!.verification;
  if (fault === 'missing final') saved.timeline = [];
  if (fault === 'partial') saved.outcome = 'partial';
  available = { ...options, recent: [recent()] };
  reports.checked = saved;
  const ctx = show();
  await screen.findByText(/No complete verification/);
  expect(screen.queryByText('Accept verification')).toBeNull();
  expect(ctx.save).not.toHaveBeenCalled();
  expect(post).not.toHaveBeenCalled();
});
