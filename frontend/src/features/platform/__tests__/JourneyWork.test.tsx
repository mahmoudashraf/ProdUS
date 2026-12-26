import { fireEvent, render, screen, within } from '@testing-library/react';

import type { Context, Entry, Fields, Journey } from '../journey/journey';
import { Work } from '../journey/Work';

function entry(version: number, kind: string, data: Fields): Entry {
  return { version, kind, data, time: version, command: 'command-' + version };
}

const goal = entry(1, 'goal', { revision: 'rc1' });
const finding = entry(2, 'finding', {
  text: 'Deletion may cross accounts',
  identity: 'private-id',
});
const verify = {
  ref: 'check',
  kind: 'test',
  title: 'Check file ownership',
  proof: 'Record the result',
  evidenceRefs: ['e2'],
  dependsOn: [],
};
const fix = {
  ...verify,
  ref: 'repair',
  title: 'Restrict file deletion',
  kind: 'fix',
  dependsOn: ['check'],
};
const later = {
  ...verify,
  ref: 'later',
  kind: 'operations',
  title: 'Measure latency',
  evidenceRefs: [],
};
const assignment = {
  ...fix,
  assignee: 'Sam',
  route: 'workspace',
  workspace: 'ws',
  service: 'security',
  workspaceName: 'Pilot',
  serviceName: 'Security',
  createMilestone: true,
  expectedMilestone: { title: fix.title, proof: fix.proof },
  risks: ['delete'],
  selected: [{ title: 'Deletion scope' }],
};
const brief = { ...verify, assignee: 'Me', route: 'DIY' };
const preview = entry(3, 'preview', { steps: [brief, assignment, later], revision: 'rc1' });
const approval = entry(4, 'approve', {
  steps: [brief, assignment],
  preview: 3,
  expires: Date.now() + 900000,
});
const applied = entry(5, 'apply', {
  steps: [brief, assignment],
  receipts: {
    check: { state: 'brief-ready' },
    repair: {
      state: 'assigned',
      workspace: 'ws',
      module: 'module',
      milestones: ['m7'],
      risks: ['delete'],
    },
  },
});
const history = [preview, approval, applied];
const choices = {
  workspaces: [
    { id: 'ws', name: 'Pilot' },
    { id: 'other', name: 'Second workspace' },
  ],
  services: [
    { id: 'security', name: 'Security' },
    { id: 'ops', name: 'Operations service' },
  ],
  risks: [
    { id: 'delete', name: 'Deletion scope', service: 'security' },
    { id: 'other-risk', name: 'Missing audit trail' },
    { id: 'wrong', name: 'Other service finding', service: 'ops' },
    { id: 'taken', name: 'Already assigned', workspace: 'other' },
  ],
};

function context(page: string, ...records: Entry[]): Context {
  const entries = [goal, finding, ...records];
  const j: Journey = {
    id: 'journal',
    product: 'demo',
    entries,
    version: entries.at(-1)!.version,
    choices,
    flags: {
      drafts: true,
      execution: true,
      assistance: true,
      enabled: true,
      help: false,
      reassessment: false,
    },
  };
  return { j, page, go: jest.fn(), save: jest.fn(), busy: false };
}

function suggestion(steps: Fields[]) {
  const source = entry(3, 'assistance', {
    status: 'draft',
    task: 'journey-plan',
    output: { nextAction: 'prepare-plan', steps },
  });
  return { ...context('plan', source), source };
}

const task = (i: number) => within(screen.getByRole('group', { name: 'Task ' + i }));
function select(input: HTMLElement, option: string) {
  fireEvent.mouseDown(input);
  fireEvent.click(screen.getByRole('option', { name: option }));
}
function assign(i: number) {
  select(task(i).getByRole('combobox', { name: /Workspace/ }), 'Pilot');
  select(task(i).getByRole('combobox', { name: /Service/ }), 'Security');
}

test('edits the brief and changes priority without breaking prerequisites or inferring assignments', () => {
  const ctx = suggestion([
    verify,
    { ...fix, workspace: 'ws', service: 'security', risks: ['delete'] },
    later,
  ]);
  render(<Work {...ctx} />);
  const title = task(1).getByDisplayValue(verify.title);
  expect(title.tagName).toBe('TEXTAREA');
  fireEvent.change(title, { target: { value: 'Check file\nownership' } });
  expect(title).toHaveValue(verify.title);
  expect(task(1).getByRole('link', { name: /Deletion may cross accounts/ })).toHaveAttribute(
    'href',
    '/products/demo/journey?step=entry:2'
  );
  expect(screen.queryByText('private-id')).toBeNull();
  expect(screen.getByLabelText('Move task 2 up')).toBeDisabled();
  expect(screen.getByLabelText('Move task 1 down')).toBeDisabled();
  fireEvent.change(task(2).getByLabelText(/Responsible person/), { target: { value: 'Sam' } });
  fireEvent.change(task(2).getByLabelText(/Proof for task/), {
    target: { value: 'Check the denial log' },
  });
  fireEvent.click(screen.getByLabelText('Move task 3 up'));
  expect(task(3).getByDisplayValue('Restrict file deletion')).toHaveAttribute('name', 'title2');
  fireEvent.click(task(3).getByLabelText(/Task 2: Measure latency/));
  expect(screen.getByLabelText('Move task 3 up')).toBeDisabled();
  fireEvent.click(screen.getByText('Preview suggested tasks as DIY work'));
  expect(ctx.save).toHaveBeenCalledWith(
    'preview',
    {
      steps: [
        expect.objectContaining({ ...verify, route: 'DIY', assignee: 'Me' }),
        expect.objectContaining({ ...later, route: 'DIY' }),
        {
          ...fix,
          route: 'DIY',
          workspace: '',
          service: '',
          risks: [],
          dependsOn: ['check', 'later'],
          proof: 'Check the denial log',
          assignee: 'Sam',
        },
      ],
    },
    'preview'
  );
});

test('owner converts a test to a fix and links only explicit eligible findings; switching clears them', () => {
  const ctx = suggestion([verify, later]);
  render(<Work {...ctx} />);
  select(task(1).getByRole('combobox', { name: /Work type/ }), 'Fix');
  assign(1);
  expect(screen.queryByText('Other service finding')).toBeNull();
  expect(screen.queryByText('Already assigned')).toBeNull();
  expect(screen.getByLabelText('Deletion scope')).not.toBeChecked();
  fireEvent.click(screen.getByLabelText('Deletion scope'));
  fireEvent.click(screen.getByLabelText('Missing audit trail'));
  fireEvent.click(screen.getByText('Preview changes'));
  expect(ctx.save).toHaveBeenCalledWith(
    'preview',
    {
      steps: [
        expect.objectContaining({
          kind: 'fix',
          route: 'workspace',
          workspace: 'ws',
          service: 'security',
          risks: ['delete', 'other-risk'],
          evidenceRefs: ['e2'],
        }),
        expect.objectContaining({ route: 'DIY', risks: [] }),
      ],
    },
    'preview'
  );
  select(task(1).getByRole('combobox', { name: /Service/ }), 'Operations service');
  expect(screen.getByLabelText('Missing audit trail')).not.toBeChecked();
  fireEvent.click(screen.getByText('Preview changes'));
  expect(ctx.save).toHaveBeenLastCalledWith(
    'preview',
    {
      steps: [
        expect.objectContaining({ route: 'workspace', service: 'ops', risks: [] }),
        expect.objectContaining({ route: 'DIY' }),
      ],
    },
    'preview'
  );
  select(task(1).getByRole('combobox', { name: /Workspace/ }), 'Second workspace');
  expect(screen.getByText('Preview changes')).toBeDisabled();
  select(task(1).getByRole('combobox', { name: /Workspace/ }), 'Do it yourself');
  expect(screen.getByText('Preview suggested tasks as DIY work')).toBeEnabled();
});

test('the same workspace service cannot be assigned twice, including dependent tasks', () => {
  const ctx = suggestion([{ ...verify, kind: 'fix' }, fix]);
  render(<Work {...ctx} />);
  assign(1);
  fireEvent.click(task(1).getByLabelText('Deletion scope'));
  assign(2);
  expect(task(2).getByText(/only once per workspace/)).toBeVisible();
  expect(task(2).getByLabelText(/Deletion scope/)).toBeDisabled();
  expect(screen.getByText('Preview changes')).toBeDisabled();
  select(task(2).getByRole('combobox', { name: /Workspace/ }), 'Second workspace');
  select(task(2).getByRole('combobox', { name: /Service/ }), 'Security');
  expect(task(2).getByLabelText(/Deletion scope/)).toBeDisabled();
  expect(screen.getByText('Preview changes')).toBeEnabled();
  expect(ctx.save).not.toHaveBeenCalled();
});

test('preview and confirmation show the exact service effect, ordered subset and exclusions', () => {
  const ctx = context('preview', preview);
  const { rerender } = render(<Work {...ctx} />);
  expect(screen.getByText(/One new milestone.*Deletion scope/)).toBeVisible();
  expect(screen.getByText(/task title and proof.*No due date/)).toBeVisible();
  expect(screen.getByText('Requires: Check file ownership')).toBeVisible();
  expect(screen.getByText('Approve selected work')).toBeDisabled();
  fireEvent.click(screen.getByLabelText('Include repair'));
  expect(screen.getByText('Approve selected work')).toBeDisabled();
  fireEvent.click(screen.getByLabelText('Include check'));
  fireEvent.click(screen.getByText('Approve selected work'));
  expect(ctx.save).toHaveBeenCalledWith(
    'approve',
    { preview: 3, selected: ['check', 'repair'] },
    'approve'
  );
  const confirm = context('approve', preview, approval);
  rerender(<Work {...confirm} />);
  expect(screen.getByText('Excluded: Measure latency')).toBeVisible();
  expect(screen.getByText(/task title and proof.*No due date/)).toBeVisible();
  expect(screen.queryByText('Open workspace')).toBeNull();
  fireEvent.click(screen.getByText('Apply approved changes'));
  expect(confirm.save).toHaveBeenCalledWith('apply', { approval: 4 }, 'apply');
});

test('only a current approval can be withdrawn and an expired approval cannot be applied', () => {
  const ctx = context('approve', preview, entry(4, 'approve', { ...approval.data, expires: 1 }));
  const { rerender } = render(<Work {...ctx} />);
  expect(screen.getByText('Apply approved changes')).toBeDisabled();
  fireEvent.click(screen.getByText('Withdraw approval'));
  expect(ctx.save).toHaveBeenCalledWith('cancel', {});
  rerender(
    <Work {...context('approve', preview, approval, entry(5, 'cancel', { approval: 4 }))} />
  );
  expect(screen.getByText(/Approval withdrawn/)).toBeVisible();
  expect(screen.queryByText('Withdraw approval')).toBeNull();
  expect(screen.queryByText('Apply approved changes')).toBeNull();
});

test('reload after apply recovers the receipt and shows verification only for its own task', () => {
  const ctx = context('approve', ...history);
  const { rerender } = render(<Work {...ctx} />);
  expect(screen.queryByText('Apply approved changes')).toBeNull();
  fireEvent.click(screen.getByText('View saved work'));
  expect(ctx.go).toHaveBeenCalledWith('apply:5');
  expect(ctx.save).not.toHaveBeenCalled();
  const result = entry(6, 'fact', { text: 'Another account was denied' });
  const proof = entry(7, 'proof', {
    work: 5,
    step: 'repair',
    fact: 6,
    status: 'fixed',
    coverage: 'Checked rc1',
  });
  rerender(<Work {...context('apply', ...history, result, proof)} />);
  expect(screen.getByText('DIY brief ready')).toBeVisible();
  expect(screen.getByText('Verification: Unverified')).toBeVisible();
  expect(screen.getByText('Verification: Fixed. Checked rc1')).toBeVisible();
  expect(screen.getByRole('link', { name: /Another account was denied/ })).toHaveAttribute(
    'href',
    '/products/demo/journey?step=entry:6'
  );
  expect(screen.getByText('Milestone created: Restrict file deletion')).toBeVisible();
  expect(screen.getByText('Milestone ID: m7')).toBeVisible();
  expect(screen.getByText('Findings linked: Deletion scope')).toBeVisible();
  const path = '/products/demo?tab=workspaces&workspace=ws';
  expect(screen.getByRole('link', { name: 'Open workspace' })).toHaveAttribute('href', path);
  expect(screen.getByRole('link', { name: 'View milestones' })).toHaveAttribute(
    'href',
    path + '&workspaceView=proof&workspaceProofView=steps'
  );
  expect(screen.getByRole('link', { name: 'View linked findings' })).toHaveAttribute(
    'href',
    path + '&workspaceView=proof&workspaceProofView=findings'
  );
});

test('a later plan with the same task ref never inherits old receipts, proof or approvals', () => {
  const proof = entry(6, 'proof', {
    work: 5,
    step: 'repair',
    status: 'fixed',
    coverage: 'Old proof',
  });
  const steps = [
    {
      ...assignment,
      dependsOn: [],
      evidenceRefs: [],
      createMilestone: false,
      selected: [],
      risks: [],
    },
  ];
  const next = entry(7, 'preview', { steps });
  const pending = [...history, proof, next];
  const { rerender } = render(<Work {...context('apply', ...pending)} />);
  expect(screen.queryByText(/m7/)).toBeNull();
  rerender(<Work {...context('preview', ...pending)} />);
  expect(
    screen.getByText(/Existing service: no new milestone.*No findings selected/)
  ).toBeVisible();
  expect(screen.queryByText(/No due date/)).toBeNull();
  expect(screen.getByText('Approve selected work')).toBeDisabled();
  const saved = entry(9, 'apply', {
    steps,
    receipts: {
      repair: { state: 'assigned', workspace: 'ws', module: 'module', milestones: [], risks: [] },
    },
  });
  rerender(
    <Work {...context('apply', ...pending, entry(8, 'approve', { preview: 7, steps }), saved)} />
  );
  expect(screen.getByText('Verification: Unverified')).toBeVisible();
  expect(screen.getByText('No scanner findings linked')).toBeVisible();
  expect(screen.getByText(/Brief linked to existing service/)).toBeVisible();
  expect(screen.queryByText(/m7|Old proof/)).toBeNull();
  expect(screen.queryByText('View linked findings')).toBeNull();
});

test('editing a saved preview preserves explicit links but not resolved server fields', () => {
  const ctx = context('preview', preview);
  render(<Work {...ctx} />);
  fireEvent.click(screen.getByText('Edit plan'));
  expect(task(2).getByLabelText('Deletion scope')).toBeChecked();
  fireEvent.change(task(2).getByRole('textbox', { name: /^Task 2/ }), {
    target: { value: 'Limit deletion to owners' },
  });
  fireEvent.click(screen.getByText('Preview changes'));
  expect(ctx.save).toHaveBeenCalledWith(
    'preview',
    {
      steps: [
        expect.objectContaining(brief),
        {
          ...fix,
          title: 'Limit deletion to owners',
          assignee: 'Sam',
          workspace: 'ws',
          service: 'security',
          route: 'workspace',
          risks: ['delete'],
        },
        expect.objectContaining(later),
      ],
    },
    'preview'
  );
});

test('manual workspace planning stays available with AI off and adds no findings by default', () => {
  const ctx = context('plan');
  ctx.j.flags.assistance = false;
  render(<Work {...ctx} />);
  select(screen.getByRole('combobox', { name: /Workspace/ }), 'Pilot');
  select(screen.getByRole('combobox', { name: /Service/ }), 'Security');
  fireEvent.change(screen.getByLabelText(/What needs doing/), {
    target: { value: 'Check permissions' },
  });
  fireEvent.change(screen.getByLabelText(/What would prove/), { target: { value: 'Denial log' } });
  fireEvent.click(screen.getByText('Preview changes'));
  expect(ctx.save).toHaveBeenCalledWith(
    'preview',
    {
      steps: [
        {
          ref: 's1',
          title: 'Check permissions',
          proof: 'Denial log',
          kind: 'fix',
          route: 'workspace',
          workspace: 'ws',
          service: 'security',
          assignee: 'Me',
          risks: [],
          evidenceRefs: [],
          dependsOn: [],
        },
      ],
    },
    'preview'
  );
});

test('applied observation identities cannot be accidentally resubmitted as new findings', () => {
  const prior = entry(3, 'apply', {
    steps: [{ ...brief, evidenceRefs: [], observation: { identity: 'private-id' } }],
  });
  const source = entry(4, 'assistance', {
    status: 'draft',
    task: 'journey-plan',
    output: { nextAction: 'prepare-plan', steps: [verify] },
  });
  const ctx = context('plan', prior, source);
  render(<Work {...ctx} source={source} />);
  expect(screen.getByText('Preview suggested tasks as DIY work')).toBeDisabled();
  fireEvent.click(screen.getByText('Remove unavailable links'));
  fireEvent.click(screen.getByText('Preview suggested tasks as DIY work'));
  expect(ctx.save).toHaveBeenCalledWith(
    'preview',
    {
      steps: [expect.objectContaining({ evidenceRefs: [], route: 'DIY' })],
    },
    'preview'
  );
});
