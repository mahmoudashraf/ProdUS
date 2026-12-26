import { render, screen, fireEvent } from '@testing-library/react';
import { estimate, roleFor, type Context, type Journey, type Offer } from '../journey/journey';
import { SupportHint } from '../journey/Support';
import { Reply } from '../journey/Reply';
import { Work } from '../journey/Work';
import { ReviewPlanning } from '../journey/ReviewPlanning';
import { History } from '../journey/Overview';
import { Validation } from '../journey/Validation';
import Assist from '../journey/Assist';
import { consultationTotals } from '../journey/ConsultationTotals';
import { buildOwnerLaunchStatus } from '../ownerWorkspaceModel';
jest.mock('../PlatformComponents', () => ({ appleColors: {} }));

const j: Journey = {
  id: null,
  product: null,
  entries: [],
  version: 0,
  flags: {
    enabled: true,
    help: true,
    drafts: true,
    execution: true,
    assistance: false,
    reassessment: false,
  },
};
const context: Context = { j, go: jest.fn(), save: jest.fn(), page: 'goal', busy: false };
test('planning from an archive accepts an edited note and sends only the chosen reference', () => {
  const save = jest.fn();
  const review: NonNullable<Context['review']> = {
    ref: 'r',
    productId: 'p',
    scanId: null,
    archived: true,
    started: true,
    expiresAt: 0,
    outcome: 'completed',
    jobState: 'completed',
    deadline: null,
    evidenceIds: [],
    evidence: {},
    timeline: [
      { type: 'proposal', cursor: 'a', status: 'withdrawn', summary: 'Withdrawn' },
      { type: 'proposal', cursor: 'b', status: 'revised', summary: 'Use smaller queries' },
      { type: 'final', cursor: 'c', status: 'completed', summary: 'Check the workspace' },
    ],
  };
  const data = { goal: 'Which fixes?' };
  const scope = { version: 1, kind: 'goal', command: 'start', time: 0, data };
  const journal = { ...j, flags: { ...j.flags, assistance: true }, entries: [scope], version: 1 };
  const view = { ...context, save, review, j: journal };
  const { rerender } = render(<ReviewPlanning {...view} />);
  expect(screen.queryByText('Withdrawn')).not.toBeInTheDocument();
  fireEvent.click(screen.getAllByText('Review and edit note')[0]!);
  fireEvent.change(screen.getByLabelText('Planning note'), {
    target: { value: 'Check query size' },
  });
  fireEvent.click(screen.getByText('Accept for planning'));
  const note = { review: 'r', step: 0, index: 1, basis: 'assessment', text: 'Check query size' };
  expect(save).toHaveBeenCalledWith('finding', note, 'findings');
  const entry = { version: 2, kind: 'finding', command: 'next', time: 1, data: note };
  rerender(<ReviewPlanning {...view} j={{ ...journal, version: 2, entries: [scope, entry] }} />);
  expect(screen.getByText('Draft plan with LoomAI')).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByText('Draft plan with LoomAI'));
  expect(save).toHaveBeenLastCalledWith(
    'assistance',
    { refs: ['e2'], task: 'journey-plan', confirm: true },
    'suggestion'
  );
  rerender(<ReviewPlanning {...view} j={{ ...journal, optedOut: true }} />);
  expect(screen.queryByText('Draft plan with LoomAI')).not.toBeInTheDocument();
  expect(screen.getByText('Plan manually')).toBeVisible();
});
test('a later failed recovery supersedes a successful attempt on the decision screen', () => {
  const recovery = {
    version: 2,
    command: 'a',
    kind: 'fact',
    time: 1,
    data: {
      topic: 'recovery',
      direction: 'supports',
      kind: 'observed',
      text: 'Rehearsal passed',
      date: '2026-11-20',
    },
  };
  const failure = {
    ...recovery,
    version: 3,
    data: { ...recovery.data, direction: 'contradicts', text: 'Restore failed' },
  };
  const state = {
    ...j,
    version: 3,
    entries: [recovery, failure],
    recovery: { version: 3, confirmed: false },
  };
  const go = jest.fn();
  render(<Validation {...context} j={state} page="decision" go={go} />);
  expect(screen.getByText(/Restore failed/)).toBeVisible();
  expect(screen.queryByText(/Rehearsal passed/)).toBeNull();
  fireEvent.click(screen.getByText('Record a recovery check'));
  expect(go).toHaveBeenCalledWith('fact:recovery');
  fireEvent.mouseDown(screen.getByRole('combobox', { name: /Decision/ }));
  expect(screen.queryByText('Proceed')).toBeNull();
  expect(screen.queryByText('Limited pilot')).toBeNull();
});
test('a prior estimate stays readable in history, without adding a calculator to launch decisions', () => {
  const costs = {
    version: 1,
    command: 'a',
    time: 1,
    kind: 'costs',
    data: {
      period: 'December',
      basis: 'forecast',
      currency: 'USD',
      capacity: 60,
      base: { cash: 500, afterTime: 240, minutes: 75, over: 15 },
      missing: ['stressVariable'],
    },
  };
  const state = { ...j, version: 1, entries: [costs] };
  const go = jest.fn();
  const view = render(<History {...context} page="entry" source={costs} j={state} go={go} />);
  expect(screen.getByText('December')).toBeVisible();
  expect(screen.queryByRole('button')).toBeNull();
  view.rerender(<Validation {...context} page="decision" j={state} />);
  expect(screen.queryByText(/Estimate time and cost|capacity|monthly cost/i)).toBeNull();
});
test('a request for more evidence does not open an empty task editor or accept the same finding twice', () => {
  const go = jest.fn();
  const finding = {
    time: 1,
    command: 'a',
    version: 1,
    kind: 'finding',
    data: { review: 'report', step: 0, index: 0, text: 'Observation' },
  };
  const output = {
    nextAction: 'request-evidence',
    evidenceRefs: ['e1'],
    suggestedOutcome: 'Which workflow?',
    why: 'Unknown impact',
    steps: [],
  };
  const suggestion = {
    time: 2,
    command: 'b',
    version: 2,
    kind: 'assistance',
    data: { task: 'journey-plan', status: 'draft', output },
  };
  const state = {
    ...j,
    flags: { ...j.flags, assistance: true },
    version: 2,
    entries: [finding, suggestion],
  };
  const view = { ...context, j: state, go, page: 'suggestion' };
  const item = { step: 1, focus: 'a', reason: 'SEVERITY', check: 'Check the import' };
  const review = {
    ref: 'report',
    productId: 'one',
    scanId: null,
    started: true,
    outcome: 'completed',
    deadline: null,
    expiresAt: Date.now() + 300000,
    jobState: 'completed',
    evidenceIds: [],
    evidence: {},
    timeline: [],
    evidenceUpdates: [item],
  };
  const { rerender } = render(<Assist {...view} review={review} />);
  expect(screen.queryByText('Review and edit')).toBeNull();
  fireEvent.click(screen.getByText('Add evidence'));
  expect(go).toHaveBeenCalledWith('fact');
  const more = {
    ...review,
    evidenceUpdates: [item, { ...item, step: 2, check: 'Check the upload' }],
  };
  rerender(<Assist {...view} review={more} />);
  fireEvent.click(screen.getByText('Review another finding'));
  expect(go).toHaveBeenCalledWith('plan:2');
  rerender(<Work {...view} page="plan" review={more} source={suggestion} />);
  fireEvent.mouseDown(screen.getByRole('combobox', { name: /Saved observation/ }));
  expect(screen.queryByText(/Check the import/)).toBeNull();
  expect(screen.getByText(/Check the upload/)).toBeVisible();
});
const offer: Offer = {
  recipient: 'test',
  role: 'Business analyst',
  mode: 'review',
  name: 'Analyst',
  currency: 'USD',
  revision: 1,
  availability: 'AVAILABLE',
  language: 'English',
  timezone: 'UTC',
  updated: 1,
  window: 'Tomorrow',
  valid: '2099-01-01',
  deliverable: 'One page',
  terms: 'No extras',
  basis: 'hourly',
  min: 6000,
  max: 9000,
};
test('matches the current commitment even before a product exists', () => {
  expect(roleFor(j, 'goal')).toBe('Business analyst');
  expect(roleFor(j, 'goal', 'Can I collect sensitive data?')).toBe('Security engineer');
  expect(roleFor(j, 'goal', 'How should I approach sales?')).toBe('Business developer');
  expect(roleFor(j, 'followup')).toBe('Operations specialist');
  expect(roleFor(j, 'proof')).toBe('DevOps engineer');
  expect(roleFor(j, 'fact')).toBe('Market researcher');
  expect(roleFor(j, 'plan')).toBe('Product designer');
});
test('plan help follows the selected finding, not unrelated findings or the launch goal', () => {
  const performance = { version: 1, command: 'p', kind: 'finding', time: 1,
    data: { citations: [{ topic: 'PERFORMANCE' }] } };
  const code = { version: 2, command: 'c', kind: 'finding', time: 2,
    data: { text: 'Check database rollback in development' } };
  const source = { version: 3, command: 's', kind: 'assistance', time: 3,
    data: { task: 'journey-plan', refs: ['e2'] } };
  const journal = { ...j, entries: [performance, code, source], version: 3 };
  render(<SupportHint {...context} page="plan" question="Ready for release?" j={journal} source={source} />);
  expect(screen.getByText('Software engineer')).toBeVisible();
  expect(roleFor({ ...journal, entries: [performance] }, 'plan')).toBe('Performance engineer');
  expect(roleFor({ ...journal, entries: [{ ...code, data: { topic: 'DEPLOYMENT' } }] }, 'plan'))
    .toBe('DevOps engineer');
});
test('no invented prices, no stale offers, one current match', () => {
  expect(estimate({ ...offer, basis: 'quote' })).toBe('Quote needed');
  const { rerender } = render(
    <SupportHint
      {...context}
      j={{
        ...j,
        offers: [
          { ...offer, valid: '2020-01-01' },
          { ...offer, availability: 'UNAVAILABLE' },
        ],
      }}
      question=""
    />
  );
  expect(screen.getByText(/No current offer/)).toBeVisible();
  rerender(
    <SupportHint
      {...context}
      j={{ ...j, offers: [offer, { ...offer, basis: 'fixed', min: 5000, max: 5000 }] }}
      question=""
    />
  );
  expect(screen.getByText('$50.00 USD')).toBeVisible();
  expect(screen.queryByText(/90.00/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('See help options'));
  expect(context.go).toHaveBeenCalledWith('help');
  expect(context.save).not.toHaveBeenCalled();
});
test('over-budget quote stays unapproved; revision is explicit', () => {
  render(
    <Reply
      {...context}
      j={{ ...j, offers: [offer] }}
      brief={{
        id: 'one',
        recipient: 'test',
        version: 2,
        state: 'quoted',
        brief: {
          mode: 'review',
          question: 'Which buyer?',
          output: 'A profile',
          due: '2099-01-01',
          offer,
          ceiling: 6000,
        },
        quote: {
          scope: 'Two profiles',
          total: 8000,
          currency: 'USD',
          due: '2099-01-01',
          valid: '2099-01-01',
        },
      }}
    />
  );
  expect(screen.getByText('Agree to this quote')).toBeDisabled();
  fireEvent.click(screen.getByText('Request a revision'));
  expect(context.save).toHaveBeenCalledWith(
    'response',
    expect.objectContaining({ action: 'revise', version: 2 }),
    'responses'
  );
});
test('partial checks and low scores do not claim launch readiness', () => {
  const args = {
    hasProduct: true,
    hasEvidenceContext: true,
    productHealthScore: 95,
    scannerReadinessScore: 95,
    blockerCount: 0,
    improvementCount: 0,
    criticalCount: 0,
    openFindingCount: 0,
    mappedFindingCount: 0,
    completedTools: 1,
    totalTools: 2,
  };
  expect(buildOwnerLaunchStatus(args).label).toBe('Evidence needed');
  expect(buildOwnerLaunchStatus({ ...args, completedTools: 0, totalTools: 0 }).label).toBe(
    'Evidence needed'
  );
  expect(buildOwnerLaunchStatus({ ...args, criticalCount: 1 }).label).toBe('Not ready');
  expect(
    buildOwnerLaunchStatus({ ...args, completedTools: 2, scannerReadinessScore: 10 }).headline
  ).not.toContain('0 improvements');
});
test('an agreed quote is counted once, separately from estimates and other currencies', () => {
  const quote = {
    scope: 'Two questions',
    total: 8000,
    currency: 'USD',
    due: '2099-01-01',
    valid: '2099-01-01',
  };
  const brief = {
    id: 'a',
    version: 2,
    recipient: 'test',
    state: 'agreed',
    quote,
    brief: { mode: 'review', question: 'Who pays?', output: 'Buyer', due: '2099-01-01', offer },
  };
  const totals = consultationTotals([
    brief,
    brief,
    {
      ...brief,
      state: 'sent',
      id: 'b',
      brief: { ...brief.brief, offer: { ...offer, currency: 'EUR' } },
    },
  ]);
  expect(totals.get('USD')).toEqual({ min: 0, max: 0, unknown: 0, agreed: 8000 });
  expect(totals.get('EUR')).toEqual({ min: 6000, max: 9000, unknown: 0, agreed: 0 });
});
test('plan dependency cannot be omitted from approvals', () => {
  const steps = [
    { ref: 'first', dependsOn: [], title: 'First', assignee: 'Me', proof: 'Notes' },
    { ref: 'second', dependsOn: ['first'], title: 'Second', assignee: 'Me', proof: 'Details' },
  ];
  render(
    <Work
      {...context}
      page="preview"
      j={{
        ...j,
        version: 2,
        entries: [{ version: 2, command: 'two', kind: 'preview', time: 1, data: { steps } }],
      }}
    />
  );
  const button = screen.getByText('Approve selected work');
  fireEvent.click(screen.getByLabelText('Include second'));
  expect(button).toBeDisabled();
  fireEvent.click(screen.getByLabelText('Include first'));
  expect(button).toBeEnabled();
});
