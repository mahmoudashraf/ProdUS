import { fireEvent, render, screen } from '@testing-library/react';
import { type Context, type Fields, today } from '../journey/journey';
import { Validation } from '../journey/Validation';

const entry = (version: number, kind: string, data: Fields) => ({
  version,
  kind,
  data,
  time: Date.now(),
  command: String(version),
});
const goal = entry(1, 'goal', { revision: 'r1', audience: 'Studios' });
const recovery = entry(2, 'fact', {
  date: today(),
  kind: 'observed',
  topic: 'recovery',
  text: 'Test restore',
  direction: 'supports',
});
const decision = entry(3, 'decision', {
  outcome: 'limited-pilot',
  target: 'r1',
  audience: 'Studios',
  limits: 'Samples only',
  responder: 'Owner',
  next: today(),
  currency: 'GBP',
  costLimit: 10000,
  volume: 3,
});
const view = (page: string, ...more: ReturnType<typeof entry>[]): Context => ({
  page,
  busy: false,
  go: jest.fn(),
  save: jest.fn(),
  j: {
    id: 'journey',
    product: 'product',
    entries: [goal, recovery, ...more],
    version: more.length + 2,
    recovery: { confirmed: true, version: 2 },
    outstanding: [],
    flags: {
      enabled: true,
      drafts: true,
      execution: false,
      help: false,
      assistance: false,
      reassessment: false,
    },
  },
});
function choose(option: string) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: /Decision/ }));
  fireEvent.click(screen.getByRole('option', { name: option }));
}
test('open blockers keep the limited pilot choice but rule out proceeding', () => {
  const ctx = view('decision', decision);
  ctx.j.scopeChanged = true;
  ctx.j.next = 'Review this decision again.';
  ctx.j.releaseScope = { version: 'new', code: 'local', blockers: 1, revisions: ['1234567890'] };
  render(<Validation {...ctx} />);
  expect(screen.getByText(ctx.j.next)).toBeVisible();
  expect(screen.getByText(/Connected code: 12345678$/)).toBeVisible();
  expect(screen.getByRole('link', { name: 'Review findings' })).toHaveAttribute(
    'href',
    '/products/product?tab=findings&view=risks'
  );
  fireEvent.mouseDown(screen.getByRole('combobox', { name: /Decision/ }));
  expect(screen.queryByRole('option', { name: 'Proceed' })).toBeNull();
  expect(screen.getByRole('option', { name: 'Limited pilot' })).toBeVisible();
});

function fill(values: Record<string, string>) {
  for (const [name, value] of Object.entries(values))
    fireEvent.change(document.querySelector('[name="' + name + '"]')!, { target: { value } });
}

test('a current task sample is not release proof; choosing a scoped pilot requires a separate confirmation', () => {
  const ctx = view(
    'decision',
    entry(3, 'trial', {
      task: 'Upload',
      revision: 'r1',
      date: today(),
      attempts: 5,
      unaided: 3,
      assisted: 1,
      failed: 1,
    })
  );
  ctx.j.outstanding = ['2:s1'];
  render(<Validation {...ctx} />);
  expect(screen.getByRole('combobox', { name: /Decision/ })).toHaveTextContent('Hold');
  expect(screen.queryByText(/Task sample: Upload/)).toBeNull();
  fireEvent.mouseDown(screen.getByRole('combobox', { name: /Decision/ }));
  expect(screen.queryByRole('option', { name: 'Proceed' })).toBeNull();
  fireEvent.click(screen.getByRole('option', { name: 'Limited pilot' }));
  expect(screen.getByText(/No live alerts/)).toBeVisible();
  fill({
    reason: 'Small trial',
    limits: 'Samples only',
    responder: 'Pat',
    exceptions: 'One open task',
    next: today(),
    volume: '3',
    costLimit: '100.05',
    rollback: 'Disable access',
    backup: 'Lee',
  });
  expect(ctx.save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Confirm and record decision'));
  expect(ctx.save).toHaveBeenCalledWith(
    'decision',
    expect.objectContaining({
      confirm: true,
      recovery: 2,
      scope: 1,
      target: 'r1',
      outcome: 'limited-pilot',
      volume: 3,
      costLimit: 10005,
      currency: 'USD',
      reminder: false,
      rollback: 'Disable access',
      backup: 'Lee',
    })
  );
});

test('stop and withdrawal use only the current reason and confirmation, not a future reminder', () => {
  const ctx = view('decision', decision);
  render(<Validation {...ctx} />);
  fireEvent.click(screen.getByRole('checkbox', { name: /Show a reminder/ }));
  choose('Withdraw decision');
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.queryByLabelText(/Review again/)).toBeNull();
  fill({ reason: 'Coverage changed' });
  fireEvent.click(screen.getByText('Confirm withdrawal'));
  expect(ctx.save).toHaveBeenCalledWith('decision', {
    reason: 'Coverage changed',
    outcome: 'withdraw',
    scope: 1,
    target: 'r1',
    confirm: true,
    reminder: false,
    decision: 3,
  });
  choose('Stop');
  fireEvent.click(screen.getByText('Confirm stop'));
  expect(ctx.save).toHaveBeenLastCalledWith('decision', {
    reason: 'Coverage changed',
    outcome: 'stop',
    scope: 1,
    target: 'r1',
    confirm: true,
    reminder: false,
  });
});

test('closed and superseded decisions cannot accept measurements or reuse recovery', () => {
  const ctx = view('followup', decision);
  ctx.j.closed = true;
  const ui = render(<Validation {...ctx} />);
  fireEvent.click(screen.getByText('Set a new goal'));
  expect(ctx.go).toHaveBeenCalledWith('goal');
  const fresh = view(
    'followup',
    decision,
    entry(4, 'goal', { revision: 'r2', audience: 'Schools' })
  );
  ui.rerender(<Validation {...fresh} />);
  expect(screen.getByText('Record the new baseline')).toBeVisible();
  expect(screen.queryByText('Compare with my decision')).toBeNull();
  ui.rerender(<Validation {...fresh} page="decision" />);
  expect(screen.getByText('Record a recovery check')).toBeVisible();
  fireEvent.mouseDown(screen.getByRole('combobox', { name: /Decision/ }));
  for (const name of ['Withdraw decision', 'Proceed', 'Limited pilot'])
    expect(screen.queryByRole('option', { name })).toBeNull();
});

test('manual observations bind to the original currency; blanks and explicit zeros differ', () => {
  const ctx = view('followup', decision);
  render(<Validation {...ctx} />);
  expect(screen.getByText(/No live monitoring/)).toBeVisible();
  expect(screen.getByText(/£100.00 monthly budget/)).toBeVisible();
  fill({
    source: 'Invoices',
    notes: 'Costs rose',
    cost: '123.45',
    revenue: '0',
  });
  expect(screen.queryByText('Customer task attempts')).toBeNull();
  fireEvent.click(screen.getByText('Compare with my decision'));
  expect(ctx.save).toHaveBeenCalledWith(
    'followup',
    expect.objectContaining({
      decision: 3,
      target: 'r1',
      currency: 'GBP',
      cost: 12345,
      revenue: 0,
      minutes: null,
      incidents: null,
      repeated: null,
    })
  );
});

test('a hold requires no responder or accepted risk and never implies a release', () => {
  const ctx = view('decision');
  render(<Validation {...ctx} />);
  fill({ reason: 'Wait for renewal', next: today() });
  fireEvent.click(screen.getByText('Confirm and record decision'));
  expect(ctx.save).toHaveBeenCalledWith('decision', {
    outcome: 'hold',
    scope: 1,
    target: 'r1',
    reason: 'Wait for renewal',
    next: today(),
    confirm: true,
    reminder: false,
  });
});

test('a held decision still accepts a partial observation without launch claims', () => {
  const ctx = view(
    'followup',
    entry(3, 'decision', { ...decision.data, outcome: 'hold', costLimit: undefined })
  );
  render(<Validation {...ctx} />);
  fill({ source: 'Log', notes: 'Lost three', eligible: '4', repeated: '1' });
  fireEvent.click(screen.getByText('Compare with my decision'));
  expect(ctx.save).toHaveBeenCalledWith(
    'followup',
    expect.objectContaining({
      decision: 3,
      eligible: 4,
      repeated: 1,
      cost: null,
      revenue: null,
      currency: undefined,
    })
  );
});

test('a return visit exposes every cause, the budget comparison and unmeasured inputs', () => {
  const ctx = view(
    'followup',
    decision,
    entry(4, 'followup', {
      decision: 3,
      date: today(),
      source: 'Log',
      cost: 13000,
      currency: 'GBP',
      overBudget: 3000,
      missing: ['revenue'],
      signals: ['incident', 'workflow', 'capacity', 'cost', 'retention', 'scope'],
      next: 'incident',
    })
  );
  render(<Validation {...ctx} />);
  expect(screen.getByText(/£30.00 over budget/)).toHaveTextContent('Revenue: Not known');
  expect(screen.getByText(/Not measured: revenue/)).toBeVisible();
  for (const [label, route] of [
    ['Check customer impact', 'fact:incident'],
    ['Review the delivery issue', 'fact:delivery'],
    ['Review support capacity', 'costs'],
    ['Review costs and revenue', 'costs'],
    ['Investigate lost customers', 'guide'],
    ['Review the customer limit', 'decision'],
  ] as const) {
    fireEvent.click(screen.getByText(label));
    expect(ctx.go).toHaveBeenLastCalledWith(route);
  }
  expect(ctx.save).not.toHaveBeenCalled();
});
