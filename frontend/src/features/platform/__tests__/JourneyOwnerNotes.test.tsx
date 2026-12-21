import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import apiClient from '@/lib/api-client';

import { getJson, postJson } from '../api';
import {
  ownerNoteAreas,
  savedFindings,
  type Entry,
  type Fields,
  type Journey,
} from '../journey/journey';
import JourneyPage from '../journey/JourneyPage';
import { ReviewPlanning } from '../journey/ReviewPlanning';
import { Work } from '../journey/Work';
import { availableEvidence, conflictingReviewLinks } from '../journey/WorkEvidence';
import OwnerEvidenceReview from '../review/OwnerEvidenceReview';
import type { ReviewReport, ReviewRepository } from '../review/reviewModel';

jest.mock('../api', () => ({ getJson: jest.fn(), postJson: jest.fn(), deleteJson: jest.fn() }));
jest.mock('@/lib/api-client', () => ({ post: jest.fn() }));
jest.mock('@/contexts/SupabaseAuthContext', () => ({
  SupabaseAuthContext: require('react').createContext({
    user: { role: 'PRODUCT_OWNER', id: 'owner' },
  }),
}));
jest.mock('@/hooks/useAuth', () => () => ({ user: { role: 'PRODUCT_OWNER', id: 'owner' } }));
jest.mock('next/navigation', () => ({
  useParams: () => ({ id: 'product' }),
  useSearchParams: () => new URLSearchParams(mockSearch),
  useRouter: () => ({ push: mockPush, replace: mockPush }),
}));

const mockPush = jest.fn();
let mockSearch = '';
const get = jest.mocked(getJson);
const write = jest.mocked(apiClient.post);
const revision = 'a'.repeat(40);
const repository = 'example/orders';
const pin: ReviewRepository = {
  id: 'connection',
  provider: 'GITHUB',
  name: repository,
  branch: 'main',
  revision,
  updatedAt: 1,
};
const connections = { enabled: true, repositories: [pin] };
const report: ReviewReport = {
  ref: 'archive',
  productId: 'product',
  scanId: null,
  archived: true,
  started: true,
  jobState: 'completed',
  outcome: 'completed',
  deadline: null,
  expiresAt: 1,
  source: { provider: 'GITHUB', repositoryId: 'evidence', repository, revision, files: [] },
  evidenceIds: ['evidence'],
  evidence: {},
  reviewAreas: ['DEVOPS', 'CONTROLS', 'RELIABILITY'],
  timeline: [
    {
      type: 'proposal',
      proposalId: 'suggestion',
      cursor: '1',
      status: 'revised',
      summary: 'Archive advice',
    },
    { type: 'final', cursor: '2', status: 'completed', summary: 'Unattributed archive summary' },
  ],
};
const flags = {
  enabled: true,
  drafts: true,
  execution: true,
  assistance: true,
  help: false,
  reassessment: false,
};
function entry(version: number, kind: string, data: Fields): Entry {
  return { version, kind, data, command: 'cmd-' + version, time: Date.now() };
}
const goal = entry(1, 'goal', { goal: 'Prepare the next release', revision });
const note = (version: number, data: Fields = {}) =>
  entry(version, 'finding', {
    basis: 'owner',
    review: 'archive',
    repository,
    revision,
    topic: 'DEVOPS',
    text: 'Issue ' + version,
    identity: 'issue-' + version,
    planningEligible: true,
    citations: [{ step: 0, index: 0, topic: 'DEVOPS', path: 'app.ts', line: 7 }],
    ...data,
  });
function journal(...entries: Entry[]): Journey {
  return {
    id: entries.length ? 'journey' : null,
    product: 'product',
    flags,
    entries,
    version: entries.at(-1)?.version ?? 0,
  };
}
const ownerSearch = 'step=findings&review=archive&basis=owner';
const ownerAreas = ownerNoteAreas(report, connections);
const ctx = { go: jest.fn(), save: jest.fn(), page: 'findings', busy: false, review: report };
function show(search: string, j: Journey, saved: ReviewReport = report, pins = connections) {
  mockSearch = search;
  get.mockImplementation(async url => {
    if (url === '/journeys?product=product') return j;
    if (url === '/journeys/capabilities') return j.flags;
    if (url === '/scanner/reviews/archive') return saved;
    if (url === '/scanner/reviews/repositories?productId=product') return pins;
    if (url === '/scanner/reviews?productId=product')
      return { available: false, choices: [], recent: [{ ...saved, mode: 'SOURCE', selected: 1 }] };
    throw Error('Unexpected read: ' + url);
  });
  return render(
    <QueryClientProvider client={new QueryClient()}>
      {search ? (
        <JourneyPage />
      ) : (
        <OwnerEvidenceReview productId="product" enabled loading={false} />
      )}
    </QueryClientProvider>
  );
}
beforeEach(() => {
  jest.clearAllMocks();
  Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: () => 'command' });
});

test('mixed archive offers only the separate owner path and never starts a review', async () => {
  show('', journal());
  fireEvent.click(await screen.findByRole('button', { name: /Archived report/ }));
  const link = await screen.findByRole('link', { name: 'Plan from my own notes' });
  expect(link).toHaveAttribute('href', '/products/product/journey?' + ownerSearch);
  expect(screen.queryByText('Plan work from this review')).toBeNull();
  expect(screen.getByText(/This archived summary cannot be used for new work/)).toBeVisible();
  expect(postJson).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
});

test('four owner notes keep distinct entry references even at identical citation coordinates', () => {
  const j = journal(
    goal,
    note(2),
    note(3),
    note(4),
    note(5),
    entry(6, 'finding', {
      review: report.ref,
      basis: 'assessment',
      step: 0,
      index: 0,
      text: 'Archive advice',
      planningEligible: true,
    })
  );
  expect(savedFindings(j, report)).toEqual([]);
  expect(availableEvidence(j, report).map(e => e.version)).toEqual([2, 3, 4, 5]);
  render(<ReviewPlanning {...ctx} j={j} ownerAreas={ownerAreas} />);
  expect(
    screen.queryByText(/Archive advice|Unattributed archive summary|Review and edit note/)
  ).toBeNull();
  expect(screen.getAllByText('Release readiness · app.ts:7')).toHaveLength(4);
  const draft = screen.getByRole('button', { name: 'Draft plan with LoomAI' });
  expect(draft).toBeDisabled();
  for (const id of [2, 4, 5])
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include in AI plan: Issue ' + id }));
  fireEvent.click(draft);
  expect(ctx.save).toHaveBeenCalledTimes(1);
  expect(ctx.save).toHaveBeenCalledWith(
    'assistance',
    {
      task: 'journey-plan',
      refs: ['e2', 'e4', 'e5'],
      confirm: true,
    },
    'suggestion'
  );
});

test('manual planning links the owner entry as evidence, never a report observation', () => {
  const j = journal(goal, note(2));
  render(<Work {...ctx} j={j} page="plan" />);
  expect(screen.queryByRole('combobox', { name: /Saved observation/ })).toBeNull();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Link finding: Issue 2' }));
  fireEvent.change(screen.getByRole('textbox', { name: /What needs doing/ }), {
    target: { value: 'Repair' },
  });
  fireEvent.change(screen.getByRole('textbox', { name: /What would prove/ }), {
    target: { value: 'Check' },
  });
  fireEvent.mouseDown(screen.getByRole('combobox', { name: /Work type/ }));
  fireEvent.click(screen.getByRole('option', { name: 'Fix' }));
  fireEvent.click(screen.getByText('Preview changes'));
  const step = ctx.save.mock.calls[0]?.[1].steps[0];
  expect(step).toMatchObject({ kind: 'fix', evidenceRefs: ['e2'] });
  expect(step).not.toHaveProperty('observation');
  expect(conflictingReviewLinks(j, report, [step])).toBe(false);
  expect(conflictingReviewLinks(j, report, [{ observation: note(2).data }])).toBe(true);
});

test('a suggested fix previews with the saved reference, but not after eligibility lapses', () => {
  const step = {
    ref: 's1',
    title: 'Repair',
    proof: 'Check',
    kind: 'fix',
    dependsOn: [],
    evidenceRefs: ['e2'],
  };
  const source = entry(3, 'assistance', {
    task: 'journey-plan',
    status: 'draft',
    refs: ['e2'],
    output: { nextAction: 'prepare-plan', steps: [step] },
  });
  const plan = (eligible: boolean) => (
    <Work
      {...ctx}
      j={journal(goal, note(2, { planningEligible: eligible }), source)}
      source={source}
      page="plan"
      review={undefined}
    />
  );
  const { rerender } = render(plan(true));
  fireEvent.click(screen.getByText('Preview suggested tasks as DIY work'));
  expect(ctx.save).toHaveBeenCalledWith(
    'preview',
    { steps: [expect.objectContaining(step)] },
    'preview'
  );
  rerender(plan(false));
  expect(screen.getByText('Preview suggested tasks as DIY work')).toBeDisabled();
});

test('only revalidated notes for this goal are selectable, including without a report', () => {
  const j = journal(
    goal,
    note(2, { planningEligible: false }),
    note(3, { planningEligible: undefined }),
    note(4, { revision: 'older' }),
    note(5, { topic: 'CONTROLS' }),
    note(6),
    entry(7, 'apply', { steps: [{ evidenceRefs: ['e6'] }] }),
    note(8),
    note(9, { identity: 'issue-8' })
  );
  for (const review of [report, undefined]) {
    expect(availableEvidence(j, review).map(e => e.version)).toEqual([8]);
    expect(conflictingReviewLinks(j, review, [{ evidenceRefs: ['e2'] }])).toBe(true);
    expect(conflictingReviewLinks(j, review, [{ evidenceRefs: ['e8'] }])).toBe(false);
  }
  render(<ReviewPlanning {...ctx} j={j} ownerAreas={ownerAreas} />);
  expect(screen.getByText('Already planned: Issue 6')).toBeVisible();
  expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  expect(screen.getByRole('checkbox', { name: /Issue 8/ })).not.toBeChecked();
});

test.each(['apply:3', 'proof:3:fix1'])(
  'reloads %s from owned history without a superseded grant',
  async step => {
    const j = journal(
      goal,
      note(2, { planningEligible: false }),
      entry(3, 'apply', {
        revision,
        scope: 1,
        receipts: { fix1: { state: 'brief-ready' } },
        steps: [
          {
            ref: 'fix1',
            kind: 'fix',
            title: 'Repair publishing',
            proof: 'Verify output',
            assignee: 'Me',
            dependsOn: [],
            evidenceRefs: ['e2'],
          },
        ],
      }),
      entry(4, 'proof', {
        work: 3,
        step: 'fix1',
        accept: true,
        review: 'comparison',
        target: 'b'.repeat(40),
        baseline: revision,
        status: 'fixed',
        comparable: true,
        coverage: 'Output now matches.',
        path: 'app.ts',
        line: 8,
        reviewer: 'owner',
      })
    );
    show('step=' + step + '&review=archive&basis=owner', j);
    expect(await screen.findByText('Repair publishing')).toBeVisible();
    expect(screen.getByText(/Output now matches/)).toBeVisible();
    expect(screen.getByText('Owner note: Issue 2 · Release readiness · app.ts:7')).toBeVisible();
    expect(get.mock.calls.map(([url]) => url)).toEqual(['/journeys?product=product']);
    expect(write).not.toHaveBeenCalled();
    expect(postJson).not.toHaveBeenCalled();
  }
);

test('only completed, connected public GitHub pins offer selected engineering topics', () => {
  expect(ownerAreas).toEqual(['DEVOPS', 'RELIABILITY']);
  expect(ownerNoteAreas({ ...report, archived: false }, connections)).toEqual(ownerAreas);
  for (const changed of [
    { outcome: 'partial' },
    { jobState: 'running' },
    { awaitingFinal: true },
    { scanId: 'scan' },
    { timeline: [] },
    { verificationReview: true },
    { reviewAreas: ['CONTROLS'] as const },
    { reviewAreas: null },
    { source: { ...report.source!, provider: 'GITLAB' } },
    { source: { ...report.source!, repositoryId: null } },
  ])
    expect(ownerNoteAreas({ ...report, ...changed } as ReviewReport, connections)).toEqual([]);
  for (const changed of [
    { privateRepositoryId: 4 },
    { revision: 'b'.repeat(40) },
    { name: 'other/orders' },
  ])
    expect(
      ownerNoteAreas(report, { enabled: true, repositories: [{ ...pin, ...changed }] })
    ).toEqual([]);
  expect(ownerNoteAreas(report, { ...connections, enabled: false })).toEqual([]);
});

test('goal waits for the review and defaults to the full pin on either planning path', async () => {
  for (const search of [ownerSearch, 'step=findings&review=archive']) {
    const view = show(search, journal());
    expect(await screen.findByRole('textbox', { name: /Version being considered/ })).toHaveValue(
      revision
    );
    expect(screen.queryByText(/Unattributed archive summary|Archive advice/)).toBeNull();
    view.unmount();
  }
  expect(write).not.toHaveBeenCalled();
});

test('starting an owner goal submits its pin only on confirmation, then returns to notes', async () => {
  show(ownerSearch, journal());
  const version = await screen.findByRole('textbox', { name: /Version being considered/ });
  expect(version).toHaveAttribute('readonly');
  expect(screen.getByLabelText(/What are you trying to decide/)).toHaveValue(
    'Which issues from my notes should I fix before the next release?'
  );
  expect(write).not.toHaveBeenCalled();
  write.mockResolvedValueOnce({ data: { id: 'journey', entry: goal } });
  fireEvent.click(screen.getByText('Save my decision'));
  await waitFor(() =>
    expect(mockPush).toHaveBeenCalledWith('/products/product/journey?' + ownerSearch)
  );
  expect(write).toHaveBeenCalledWith(
    '/journeys?product=product',
    {
      version: 0,
      command: 'command',
      kind: 'goal',
      data: expect.objectContaining({ revision }),
    },
    expect.anything()
  );
  expect(postJson).not.toHaveBeenCalled();
});

test('a different product journal cannot supply a task or trigger report reads', async () => {
  show('step=apply:2&review=archive', { ...journal(goal), product: 'other' });
  expect(await screen.findByText(/This decision is unavailable/)).toBeVisible();
  expect(get).toHaveBeenCalledTimes(1);
  expect(write).not.toHaveBeenCalled();
});

test('an existing goal for another revision needs an explicit new scope at the pin', async () => {
  const j = journal(entry(1, 'goal', { goal: 'Existing decision', revision: 'other' }));
  const view = show(ownerSearch, j);
  fireEvent.click(await screen.findByRole('button', { name: 'Set a new goal' }));
  expect(screen.queryByRole('button', { name: 'Save my note' })).toBeNull();
  const next = '/products/product/journey?step=goal&review=archive&basis=owner';
  expect(mockPush).toHaveBeenCalledWith(next);
  view.unmount();
  show(next.split('?')[1]!, j);
  expect(await screen.findByRole('textbox', { name: /Version being considered/ })).toHaveValue(
    revision
  );
  expect(screen.getByRole('button', { name: 'Save new scope' })).toBeEnabled();
  expect(j.entries[0]?.data.revision).toBe('other');
  expect(write).not.toHaveBeenCalled();
});

test('direct owner link rechecks the pin and does not fall back to an assessment', async () => {
  show(ownerSearch, journal(goal), report, {
    enabled: true,
    repositories: [{ ...pin, privateRepositoryId: 9 }],
  });
  expect(await screen.findByText(/Owner notes need a completed review/)).toBeVisible();
  expect(screen.queryByText(/Save my note|Review and edit note|Archive advice/)).toBeNull();
  expect(write).not.toHaveBeenCalled();
});

test('owner form starts blank, validates location and saves only the explicit assertion', async () => {
  const j = journal(goal);
  show(ownerSearch, j);
  const button = await screen.findByRole('button', { name: 'Save my note' });
  expect(button).toBeDisabled();
  expect(
    screen.queryByText(/Archive advice|Unattributed archive summary|Review and edit note/)
  ).toBeNull();
  const issue = screen.getByRole('textbox', { name: /My issue/ });
  const path = screen.getByRole('textbox', { name: /Repository path/ });
  const line = screen.getByRole('spinbutton', { name: /Line number/ });
  expect(issue).toHaveValue('');
  expect(issue).toHaveAttribute('maxlength', '500');
  expect(path).toHaveAttribute('maxlength', '240');
  fireEvent.mouseDown(screen.getByRole('combobox', { name: /Engineering area/ }));
  expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual([
    'Release readiness',
    'Reliability',
  ]);
  fireEvent.click(screen.getByRole('option', { name: 'Release readiness' }));
  const fill = (field: HTMLElement, value: string) =>
    fireEvent.change(field, { target: { value } });
  fill(line, '12');
  fill(issue, '  Missing rollback command  ');
  for (const invalid of ['../app.ts', '/app.ts', 'a//b', '.git/config', 'a/./b', 'a'.repeat(241)]) {
    fill(path, invalid);
    expect(button).toBeDisabled();
  }
  fill(path, '.github/workflows/release.yml');
  for (const invalid of ['0', '-1', '2.5']) {
    fill(line, invalid);
    expect(button).toBeDisabled();
  }
  fill(line, '12');
  fill(issue, '   ');
  expect(button).toBeDisabled();
  fill(issue, '  Missing rollback command  ');
  expect(write).not.toHaveBeenCalled();
  write.mockResolvedValueOnce({ data: note(2) });
  fireEvent.click(button);
  await waitFor(() =>
    expect(mockPush).toHaveBeenCalledWith('/products/product/journey?' + ownerSearch)
  );
  expect(write).toHaveBeenCalledTimes(1);
  expect(write).toHaveBeenCalledWith(
    '/journeys/journey',
    {
      version: 1,
      command: 'command',
      kind: 'finding',
      data: {
        basis: 'owner',
        review: 'archive',
        topic: 'DEVOPS',
        text: 'Missing rollback command',
        path: '.github/workflows/release.yml',
        line: 12,
      },
    },
    expect.anything()
  );
  expect(postJson).not.toHaveBeenCalled();
});
