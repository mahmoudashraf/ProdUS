import { expect, it, jest } from '@jest/globals';
import '@testing-library/jest-dom/jest-globals';
import { fireEvent, render, screen } from '@testing-library/react';

import { FormMemory } from '../journey/Controls';
import type { Context, Entry, Fields, Journey } from '../journey/journey';
import { proofTopics } from '../journey/WorkProof';
import { Work } from '../journey/Work';

const time = Date.parse('2025-12-10T23:59:59Z');
function entry(version: number, kind: string, data: Fields): Entry {
  return { version, kind, data, time: time + (version - 4) * 1000, command: 'c' + version };
}

const goal = entry(1, 'goal', { revision: 'rc2', goal: 'Can we start the pilot?' });
const repair = {
  ref: 'repair',
  kind: 'fix',
  title: 'Restore uploads',
  proof: 'Recover both files',
  assignee: 'Sam',
  dependsOn: [],
  workspace: 'pilot',
  workspaceName: 'Pilot',
  serviceName: 'Recovery service',
  route: 'workspace',
};
const trial = {
  ref: 'pilot',
  title: 'Run pilot',
  kind: 'test',
  assignee: 'Me',
  proof: 'Two paid trials',
  dependsOn: [],
  route: 'DIY',
};
const applied = entry(4, 'apply', {
  steps: [repair, trial, { ...trial, kind: 'operations', ref: 'ops', title: 'Time support' }],
  revision: 'rc2',
  scope: 1,
  receipts: {
    repair: { state: 'assigned', workspace: 'pilot', milestones: ['m1'], risks: [] },
    pilot: { state: 'brief-ready' },
    ops: { state: 'brief-ready' },
  },
});
function fact(version: number, text: string, changes: Fields = {}) {
  return entry(version, 'fact', {
    text,
    topic: 'delivery',
    kind: 'observed',
    direction: 'supports',
    date: '2025-12-10',
    source: 'Pilot logs',
    limits: 'Only two files',
    ...changes,
  });
}
const passed = fact(5, 'Restored both files');
const review = entry(6, 'proof', {
  work: 4,
  step: 'repair',
  target: 'rc2',
  comparable: true,
  fact: 5,
  status: 'fixed',
  coverage: 'Ran the recovery drill',
});
function context(...entries: Entry[]): Context {
  const j: Journey = {
    id: 'owner',
    product: 'demo',
    flags: {
      enabled: true,
      drafts: true,
      execution: false,
      help: false,
      assistance: false,
      reassessment: false,
    },
    entries: [goal, applied, ...entries],
    version: entries.at(-1)?.version ?? 4,
  };
  return { j, page: 'proof', proofTarget: '4:repair', busy: false, go: jest.fn(), save: jest.fn() };
}

it('routes code checks to technical proof, never to customer demand', () => {
  const finding = entry(2, 'finding', { text: 'Fetch just one row' });
  const step = { kind: 'test', evidenceRefs: ['e2'] };
  expect(proofTopics([goal, finding], step)).toEqual(['delivery', 'recovery']);
  expect(proofTopics([goal], { kind: 'test', observation: {} })).toEqual(['delivery', 'recovery']);
  expect(proofTopics([goal], { kind: 'test', technicalCheck: true })).toEqual([
    'delivery',
    'recovery',
  ]);
  // Unlinked, historical work keeps its original evidence type.
  expect(proofTopics([goal], { kind: 'test' })).toEqual(['demand', 'retention']);
});

function open(label: RegExp) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: label }));
}
function select(label: RegExp, name: string) {
  open(label);
  fireEvent.click(screen.getByRole('option', { name }));
}
const submit = () => screen.getByRole('button', { name: 'Record my review' });
const accept = () => screen.getByRole('checkbox', { name: /I checked the same version/ });
function cover() {
  fireEvent.change(screen.getByLabelText(/What did you verify/), {
    target: { value: 'Compared restored files' },
  });
}

it('opens the exact task from its receipt and compares the agreement with the linked milestone', () => {
  const ctx = context();
  ctx.j.milestones = {
    m1: { title: 'Recover one file', status: 'COMPLETED', changed: true },
    other: { title: 'Other workspace', status: 'PLANNED', changed: false },
  };
  const { rerender } = render(<Work {...ctx} page="apply" />);
  fireEvent.click(screen.getByRole('button', { name: /Check this task: Restore uploads/ }));
  expect(ctx.go).toHaveBeenCalledWith('proof:4:repair');
  rerender(<Work {...ctx} />);
  expect(screen.getByText('Agreed proof: Recover both files')).toBeVisible();
  expect(screen.getByText(/Version: rc2.*Owner: Sam.*Assigned: 2025-12-10/)).toBeVisible();
  expect(screen.getByText('Assigned to Recovery service')).toBeVisible();
  expect(screen.getByText('Milestone ID: m1')).toBeVisible();
  expect(screen.getByText(/Recover one file.*Completed.*milestone changed/)).toBeVisible();
  expect(screen.queryByText(/Other workspace/)).toBeNull();
  expect(screen.getByRole('link', { name: 'View milestones' })).toHaveAttribute(
    'href',
    '/products/demo?tab=workspaces&workspace=pilot&workspaceView=proof&workspaceProofView=steps'
  );
  expect(screen.getByText('Verification: Unverified')).toBeVisible();
  expect(submit()).toBeDisabled();
  fireEvent.click(screen.getByText('Add a new observation'));
  expect(ctx.go).toHaveBeenLastCalledWith('fact:proof:4:repair');
  expect(ctx.save).not.toHaveBeenCalled();
});

it('preserves the plain picker, the unselected fact route and the DIY proof options', () => {
  const ctx = context(
    fact(5, 'Two paid', { topic: 'demand' }),
    fact(6, 'Slow', { topic: 'operations' })
  );
  render(<Work {...ctx} proofTarget={undefined} />);
  fireEvent.click(screen.getByText('Add a new observation'));
  expect(ctx.go).toHaveBeenCalledWith('fact:proof');
  select(/Which task/, 'Run pilot · Two paid trials');
  expect(screen.getByText('DIY brief ready')).toBeVisible();
  select(/Evidence after assignment/, 'Two paid');
  open(/Outcome/);
  for (const name of ['Unverified', 'Still open', 'Fixed', 'New', 'Reopened']) {
    expect(screen.getByRole('option', { name })).toBeVisible();
  }
  fireEvent.click(screen.getByRole('option', { name: 'Fixed' }));
  cover();
  fireEvent.click(accept());
  expect(submit()).toBeEnabled();
  select(/Which task/, 'Time support · Two paid trials');
  expect(accept()).not.toBeChecked();
  expect(submit()).toBeDisabled();
  open(/Evidence after assignment/);
  expect(screen.queryByRole('option', { name: 'Two paid' })).toBeNull();
  expect(screen.getByRole('option', { name: 'Slow' })).toBeVisible();
});

it('requires a relevant observation saved after assignment and dated on or after its UTC day', () => {
  const ctx = context(
    passed,
    fact(6, 'Backdated', { date: '2025-12-09' }),
    fact(7, 'Wrong topic', { topic: 'demand' }),
    fact(8, 'Hearsay', { kind: 'owner-reported' }),
    fact(9, 'Unknown source', { kind: 'unknown' }),
    fact(10, 'Vendor promise', { kind: 'vendor-stated' }),
    fact(11, 'Future', { date: '2999-01-01' }),
    fact(12, 'Wrong revision', { revision: 'rc1' }),
    fact(13, 'Different goal', { scope: 2 }),
    fact(14, 'Missing date', { date: undefined })
  );
  ctx.j.entries.splice(1, 0, fact(2, 'Before assignment'));
  render(<Work {...ctx} />);
  open(/Evidence after assignment/);
  expect(screen.getAllByRole('option')).toHaveLength(2);
  fireEvent.click(screen.getByRole('option', { name: 'Restored both files' }));
  expect(screen.getByText(/Pilot logs.*Limits: Only two files/)).toBeVisible();
  cover();
  select(/Outcome/, 'Fixed');
  expect(submit()).toBeDisabled();
  fireEvent.click(accept());
  const version = screen.getByLabelText(/Version checked/);
  fireEvent.change(version, { target: { value: 'rc1' } });
  expect(submit()).toBeDisabled();
  expect(accept()).not.toBeChecked();
  fireEvent.change(version, { target: { value: 'rc2' } });
  fireEvent.click(accept());
  fireEvent.click(submit());
  expect(ctx.save).toHaveBeenCalledWith('proof', {
    work: 4,
    step: 'repair',
    fact: 5,
    coverage: 'Compared restored files',
    target: 'rc2',
    status: 'fixed',
    accept: true,
  });
});

it('resets acceptance when evidence changes and permits an inconclusive or contrary review', () => {
  const ctx = context(
    passed,
    fact(6, 'Only one returned', { topic: 'recovery', direction: 'contradicts' }),
    fact(7, 'No comparison', { direction: 'unknown' })
  );
  render(
    <FormMemory.Provider value={{ drafts: new Map(), step: 'proof:4:repair', question: jest.fn() }}>
      <Work {...ctx} />
    </FormMemory.Provider>
  );
  select(/Evidence after assignment/, 'Restored both files');
  cover();
  select(/Outcome/, 'Fixed');
  fireEvent.click(accept());
  for (const observation of ['No comparison', 'Only one returned']) {
    select(/Evidence after assignment/, observation);
    expect(accept()).not.toBeChecked();
    select(/Outcome/, 'Fixed');
    expect(screen.getByDisplayValue('Compared restored files')).toBeVisible();
    expect(accept()).toBeDisabled();
    expect(submit()).toBeDisabled();
  }
  select(/Outcome/, 'Still open');
  fireEvent.click(submit());
  expect(ctx.save).toHaveBeenCalledWith(
    'proof',
    expect.objectContaining({ status: 'still-open', fact: 6, accept: false })
  );
});

it('compares only reviews for the same application and ref, newest first, with evidence links', () => {
  const ctx = context(
    passed,
    review,
    fact(7, 'Failed next time', { direction: 'contradicts' }),
    entry(8, 'proof', {
      ...review.data,
      fact: 7,
      status: 'reopened',
      coverage: 'Second run failed',
    }),
    entry(9, 'proof', { ...review.data, step: 'pilot', coverage: 'Other task' }),
    entry(10, 'apply', applied.data),
    entry(11, 'proof', { ...review.data, work: 10, coverage: 'Different plan' })
  );
  const { rerender } = render(<Work {...ctx} />);
  expect(screen.getByText(/Latest review.*Version: rc2/)).toBeVisible();
  expect(screen.getByText(/Earlier review.*Version: rc2/)).toBeVisible();
  expect(screen.getAllByText(/^Verification:/).map(node => node.textContent)).toEqual([
    'Verification: Reopened. Second run failed',
    'Verification: Fixed. Ran the recovery drill',
  ]);
  expect(screen.getByRole('link', { name: /Failed next time/ })).toHaveAttribute(
    'href',
    '/products/demo/journey?step=entry:7'
  );
  rerender(<Work {...ctx} proofTarget="10:missing" />);
  expect(screen.getByText(/This task is unavailable/)).toBeVisible();
  expect(screen.queryByText(/Second run failed/)).toBeNull();
  expect(ctx.save).not.toHaveBeenCalled();
});

it('keeps a changed goal read-only even when its revision label is reused', () => {
  const ctx = context(passed, review, entry(7, 'goal', goal.data), fact(8, 'New scope'));
  render(<Work {...ctx} />);
  expect(screen.getByText(/goal or version has changed/)).toBeVisible();
  expect(screen.getByText(/Unverified for this decision/)).toBeVisible();
  expect(screen.getByText('Previously recorded: Fixed. Ran the recovery drill')).toBeVisible();
  expect(screen.queryByText(/^Verification: Fixed/)).toBeNull();
  expect(screen.queryByText('Record my review')).toBeNull();
  expect(screen.queryByText('Add a new observation')).toBeNull();
  expect(screen.queryByText(/New scope/)).toBeNull();
  expect(ctx.save).not.toHaveBeenCalled();
});

it('never follows a receipt into another workspace or substitutes its milestone for evidence', () => {
  const ctx = context(passed);
  ctx.j.entries[1] = entry(4, 'apply', {
    ...applied.data,
    receipts: { repair: { state: 'assigned', workspace: 'other', milestones: ['m2'], risks: [] } },
  });
  ctx.j.milestones = { m2: { title: 'Unrelated work', status: 'DONE', changed: false } };
  render(<Work {...ctx} />);
  expect(screen.getByText(/Receipt unavailable/)).toBeVisible();
  expect(screen.queryByText(/Unrelated work/)).toBeNull();
  expect(screen.queryByRole('link', { name: 'View milestones' })).toBeNull();
  expect(screen.queryByText('Record my review')).toBeNull();
});
