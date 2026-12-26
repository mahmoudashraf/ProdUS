import { fireEvent, render, screen } from '@testing-library/react';

import Assist from '../journey/Assist';
import { savedFindings, type Context, type Entry, type Fields } from '../journey/journey';
import { ReviewPlanning } from '../journey/ReviewPlanning';
import { Work } from '../journey/Work';
import { availableEvidence } from '../journey/WorkEvidence';
import type { ReviewReport, SourceFinding, SourceUpdate } from '../review/reviewModel';
import SourceObservations from '../review/SourceObservations';

const source = { repositoryId: 'repo', repository: 'orders', revision: 'abc', files: [] };
const finding: SourceFinding = {
  title: 'Repeated lookup', path: 'orders.ts', line: 4, reason: 'Reads twice.',
  impact: 'Extra wait.', recommendation: 'Reuse the result.', verify: 'Count reads.',
  service: 'Orders', priority: 'medium', confidence: 'high',
};
const overview: SourceUpdate = { topic: 'OVERVIEW', focus: [], findings: [] };
const controls: SourceUpdate = {
  topic: 'CONTROLS', focus: [], effectiveness: 'unverified',
  findings: [{
    title: 'Build record', path: 'build.yml', line: 9, reason: 'Build step.',
    evidenceKind: 'CI_DEFINITION', effectiveness: 'unverified', impact: 'Configured CI step.',
  }],
};
const report: ReviewReport = {
  ref: 'saved', productId: 'product', scanId: null, started: true, jobState: 'completed',
  expiresAt: 10000, deadline: null, evidenceIds: [], evidence: {}, outcome: 'completed', source,
  reviewAreas: ['CONTROLS', 'PERFORMANCE', 'RELIABILITY'],
  sourceUpdates: [
    overview, controls,
    { topic: 'PERFORMANCE', focus: [], findings: [finding] },
    { topic: 'RELIABILITY', focus: [], findings: [{ ...finding }] },
  ],
  timeline: [{ type: 'final', cursor: 'last', status: 'completed', summary: 'Combined summary' }],
};
const at = (step: number) => ({ review: report.ref, step, index: 0 });
const entry = (version: number, kind: string, data: Fields): Entry =>
  ({ version, kind, data, command: 'test-' + version, time: version });
const note = (step: number, version = 2) =>
  entry(version, 'finding', { ...at(step), text: 'Accepted ' + step });
function view(...entries: Entry[]): Context {
  return {
    j: {
      id: 'journal', product: 'product', version: entries.at(-1)?.version ?? 1,
      entries: [entry(1, 'goal', { goal: 'Check orders' }), ...entries],
      flags: { enabled: true, execution: true, assistance: true, drafts: true, help: false, reassessment: false },
    },
    review: report, page: 'findings', save: jest.fn(), go: jest.fn(), busy: false,
  };
}

test.each([false, true])('controls-only results never offer remediation, archived: %s', archived => {
  const review: ReviewReport = { ...report, archived, reviewAreas: ['CONTROLS'], sourceUpdates: [overview, controls] };
  const ctx = { ...view(note(1)), review };
  expect(savedFindings(ctx.j, review)).toEqual([]);
  const { rerender } = render(<ReviewPlanning {...ctx} />);
  expect(screen.getByText(/inventory only/)).toBeVisible();
  expect(screen.queryByText(/Review and edit note|Draft plan with LoomAI|Build record|Combined summary/)).toBeNull();
  rerender(<Work {...ctx} page="plan" />);
  expect(screen.queryByRole('combobox', { name: /Saved observation/ })).toBeNull();
  expect(screen.queryByText(/Link finding/)).toBeNull();
  expect(ctx.save).not.toHaveBeenCalled();
});

test('mixed archives cannot turn unattributed summaries into findings', () => {
  expect(savedFindings(view().j, { ...report, archived: true })).toEqual([]);
});

test('mixed review keeps original offsets and all topic citations in one editable item', () => {
  const ctx = view(note(1));
  render(<ReviewPlanning {...ctx} />);
  expect(screen.getByText('Performance · orders.ts:4 / Reliability · orders.ts:4')).toBeVisible();
  expect(screen.queryByText('Build record')).toBeNull();
  expect(screen.queryByText(/Draft plan with LoomAI/)).toBeNull();
  fireEvent.click(screen.getByText('Review and edit note'));
  fireEvent.click(screen.getByText('Accept for planning'));
  expect(ctx.save).toHaveBeenCalledWith('finding', expect.objectContaining(at(2)), 'findings');
});

test('inventory markers under another topic cannot shift the next original index', () => {
  const mixed: SourceUpdate = { topic: 'OVERVIEW', focus: [], findings: [controls.findings[0]!, finding] };
  const review = { ...report, sourceUpdates: [controls, mixed] };
  expect(savedFindings(view().j, review)).toMatchObject([
    { id: '1:1', citations: [{ step: 1, index: 1, topic: 'OVERVIEW', path: 'orders.ts', line: 4 }] },
  ]);
});

test('manual work offers one canonical observation with its original position', () => {
  const ctx = view();
  render(<Work {...ctx} page="plan" />);
  fireEvent.mouseDown(screen.getByRole('combobox', { name: /Saved observation/ }));
  expect(screen.getAllByRole('option')).toHaveLength(2); // None and one finding
  fireEvent.click(screen.getByRole('option', { name: finding.title }));
  expect(screen.getByText('Performance · orders.ts:4 / Reliability · orders.ts:4', { selector: 'p' })).toBeVisible();
  fireEvent.click(screen.getByText('Preview changes'));
  expect(ctx.save).toHaveBeenCalledWith('preview', {
    steps: [expect.objectContaining({ observation: at(2) })],
  }, 'preview');
});

test('accepting the later alias exposes only its real note reference for assistance', () => {
  const ctx = view(note(3), note(2, 3));
  render(<ReviewPlanning {...ctx} />);
  expect(screen.queryByText('Review and edit note')).toBeNull();
  fireEvent.click(screen.getByRole('checkbox', { name: /Accepted 3/ }));
  fireEvent.click(screen.getByText('Draft plan with LoomAI'));
  expect(ctx.save).toHaveBeenCalledWith('assistance', {
    task: 'journey-plan', refs: ['e2'], confirm: true,
  }, 'suggestion');
  expect(availableEvidence(ctx.j, report).map(e => e.version)).toEqual([2]);
});

test.each([2, 3])('work applied via original index %i prevents replay by either alias', step => {
  for (const task of [{ observation: at(step) }, { evidenceRefs: ['e2'] }]) {
    const ctx = view(note(step), entry(3, 'apply', { steps: [task] }), note(step === 2 ? 3 : 2, 4));
    expect(savedFindings(ctx.j, report)).toMatchObject([{ id: '2:0', planned: true }]);
    expect(availableEvidence(ctx.j, report)).toEqual([]);
    const { rerender, unmount } = render(<ReviewPlanning {...ctx} />);
    expect(screen.getByText(/Already planned/)).toBeVisible();
    expect(screen.queryByRole('checkbox')).toBeNull();
    rerender(<Work {...ctx} page="plan" />);
    expect(screen.queryByRole('combobox', { name: /Saved observation/ })).toBeNull();
    expect(screen.queryByText(/Link finding/)).toBeNull();
    unmount();
  }
});

test('acceptance is goal-specific, but applied aliases stay used after a goal change', () => {
  const next = entry(4, 'goal', { goal: 'New decision' });
  expect(savedFindings(view(note(3), next).j, report)).toMatchObject([{ accepted: false, planned: false }]);
  const applied = entry(3, 'apply', { steps: [{ evidenceRefs: ['e2'] }] });
  expect(savedFindings(view(note(3), applied, next).j, report)).toMatchObject([{ accepted: false, planned: true }]);
});

test('near matches and incomplete citations stay separate in the report and the plan', () => {
  const uncertain = { ...finding, verify: '' };
  const findings = [
    finding, { ...finding, reason: 'Reads three times.' }, { ...finding, title: 'Repeated lookup ' },
    { ...finding, priority: 'low' }, { ...finding, confidence: 'low' }, uncertain, { ...uncertain },
  ];
  const updates: SourceUpdate[] = findings.map(f => ({ topic: 'PERFORMANCE', focus: [], findings: [f] }));
  expect(savedFindings(view().j, { ...report, sourceUpdates: updates })).toHaveLength(findings.length);
  render(<SourceObservations source={source} updates={updates} selected={[]} archived={false}
    finished total={updates.length} received={updates.length} />);
  expect(screen.queryByText(/Also reported/)).toBeNull();
});

test('ineligible legacy notes stay outside plan and assistance even without a report', () => {
  const blocked = entry(2, 'finding', { ...at(1), planningEligible: false, text: 'Inventory' });
  const ctx = { ...view(blocked), review: undefined };
  expect(availableEvidence(ctx.j)).toEqual([]);
  const { rerender } = render(<Work {...ctx} page="plan" />);
  expect(screen.queryByText(/Link finding/)).toBeNull();
  rerender(<Assist {...ctx} page="assist" />);
  expect(screen.getByRole('heading', { name: 'What should I consider next?' })).toBeVisible();
  expect(screen.queryByRole('combobox', { name: /What would help/ })).toBeNull();
  expect(screen.queryByRole('checkbox', { name: /Inventory/ })).toBeNull();
  expect(screen.queryByText('Plan work for accepted findings')).toBeNull();
});

test('preview cannot combine a direct alias and an accepted note for one observation', () => {
  const step = { ref: 's1', kind: 'test', title: 'Read', proof: 'Count', dependsOn: [], observation: at(2), evidenceRefs: ['e2'] };
  const ctx = view(note(3), entry(3, 'preview', { steps: [step] }));
  render(<Work {...ctx} page="preview" />);
  fireEvent.click(screen.getByLabelText('Include s1'));
  expect(screen.getByText('Approve selected work')).toBeDisabled();
  expect(screen.getByText(/linked more than once/)).toBeVisible();
  fireEvent.click(screen.getByText('Edit plan'));
  expect(screen.getByText('Preview changes')).toBeDisabled();
  expect(ctx.save).not.toHaveBeenCalled();
});
