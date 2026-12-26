import { render, screen, fireEvent } from '@testing-library/react';
import { Validation } from '../journey/Validation';
import { History, Overview } from '../journey/Overview';
import BusinessAssessment from '../journey/BusinessAssessment';
import Assist from '../journey/Assist';
import { DecisionSummary, reportText } from '../journey/Outcomes';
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
  expect(container).toBeEmptyDOMElement();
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

test('old AI instructions cannot send a founder into a test editor', () => {
  const go = jest.fn();
  const retired = entry(7, 'assistance', {
    task: 'journey-next',
    status: 'draft',
    output: { nextAction: 'prepare-test', suggestedOutcome: 'Track an experiment' },
  });
  const saved = {
    ...j,
    entries: [...j.entries, retired],
    version: 7,
    flags: { ...j.flags, assistance: true },
  };
  const ctx = { j: saved, go, busy: false, save: jest.fn() };
  const { rerender } = render(<Overview {...ctx} page="home" />);
  expect(screen.queryByText('Review suggestion')).toBeNull();
  rerender(<Assist {...ctx} page="suggestion" />);
  expect(screen.queryByText(/Track an experiment/)).toBeNull();
  fireEvent.click(screen.getByText('Back to review'));
  expect(go).toHaveBeenCalledWith('home');
});

test('a failed suggestion cannot promote an attached outcome', () => {
  const advice = entry(7, 'assistance', {
    status: 'failed',
    output: {
      nextAction: 'review-results',
      why: 'Not confirmed',
      suggestedOutcome: 'Launch now',
      evidenceRefs: [],
    },
  });
  const journal = {
    ...j,
    flags: { ...j.flags, assistance: true },
    entries: [...j.entries, advice],
    version: 7,
  };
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

test('old results are history only and new questions do not carry old estimates', () => {
  const ctx = { j, go: jest.fn(), save: jest.fn(), busy: false };
  const { rerender } = render(<Overview {...ctx} page="home" />);
  expect(screen.queryByText(/2 of 8|4 of 8/)).toBeNull();
  expect(screen.queryByText(/420 min over|running costs/i)).toBeNull();
  rerender(<History {...ctx} page="entry" source={j.entries[4]} />);
  expect(screen.getByText('Private vendor')).toBeVisible();
  expect(screen.queryByRole('button')).toBeNull();
  rerender(<Overview {...ctx} page="steps" />);
  expect(screen.queryByText(/test|trial|record results|customer task|time and cost/i)).toBeNull();
  rerender(<History {...ctx} page="entry" source={j.entries[2]} />);
  expect(screen.getByText(/2 of 8/)).toBeVisible();
  expect(screen.queryByRole('button')).toBeNull();
  rerender(
    <Overview
      {...ctx}
      j={{ ...j, entries: [...j.entries, entry(7, 'goal')], version: 7 }}
      page="home"
    />
  );
  expect(screen.queryByText(/420 min over/)).toBeNull();
  fireEvent.click(screen.getByText('Customers and competitors'));
  fireEvent.click(screen.getByText('Competitors'));
  expect(ctx.go).toHaveBeenCalledWith('alternative');
});

test('an idea and an editable business question save with the existing scope, without starting paid work', () => {
  const save = jest.fn();
  render(
    <Validation
      j={{ ...j, id: null, entries: [] }}
      page="goal"
      go={jest.fn()}
      busy={false}
      save={save}
    />
  );
  fireEvent.change(screen.getByRole('textbox', { name: /thinking of building/ }), {
    target: { value: 'Studio bookings' },
  });
  expect(screen.queryByText('Running costs')).toBeNull();
  fireEvent.click(screen.getByText('Question ideas'));
  fireEvent.click(screen.getByText('Customers'));
  fireEvent.click(screen.getByText('Competitors'));
  fireEvent.click(screen.getByRole('button', { name: /Save and continue/ }));
  expect(save).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledWith(
    'goal',
    expect.objectContaining({
      goal: 'Studio bookings\nWhy switch from the alternatives?',
      revision: 'Idea',
      audience: 'Not sure yet',
    })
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

test.each([
  ['alternative', 'alternative', 'fact'],
  ['demand', 'demand', 'fact'],
])(
  'assistance from %s requires a source and saves only an edited next step',
  (origin, topic, kind) => {
    const ctx = { origin, save: jest.fn(), go: jest.fn(), busy: false };
    const source = entry(7, kind, {
      topic,
      source: 'Interview',
      text: 'One studio',
      period: 'May',
      basis: 'forecast',
    });
    const active = {
      ...j,
      flags: { ...j.flags, assistance: true, assessment: true },
      entries: [j.entries[0]!, source],
      version: 7,
    };
    const { rerender } = render(<Assist page="assist" j={active} {...ctx} />);
    const send = screen.getByText('Send selected context to LoomAI');
    expect(send).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(send);
    expect(ctx.save).toHaveBeenCalledWith(
      'assistance',
      {
        task: 'journey-assess',
        topic,
        refs: ['e7'],
        confirm: true,
      },
      'suggestion'
    );
    const draft = entry(8, 'assistance', {
      task: 'journey-assess',
      status: 'draft',
      topic,
      output: {
        topic,
        evidenceRefs: ['e7'],
        why: 'One source',
        nextAction: 'hold',
        unknowns: [],
        suggestedOutcome: 'Ask a studio',
      },
    });
    rerender(
      <Assist
        page="suggestion"
        j={{ ...active, entries: [...active.entries, draft], version: 8 }}
        {...ctx}
      />
    );
    fireEvent.change(screen.getByLabelText('My next step'), {
      target: { value: 'Ask the booking lead' },
    });
    fireEvent.click(screen.getByText('Save my next step'));
    expect(ctx.save).toHaveBeenLastCalledWith(
      'keep',
      { version: 8, nextStep: 'Ask the booking lead' },
      origin
    );
    expect(ctx.save).toHaveBeenCalledTimes(2);
  }
);

test('business assessment separates the question, scoped notes and current AI evidence', () => {
  const go = jest.fn(),
    save = jest.fn();
  const view = (entries: Entry[], enabled = true) => (
    <BusinessAssessment
      page="alternative"
      j={{
        ...j,
        version: entries.at(-1)?.version || 0,
        entries,
        flags: { ...j.flags, assistance: enabled },
      }}
      go={go}
      save={save}
      busy={false}
    />
  );
  const note = entry(7, 'fact', {
    topic: 'alternative',
    source: 'Interview',
    text: 'They invoice manually',
    limits: 'Would they switch?',
    direction: 'supports',
  });
  const ai = entry(8, 'assistance', {
    task: 'journey-next',
    status: 'draft',
    output: { evidenceRefs: ['e7'], suggestedOutcome: 'Check the switching cost' },
  });
  const { rerender } = render(view([note, entry(8, 'goal')], false));
  expect(screen.queryByText('They invoice manually')).toBeNull();
  expect(screen.queryByText('Ask LoomAI')).toBeNull();
  fireEvent.click(screen.getByText('Add evidence'));
  expect(go).toHaveBeenCalledWith('fact:alternative');
  rerender(view([note, ai]));
  expect(screen.getByText('Check the switching cost')).toBeVisible();
  expect(screen.getByText('Would they switch?')).toBeVisible();
  fireEvent.click(screen.getByText('View source'));
  expect(go).toHaveBeenCalledWith('entry:7');
  rerender(view([note, ai, entry(9, 'fact', { topic: 'alternative', direction: 'contradicts' })]));
  expect(screen.getByText('The evidence is mixed.')).toBeVisible();
  expect(screen.queryByText('Check the switching cost')).toBeNull();
  rerender(view([note, entry(8, 'assistance', { task: 'journey-next', status: 'failed' })]));
  expect(screen.getByText(/No new LoomAI assessment/)).toBeVisible();
  expect(save).not.toHaveBeenCalled();
});
