import { open, blocker, fixed } from '../technical/reviews';
import type {
  CheckFixProgressRun,
  CurrentUserSummary,
  ScannerRiskSummary,
  WorkspaceParticipant,
  Milestone,
  SupportRequest,
  AcceptanceCriterion,
  ScannerRiskThread,
} from '../types';

export function person(user?: CurrentUserSummary) {
  return user?.email || 'Unassigned';
}
export function permissions(
  user: { id: string; role: string } | null,
  participants: WorkspaceParticipant[]
) {
  const member = participants.find(p => p.user.id === user?.id);
  const role = member?.active ? member.role : undefined;
  const manage =
    user?.role === 'ADMIN' ||
    role === 'OWNER' ||
    role === 'TEAM_LEAD' ||
    role === 'COORDINATOR' ||
    (!member && user?.role === 'PRODUCT_OWNER');
  return {
    manage,
    contribute: manage || role === 'SPECIALIST',
    check: manage || role === 'SPECIALIST' || role === 'ADVISOR',
  };
}
export function assigned(
  summary: ScannerRiskSummary | undefined,
  product: string,
  workspace: string
) {
  if (
    !summary ||
    summary.productProfileId !== product ||
    summary.workspaceId !== workspace ||
    !Array.isArray(summary.groups)
  )
    return null;
  const risks = summary.groups.flatMap(g => (Array.isArray(g?.risks) ? g.risks : [null]));
  if (
    risks.length !== summary.total ||
    new Set(risks.map(r => r?.id)).size !== risks.length ||
    summary.groups.some(
      g =>
        !Array.isArray(g?.risks) ||
        g.count !== g.risks.length ||
        g.risks.some(r => r?.currentState !== g.state)
    ) ||
    risks.some(
      r =>
        !r?.id ||
        !r.title ||
        !r.currentState ||
        r.workspaceId !== workspace ||
        r.productProfileId !== product
    )
  )
    return null;
  return risks as ScannerRiskThread[];
}
export function proves(run: CheckFixProgressRun, r: ScannerRiskThread) {
  return (
    fixed(r) &&
    r.lastFixedScanRunId === run.runId &&
    run.status === 'COMPLETED' &&
    run.riskThreadIds.includes(r.id) &&
    run.totalTools > 0 &&
    run.completedTools === run.totalTools &&
    !run.failedTools &&
    !run.skippedTools &&
    !run.canceledTools
  );
}

export function supportTeams(requests: SupportRequest[]) {
  return Array.from(
    new Map(requests.filter(r => r.team?.id).map(r => [r.team.id, r.team])).values()
  );
}
export const outstanding = (r: SupportRequest) => !['CANCELLED', 'RESOLVED'].includes(r.status);
export const missing = (c: AcceptanceCriterion) =>
  c.evidenceRequirements.some(e => e.required && e.status === 'MISSING');
export const pending = (m: Milestone) => m.status !== 'ACCEPTED';
export function concerns(
  risks: ScannerRiskThread[],
  milestones: Milestone[],
  criteria: AcceptanceCriterion[],
  blockers: number
) {
  const result: string[] = [];
  if (!milestones.length) result.push('No milestones recorded');
  if (milestones.some(pending)) result.push('Delivery not fully accepted');
  if (risks.some(blocker) || blockers) result.push('Launch blockers need attention');
  else if (risks.some(open)) result.push('Findings still open');
  if (criteria.some(missing)) result.push('Required proof missing');
  return result;
}

export function withoutTask(home: string, params: URLSearchParams) {
  const parent = new URLSearchParams(params.toString());
  parent.delete('task');
  return home.split('?')[0] + '?' + parent.toString();
}

export function paths(product: string, workspace: string) {
  const list = '/products/' + encodeURIComponent(product) + '?tab=workspaces';
  const home = list + '&workspace=' + encodeURIComponent(workspace);
  const page = (workspaceView: string, fields: Record<string, string> = {}) =>
    home + '&' + new URLSearchParams({ workspaceView, ...fields });
  const proof = (workspaceProofView: string, fields: Record<string, string> = {}) =>
    page('proof', { workspaceProofView, ...fields });
  const findings = proof('findings');
  const service = (item: string, mode = 'detail') => page('services', { item, mode });
  const finding = (finding: string, from = 'list') => proof('findings', { finding, from });
  const people = page('team');
  const team = (workspaceTeamView: string) => page('team', { workspaceTeamView });
  const handoff = (workspaceHandoffView: string) => page('handoff', { workspaceHandoffView });
  const milestone = (milestone: string) => proof('steps', { milestone });
  const accept = (milestone: string) => proof('acceptance', { milestone });
  return {
    home,
    list,
    page,
    proof,
    findings,
    finding,
    service,
    people,
    team,
    handoff,
    milestone,
    accept,
    services: page('services'),
    catalog: page('services', { mode: 'browse' }),
    delivery: page('proof'),
    chat: page('chat'),
    report: (from: 'handoff'|'readiness') => '/products/' + encodeURIComponent(product) + '?' + new URLSearchParams({tab:'share', view:'report', space:workspace, shareFrom:from}),
    finish: page('handoff'),
    check: (finding: string) => proof('findings', { finding, from: 'home', task: 'check' }),
    progress: proof('findings', { task: 'progress' }),
    decisions: page('chat', { mode: 'decisions' }),
  };
}
