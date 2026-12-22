import { render, screen, fireEvent } from '@testing-library/react';
import { Validation } from '../journey/Validation';
import { Overview } from '../journey/Overview';
import Assist from '../journey/Assist';
import { CustomerTrial, DecisionSummary, OutcomeRows, reportText } from '../journey/Outcomes';
import { type Journey, type Entry, type Fields } from '../journey/journey';

const entry = (version: number, kind: string, data: Fields = {}): Entry => ({
  version,
  kind,
  data,
  command: String(version),
  time: 0,
});
const j: Journey = {
  id: 'current',
  product: null,
  version: 6,
  flags: {
    enabled: true,
    help: false,
    drafts: true,
    execution: true,
    assistance: false,
    reassessment: false,
  },
  entries: [
    entry(1, 'goal', { audience: 'Studios', revision: 'Pilot', goal: 'Private question' }),
    entry(2, 'start'),
    entry(3, 'result', { converted: 2, reached: 8, status: 'limited-trial' }),
    entry(4, 'trial', { attempts: 8, assisted: 2, unaided: 4, failed: 2 }),
    entry(5, 'costs', { base: { over: 420 }, sources: 'Private vendor' }),
    entry(6, 'decision', { next: '2027-01-01', reason: 'Private reason' }),
  ],
  safeSummary: { outcome: 'limited-pilot', asOf: Date.UTC(2026, 11, 21) },
};

test('incident return opens a matching observation, and a new goal never reuses old samples', () => {
  const ctx = { j, go: jest.fn(), busy: false, save: jest.fn() };
  const { container, rerender } = render(<Validation {...ctx} page="fact" origin="incident" />);
  expect(container.querySelector('[name="topic"]')).toHaveValue('incident');
  expect(container.querySelector('[name="kind"]')).toHaveValue('observed');
  const updated = { ...j, entries: [...j.entries, entry(7, 'goal')], version: 7 };
  rerender(<Validation {...ctx} j={updated} page="result" />);
  expect(screen.getByText('Prepare a test first')).toBeVisible();
  rerender(<DecisionSummary {...ctx} j={updated} page="summary" />);
  expect(screen.queryByText('Download summary')).not.toBeInTheDocument();
});

test('a suggestion to review results opens the exact saved record, not a new blank submission', () => {
  const go = jest.fn();
  const advice = entry(7, 'assistance', {
    status: 'draft',
    task: 'journey-interpret',
    output: {
      nextAction: 'review-results',
      evidenceRefs: ['e3'],
      why: 'Limited data',
      suggestedOutcome: 'Check repeat use',
    },
  });
  const journal = {
    ...j,
    flags: { ...j.flags, assistance: true },
    entries: [...j.entries, advice],
    version: 7,
  };
  render(<Assist j={journal} page="suggestion" busy={false} go={go} save={jest.fn()} />);
  fireEvent.click(screen.getByText('View saved results'));
  expect(go).toHaveBeenCalledWith('entry:3');
});

test('a failed suggestion cannot promote an attached outcome', () => {
  const advice = entry(7, 'assistance', {
    status:'failed', output:{nextAction:'review-results',why:'Not confirmed',suggestedOutcome:'Launch now',evidenceRefs:[]},
  });
  const journal = {...j, flags:{...j.flags,assistance:true}, entries:[...j.entries,advice], version:7};
  render(<Assist j={journal} page="suggestion" busy={false} go={jest.fn()} save={jest.fn()} />);
  expect(screen.queryByText('Launch now')).not.toBeInTheDocument();
  expect(screen.getByText(/could not be confirmed/)).toBeVisible();
});

test('an unrelated proof or dismissed suggestion does not send an active pilot back to discovery', () => {
  const go = jest.fn();
  const entries = [
    ...j.entries,
    entry(7, 'followup', { decision: 6, signals: ['incident'], next: 'incident' }),
    entry(8, 'proof'),
  ];
  const pilot = {
    ...j,
    version: 8,
    entries,
    flags: { ...j.flags, assistance: true },
    next: 'Check the customer impact before expanding.',
  };
  render(<Overview j={pilot} page="home" go={go} busy={false} save={jest.fn()} />);
  fireEvent.click(screen.getByText('Record incident details'));
  expect(go).toHaveBeenCalledWith('fact:incident');
  expect(screen.getByText('Ask LoomAI')).toBeVisible();
});

test('purchase, delivery and capacity lead to independent records for this version only', () => {
  const go = jest.fn();
  const { rerender } = render(<OutcomeRows j={j} go={go} />);
  for (const name of [/2 of 8 met/, /4 of 8 finished without help/, /420 min over/])
    fireEvent.click(screen.getByRole('button', { name }));
  expect(go.mock.calls).toEqual([['entry:3'], ['trial'], ['calculated']]);
  const updated = { ...j, entries: [...j.entries, entry(7, 'goal')], version: 7 };
  rerender(<OutcomeRows j={updated} go={go} />);
  expect(screen.getByText('No offer tested yet')).toBeVisible();
  expect(screen.getByText('Customer task not measured')).toBeVisible();
  expect(screen.getByText('Time and cost not estimated')).toBeVisible();
});

test('inconsistent assisted totals are corrected without losing a manual observation', () => {
  const save = jest.fn();
  const { container } = render(
    <CustomerTrial j={j} page="trial" go={jest.fn()} busy={false} save={save} />
  );
  const set = (key: string, value: string) =>
    fireEvent.change(container.querySelector('[name="' + key + '"]')!, { target: { value } });
  for (const [k, v] of Object.entries({
    attempts: '4',
    completed: '2',
    assisted: '3',
    task: 'Deliver',
    notes: 'Slow',
    source: 'Studio',
  }))
    set(k, v);
  fireEvent.click(screen.getByText('Save task results'));
  expect(screen.getByRole('alert')).toHaveTextContent('Assisted completions');
  expect(save).not.toHaveBeenCalled();
  set('assisted', '1');
  fireEvent.click(screen.getByText('Save task results'));
  expect(save).toHaveBeenCalledWith(
    'trial',
    expect.objectContaining({ task: 'Deliver', scope: 1, completed: 2, assisted: 1 })
  );
});

test('public summary contains no free text and a withdrawn decision cannot schedule a reminder', () => {
  const renderSummary = (journal: Journey) => (
    <DecisionSummary j={journal} page="summary" go={jest.fn()} busy={false} save={jest.fn()} />
  );
  const { rerender } = render(renderSummary(j));
  const url = decodeURIComponent(
    screen.getByRole('link', { name: 'Download summary' }).getAttribute('href')!
  );
  expect(url).toContain('This is not a verified release');
  expect(url).not.toContain('Private');
  expect(reportText({ ...j, safeSummary: { outcome: 'Private text', asOf: 0 } })).toBe('');
  expect(screen.getByText('Remind me when I return')).toBeVisible();
  rerender(renderSummary({ ...j, closed: true, safeSummary: { outcome: 'withdraw', asOf: 0 } }));
  expect(screen.queryByText('Remind me when I return')).toBeNull();
  expect(screen.queryByText('Review pilot results')).toBeNull();
});
