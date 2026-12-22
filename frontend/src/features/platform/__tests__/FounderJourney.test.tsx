import { render, screen } from '@testing-library/react';

import { DASHBOARD_PATH } from '@/config';
import { rememberStart, startChoice, startDestination } from '@/utils/founderStart';
import { buildOwnerLaunchStatus } from '../ownerWorkspaceModel';
import { decisionResult, displayValue } from '../journey/decisionSummary';
import WorkspaceOverviewFocusPanel from '../WorkspaceOverviewFocusPanel';
import type { ProjectWorkspace, ScannerRiskSummary, WorkspaceParticipant } from '../types';

const input = {
  hasProduct: true,
  hasEvidenceContext: true,
  productHealthScore: 100,
  scannerReadinessScore: 100,
  completedTools: 0,
  totalTools: 10,
  criticalCount: 0,
  blockerCount: 0,
  improvementCount: 0,
  openFindingCount: 0,
  mappedFindingCount: 0,
};

it('never turns empty or partial checks into permission to launch', () => {
  for (const completedTools of [0, 1, 9]) {
    expect(buildOwnerLaunchStatus({ ...input, completedTools })).toMatchObject({
      label: 'Evidence needed',
      score: 0,
    });
  }
  expect(buildOwnerLaunchStatus({ ...input, criticalCount: 1 })).toMatchObject({
    label: 'Not ready',
    blockerCount: 1,
  });
  expect(buildOwnerLaunchStatus({ ...input, completedTools: 10 }).label).toBe('Ready to review');
});

it('turns pilot cents into money without changing non-monetary data', () => {
  const summary = decisionResult({
    kind: 'followup',
    time: 0,
    command: 'save',
    version: 1,
    data: {
      currency: 'USD',
      cost: 13500,
      revenue: 9800,
      cash: -3700,
      overBudget: 3500,
    },
  });
  expect(summary).toContain('$135.00 costs');
  expect(summary).toContain('$98.00 revenue');
  expect(summary).toContain('$35.00 over budget');
  expect(summary).toContain('$37.00 cash shortfall');
  expect(displayValue('ceiling', 5400, 'GBP')).toBe('£54.00');
  expect(displayValue('capacity', 180, 'USD')).toBe('180 min');
  expect(displayValue('reached', 50, 'USD')).toBe(50);
});

it('restores an owner intent once, never an arbitrary path or a different role', () => {
  for (const value of ['//other.example', 'constructor', '__proto__'])
    expect(startChoice('?start=' + value)).toBeNull();
  window.history.replaceState(null, '', '/login?start=idea');
  expect(startDestination('SPECIALIST')).toBe(DASHBOARD_PATH);
  rememberStart();
  window.history.replaceState(null, '', '/auth/callback');
  expect(startDestination('PRODUCT_OWNER')).toBe('/journey');
  expect(startDestination('PRODUCT_OWNER')).toBe(DASHBOARD_PATH);
  window.history.replaceState(null, '', '/');
});

it('keeps confirmed assignments when findings fail and withholds handoff advice', () => {
  render(
    <WorkspaceOverviewFocusPanel
      workspace={{ name: 'Pilot' } as ProjectWorkspace}
      participantList={[
        {
          id: 'account',
          active: true,
          role: 'OWNER',
          user: { email: 'founder@example.test' },
        } as WorkspaceParticipant,
      ]}
      unavailable={['findings', 'check results']}
      riskSummary={{ groups: [{ risks: [{ currentState: 'STILL_OPEN' }] }] } as ScannerRiskSummary}
      blockerCount={1}
      supportList={[]}
      packageModules={[]}
      missingEvidenceCount={0}
      onOpenFindings={jest.fn()}
      onOpenServices={jest.fn()}
      onOpenTeam={jest.fn()}
      onOpenHandoff={jest.fn()}
    />
  );
  expect(screen.getByText('founder@example.test')).toBeTruthy();
  expect(screen.getByText(/Unavailable. Retry/)).toBeTruthy();
  expect(screen.queryByText(/No assigned scanner risks|Review handoff|Scope recorded|Fix the assigned findings|launch blocker/)).toBeNull();
});
