import { fireEvent, render, screen } from '@testing-library/react';
import Assist from '../journey/Assist';
import type { Entry, Fields, Journey } from '../journey/journey';
import {
  linked,
  matchesNote,
  nextNote,
  taskSummary,
  noteStatus,
  reviewNotes,
  verified,
} from '../technical/reviewNotes';
import { LaunchLink, WorkPriority } from '../technical/PlanPriority';
import { riskGroups } from '../technical/Findings';
import { noteReturn, reviewsFor } from '../technical/reviews';
import type { ScannerRiskThread } from '../types';
import type { ReviewReport } from '../review/reviewModel';
import { suggestedService } from '../technical/FixAssignment';
import { improvementPlan } from '../technical/improvement';
import type { Work } from '../talent/model';

const saved = (version: number, kind: string, data: Fields): Entry => ({
  version,
  command: 'cmd' + version,
  time: Date.now(),
  kind,
  data,
});
const note = saved(2, 'finding', {
  review: 'r',
  step: 0,
  index: 0,
  text: 'One slow link',
  identity: 'one',
  planningEligible: false,
  adviceEligible: true,
});
function journal(): Journey {
  return {
    product: 'product',
    id: 'j',
    version: 3,
    flags: {
      enabled: true,
      drafts: true,
      assistance: true,
      help: false,
      execution: true,
      reassessment: false,
    },
    linkedServices: {
      '3:t1': {
        module: 'm',
        workspace: 'w',
        service: 's',
        serviceName: 'Query help',
        workspaceName: 'Pilot',
      },
    },
    entries: [
      saved(1, 'goal', { revision: 'old', goal: 'Is the report ready?' }),
      note,
      saved(3, 'apply', {
        revision: 'old',
        scope: 1,
        steps: [
          {
            ref: 't1',
            kind: 'fix',
            workspace: 'w',
            service: 's',
            title: 'Fix',
            evidenceRefs: ['e2'],
          },
          { ref: 't2', kind: 'test', technicalCheck: true, title: 'Measure', evidenceRefs: ['e2'] },
        ],
        receipts: {
          t1: { state: 'assigned', module: 'm', workspace: 'w', milestones: ['one'], risks: [] },
          t2: { state: 'brief-ready' },
        },
      }),
    ],
    milestones: { one: { status: 'ACCEPTED', title: 'Fix', changed: false } },
  };
}
test('service and milestone are not proof and replacing a service breaks the assignment', () => {
  const j = journal();
  const notes = reviewNotes(j);
  expect(notes).toHaveLength(1);
  const n = notes[0]!;
  expect(n.tasks).toHaveLength(2);
  expect(linked(n)?.workspace).toBe('w');
  expect(matchesNote(n, 'Needs verification')).toBe(true);
  expect(verified(n)).toBe(false);
  j.linkedServices!['3:t1']!.module = 'new';
  const historical = reviewNotes(j)[0]!;
  expect(linked(historical)).toBeUndefined();
  expect(noteStatus(historical)).toBe('Check assignment');
});
test('one action-plan priority opens the precise finding with its own checks and return route', () => {
  const j = journal();
  const n = nextNote(reviewNotes(j))!;
  expect(taskSummary(n)).toBe('2 checks left · Query help · Pilot · No service lead');
  render(
    <>
      <WorkPriority product="product" note={n} />
      <LaunchLink j={j} from="plan" />
    </>
  );
  expect(screen.getByRole('link', { name: 'Open finding' })).toHaveAttribute(
    'href',
    reviewsFor('product').note('one') + '&origin=plan'
  );
  expect(screen.getByRole('link', { name: /Launch decision/ })).toHaveAttribute(
    'href',
    '/products/product/journey?step=decision&from=plan'
  );
  j.entries.push(saved(4, 'goal', { revision: 'next' }));
  expect(nextNote(reviewNotes(j))).toBeUndefined();
});
test('both tasks need comparable evidence and a later reopened result wins', () => {
  const j = journal();
  const proof = { work: 3, status: 'fixed', target: 'old', fact: 4, comparable: true };
  j.entries.push(
    saved(4, 'fact', {
      date: new Date().toISOString().slice(0, 10),
      topic: 'delivery',
      direction: 'supports',
      kind: 'observed',
    }),
    saved(5, 'proof', { ...proof, step: 't1' })
  );
  expect(verified(reviewNotes(j)[0]!)).toBe(false);
  expect(improvementPlan(j, reviewNotes(j)).done).toHaveLength(0);
  j.entries.push(saved(6, 'proof', { ...proof, step: 't2' }));
  expect(improvementPlan(j, reviewNotes(j)).done).toHaveLength(1);
  expect(noteStatus(reviewNotes(j)[0]!)).toBe('Confirmed manually');
  expect(nextNote(reviewNotes(j))).toBeUndefined();
  j.readiness = { staleChecks: ['3:t2'], outstanding: 1, pilot: false, proceed: false };
  expect(improvementPlan(j, reviewNotes(j)).done).toHaveLength(0);
  expect(taskSummary(nextNote(reviewNotes(j))!)).toMatch(/^1 check left/);
  delete j.readiness;
  j.entries.push(saved(7, 'proof', { ...proof, status: 'reopened', step: 't1' }));
  expect(noteStatus(reviewNotes(j)[0]!)).toBe('Reopened');
  expect(improvementPlan(j, reviewNotes(j)).first?.id).toBe('one');
  expect(matchesNote(reviewNotes(j)[0]!, 'Fixed')).toBe(false);
});
test('overview uses only a current owned request and never counts delivery acceptance as proof', () => {
  const j = journal();
  const notes = reviewNotes(j);
  const work = {
    mine: true,
    product: 'product',
    finding: 'one',
    state: 'ACCEPTED',
    workspace: 'w',
  } as Work;
  expect(
    improvementPlan(j, notes, [
      { ...work, mine: false },
      { ...work, product: 'elsewhere' },
      { ...work, state: 'CANCELLED' },
    ]).requestByNote.size
  ).toBe(0);
  const result = improvementPlan(j, notes, [work]);
  expect(result.requestByNote.get('one')).toBe(work);
  expect(result.active).toHaveLength(1);
  expect(result.done).toHaveLength(0);
  j.entries.push(saved(4, 'goal', { revision: 'new' }));
  expect(improvementPlan(j, reviewNotes(j)).current).toHaveLength(0);
});
test('use a LoomAI selection only from this shortlist, never after deferral or opt-out', () => {
  const j = journal();
  const suggestion = (id: string) =>
    ({
      id,
      record: {},
      title: id,
      tasks: [],
      suggestion: {},
      saved: { result: 'complete' },
    }) as unknown as ReturnType<typeof reviewNotes>[number];
  const first = suggestion('a'),
    second = suggestion('b');
  j.improvement = {
    snapshot: 'local',
    candidates: ['a', 'b'],
    shortlist: ['a', 'b'],
    advice: { status: 'draft', finding: 'b' },
  };
  expect(improvementPlan(j, [first, second]).first).toBe(second);
  j.optedOut = true;
  expect(improvementPlan(j, [first, second]).first).toBe(first);
  j.optedOut = false;
  second.disposition = 'later';
  expect(improvementPlan(j, [first, second]).recommended).toBe(false);
  delete second.disposition;
  j.improvement.advice = { status: 'draft', finding: 'unrelated' };
  expect(improvementPlan(j, [first, second]).first).toBe(first);
});
test('retained evidence does not imply access to an expired, pending or unrelated report', () => {
  const j = journal();
  const report = {
    productId: j.product,
    ref: 'r',
    expiresAt: Date.now() + 60000,
    outcome: 'completed',
    sourceUpdates: [
      { topic: 'PERFORMANCE', findings: [{ title: 'New title', recommendation: 'Do less work' }] },
    ],
  } as ReviewReport;
  expect(reviewNotes(j, [report])[0]?.title).toBe('New title');
  for (const change of [
    { expiresAt: 0 },
    { awaitingFinal: true },
    { outcome: 'partial' },
    { productId: 'someone-else' },
    { archived: true },
  ]) {
    expect(reviewNotes(j, [{ ...report, ...change }])[0]?.title).toBe('One slow link');
  }
});
test('the saved review supersedes its live report and never crosses a product boundary', () => {
  const j = journal();
  j.entries = [];
  const retained = {
    productId: 'product',
    ref: 'r',
    origin: 'chat' as const,
    result: 'complete' as const,
    startedAt: 12,
    sourceUpdates: [
      {
        topic: 'SK_TEAM_QUERY_LOAD' as const,
        focus: [],
        identities: ['one'],
        findings: [
          {
            file: 1,
            path: 'api/Teams.java',
            line: 21,
            title: 'Missing limit',
            recommendation: 'Page the list',
            confidence: 'high',
            priority: 'medium',
            service: 'Query optimization',
            reason: 'All rows',
            impact: 'Slow',
            verify: 'Count rows',
          },
        ],
      },
    ],
  };
  j.savedReviews = [retained, { ...retained, productId: 'other', ref: 'private' }];
  const report = {
    ...retained,
    expiresAt: Date.now() + 60000,
    outcome: 'completed',
  } as unknown as ReviewReport;
  const items = reviewNotes(j, [report]);
  expect(items).toHaveLength(1);
  const item = items[0]!;
  expect(matchesNote(item, 'AI suggestions')).toBe(true);
  expect(item.saved?.origin).toBe('chat');
  const service = { id: 'query', slug: 'query-optimization', name: 'SQL' };
  expect(suggestedService(item, [service])).toEqual(service);
  expect(suggestedService(item, [service, { ...service, id: 'second' }])).toBeUndefined();
  const nextCommit = {
    ...retained,
    ref: 'new',
    sourceUpdates: [{ ...retained.sourceUpdates[0]!, identities: ['two'] }],
  };
  j.savedReviews = [retained, { ...retained, ref: 'repeat' }, nextCommit];
  expect(reviewNotes(j).map(n => n.id)).toEqual(['one', 'two']);
  j.entries.push(
    saved(1, 'finding', {
      identity: 'one',
      text: 'Accepted limit',
      review: 'repeat',
      step: 0,
      index: 0,
    })
  );
  const accepted = reviewNotes(j)[0]!;
  expect(accepted.title).toBe('Missing limit');
  expect(accepted.note?.data.text).toBe('Accepted limit');
  expect(accepted.suggestion).toBeUndefined();
  j.entries = [];
  j.savedReviews = [];
  expect(reviewNotes(j, [{ ...report, retainsFindings: true }])).toHaveLength(0);
  j.savedReviews = [{ ...retained, result: 'pending' }];
  expect(noteStatus(reviewNotes(j, [report])[0]!)).toBe('Awaiting final review');
  j.savedReviews = [{ ...retained, result: 'incomplete' }];
  expect(noteStatus(reviewNotes(j)[0]!)).toBe('Incomplete review');
});

test('a grouped scanner summary never merges underlying rows or different priorities and assignments', () => {
  const risk = {
    sourceRuleId: 'size',
    severity: 'INFO',
    currentState: 'NEW',
    sourceTool: 'Files',
    id: '1',
  } as ScannerRiskThread;
  const groups = riskGroups([
    risk,
    { ...risk, id: '2' },
    { ...risk, id: '3', severity: 'HIGH' },
    { ...risk, id: '4', workspaceId: 'w' },
  ]);
  expect(groups.map(group => group.map(r => r.id))).toEqual([['1', '2'], ['3'], ['4']]);
});
test('advice preselects only the opened note and cannot be sent after unchecking it', () => {
  const j = journal();
  const save = jest.fn();
  const props = { j, note, busy: false, go: jest.fn(), save, page: 'assist' };
  const view = render(<Assist {...props} />);
  const send = screen.getByText('Send selected context to LoomAI');
  fireEvent.click(send);
  expect(save).toHaveBeenCalledWith(
    'assistance',
    { refs: ['e2'], task: 'journey-next', confirm: true },
    'suggestion'
  );
  fireEvent.click(screen.getByRole('checkbox'));
  expect(send).toBeDisabled();
  expect(screen.getByText('Add observation')).toBeVisible();
  j.entries.push(
    saved(4, 'assistance', {
      task: 'journey-next',
      status: 'draft',
      refs: ['e2'],
      needsReview: true,
      output: { suggestedOutcome: 'Send journey.v1 facts' },
    })
  );
  view.rerender(<Assist {...props} j={{ ...j, version: 4 }} page="suggestion" />);
  expect(screen.getByText(/may not match/)).toBeVisible();
  expect(screen.getByText('Send journey.v1 facts')).not.toBeVisible();
  expect(screen.queryByText('Review next step')).toBeNull();
});
test('a previous recommendation cannot follow the owner to another finding', () => {
  const j = journal();
  const draft = saved(4, 'assistance', {
    task: 'journey-next',
    status: 'draft',
    refs: ['e3'],
    output: { suggestedOutcome: 'Different issue' },
  });
  j.entries.push(draft);
  render(
    <Assist
      j={{ ...j, version: 4 }}
      note={note}
      page="suggestion"
      busy={false}
      go={jest.fn()}
      save={jest.fn()}
    />
  );
  expect(screen.getByText(/no current recommendation for this finding/)).toBeVisible();
  expect(screen.queryByText('Different issue')).toBeNull();
});
test('the return path preserves service context and filters but cannot point outside the selected product', () => {
  const href = noteReturn(
    reviewsFor('selected'),
    'e1',
    new URLSearchParams({
      space: 'w',
      item: 'm',
      show: 'Fixed',
      page: '2',
      origin: 'https://other.invalid',
      tab: 'share',
      product: 'other',
    })
  );
  expect(href).toBe(
    '/products/selected?tab=findings&view=risks&show=Fixed&page=2&note=e1&space=w&item=m'
  );
});
