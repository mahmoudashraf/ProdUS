import { render, screen, fireEvent } from '@testing-library/react';
import { estimate, roleFor, type Context, type Journey, type Offer } from '../journey/journey';
import { SupportHint } from '../journey/Support';
import { Reply } from '../journey/Reply';
import { Work } from '../journey/Work';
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
  expect(roleFor(j, 'experiment')).toBe('Business developer');
  expect(roleFor(j, 'costs')).toBe('Operations specialist');
  expect(roleFor(j, 'proof')).toBe('DevOps engineer');
  expect(roleFor(j, 'fact')).toBe('Market researcher');
  expect(roleFor(j, 'plan')).toBe('Product designer');
});
test('no invented prices, no stale offers, one current match', () => {
  expect(estimate({ ...offer, basis: 'quote' })).toBe('Quote needed');
  const { rerender } = render(
    <SupportHint
      {...context}
      j={{ ...j, offers: [{ ...offer, valid: '2020-01-01' }] }}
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
