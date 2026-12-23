import {
  assigned,
  concerns,
  outstanding,
  paths,
  permissions,
  proves,
  supportTeams,
} from '../delivery/model';
import type {
  AcceptanceCriterion,
  CheckFixProgressRun,
  Milestone,
  ScannerRiskSummary,
  ScannerRiskThread,
  SupportRequest,
  WorkspaceParticipant,
} from '../types';

const finding = {
  id: 'r',
  workspaceId: 'w',
  productProfileId: 'p',
  title: 'Slow checkout',
  currentState: 'FIXED_BY_LATEST_SCAN',
  lastFixedScanRunId: 'check',
  severity: 'HIGH',
} as ScannerRiskThread;
const group = { state: finding.currentState, count: 1, risks: [finding] };
const result: ScannerRiskSummary = {
  productProfileId: 'p',
  workspaceId: 'w',
  total: 1,
  groups: [group],
};
const run = {
  status: 'COMPLETED',
  runId: 'check',
  riskThreadIds: ['r'],
  totalTools: 2,
  completedTools: 2,
  failedTools: 0,
  skippedTools: 0,
  canceledTools: 0,
} as CheckFixProgressRun;
test('empty is distinct from unavailable, duplicate or out-of-scope findings', () => {
  expect(assigned(result, 'p', 'w')).toEqual([finding]);
  expect(assigned({ ...result, total: 0, groups: [] }, 'p', 'w')).toEqual([]);
  expect(assigned(undefined, 'p', 'w')).toBeNull();
  expect(assigned(result, 'p', 'other')).toBeNull();
  expect(assigned({ ...result, total: 2 }, 'p', 'w')).toBeNull();
  expect(assigned({ ...result, total: 2, groups: [group, group] }, 'p', 'w')).toBeNull();
  expect(
    assigned(
      { ...result, groups: [{ ...group, risks: [{ ...finding, productProfileId: 'other' }] }] },
      'p',
      'w'
    )
  ).toBeNull();
});
test('verification requires this exact finding, a complete check and the matching fixed record', () => {
  expect(proves(run, finding)).toBe(true);
  for (const change of [
    { runId: 'older' },
    { riskThreadIds: ['different'] },
    { completedTools: 1 },
    { failedTools: 1 },
    { skippedTools: 1 },
    { canceledTools: 1 },
    { totalTools: 0, completedTools: 0 },
  ]) {
    expect(proves({ ...run, ...change }, finding)).toBe(false);
  }
  expect(proves(run, { ...finding, currentState: 'RETURNED' })).toBe(false);
});
test('a verified fix is not milestone acceptance and missing proof remains visible', () => {
  const milestone = { status: 'SUBMITTED' } as Milestone;
  expect(concerns([finding], [milestone], [], 0)).toContain('Delivery not fully accepted');
  expect(concerns([finding], [{ ...milestone, status: 'ACCEPTED' }], [], 0)).toEqual([]);
  const criterion = {
    evidenceRequirements: [{ required: true, status: 'MISSING' }],
  } as AcceptanceCriterion;
  expect(concerns([finding], [milestone], [criterion], 0)).toContain('Required proof missing');
});
test('workspace roles restrict coordination separately from contributing proof', () => {
  const user = { id: 'u', role: 'PRODUCT_OWNER' };
  const rights = (role: WorkspaceParticipant['role'], active = true) =>
    permissions(user, [{ user, role, active } as WorkspaceParticipant]);
  expect(rights('OWNER').manage).toBe(true);
  expect(rights('COORDINATOR').manage).toBe(true);
  expect(rights('SPECIALIST')).toEqual({ manage: false, check: true, contribute: true });
  expect(rights('ADVISOR')).toEqual({ manage: false, check: true, contribute: false });
  expect(rights('VIEWER')).toEqual({ manage: false, check: false, contribute: false });
  expect(rights('TEAM_LEAD', false).manage).toBe(false);
});
test('closed support does not inflate active team counts', () => {
  const request = { team: { id: 'a' }, status: 'OPEN' } as SupportRequest;
  const requests: SupportRequest[] = [
    request,
    request,
    { ...request, team: { ...request.team, id: 'b' }, status: 'CANCELLED' },
  ];
  expect(supportTeams(requests)).toHaveLength(2);
  expect(supportTeams(requests.filter(outstanding))).toEqual([request.team]);
});
test('workspace routes preserve namespaced ids and never replace the selected product', () => {
  const l = paths('a/b', 'w&next');
  for (const path of [l.service('m'), l.check('risk'), l.people, l.accept('a'), l.chat, l.finish]) {
    const url = new URL(path, 'http://localhost');
    expect(url.pathname).toBe('/products/a%2Fb');
    expect(url.searchParams.get('workspace')).toBe('w&next');
    expect(url.searchParams.get('tab')).toBe('workspaces');
  }
  expect(l.finding('r', 'service')).toContain('from=service');
  expect(l.list).not.toContain('workspace=');
});
