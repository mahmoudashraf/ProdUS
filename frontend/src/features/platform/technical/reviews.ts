import { shortDateTime } from '../ownerProductizationWorkspaceConfig';
import { severityWeight, productWorkspaceRoute } from '../ownerWorkspaceModel';
import type {
  ScannerRiskThread as Risk,
  ScannerRiskState,
  ScanRun,
  ProductScannerSummary,
} from '../types';

export const statuses: Record<ScannerRiskState, string> = {
  NEW: 'New',
  STILL_OPEN: 'Still open',
  READY_TO_CHECK: 'Ready to check',
  RETURNED: 'Returned',
  NEEDS_PROOF: 'Needs evidence',
  INCOMPLETE_CHECK: 'Not verified',
  FIXED_BY_LATEST_SCAN: 'Fixed',
  ACCEPTED_RISK: 'Risk accepted',
  FALSE_POSITIVE: 'False positive',
};
export const fixed = (r: Risk) => r.currentState === 'FIXED_BY_LATEST_SCAN';
export const open = (r: Risk) =>
  !fixed(r) && r.currentState !== 'ACCEPTED_RISK' && r.currentState !== 'FALSE_POSITIVE';
export const blocker = (r: Risk) => open(r) && severityWeight(r.severity) >= 4;
export const rank = (a: Risk, b: Risk) =>
  Number(open(b)) - Number(open(a)) ||
  severityWeight(b.severity) - severityWeight(a.severity) ||
  (b.updatedAt || '').localeCompare(a.updatedAt || '');
export const filters = {
  Open: open,
  'AI suggestions': (_: Risk) => false,
  Security: (r: Risk) => r.securityFinding === true,
  Blockers: blocker,
  'Not assigned': (r: Risk) => open(r) && !r.workspaceId,
  'In a workspace': (r: Risk) => !!r.workspaceId,
  'Needs verification': (r: Risk) =>
    ['READY_TO_CHECK', 'INCOMPLETE_CHECK', 'NEEDS_PROOF'].includes(r.currentState),
  Fixed: fixed,
  'Accepted or dismissed': (r: Risk) => !open(r) && !fixed(r),
  All: (_: Risk) => true,
};
export type Filter = keyof typeof filters;
export function filterFor(value: string | null): Filter {
  return value && Object.hasOwn(filters, value) ? (value as Filter) : 'All';
}
// Service and consultation pages have their own pagination, so they rename the finding params.
export function findingReturn(
  productId: string,
  finding: string,
  params: Pick<URLSearchParams, 'get'>
) {
  const links = reviewsFor(productId);
  const page = Number(params.get('riskPage') || params.get('page') || 1);
  const href = links.finding(
    finding,
    filterFor(params.get('show')),
    Number.isSafeInteger(page) ? page : 1
  );
  const run = params.get('fromRun');
  if (run) return href + '&fromRun=' + encodeURIComponent(run);
  const origin = params.get('returnTo') || params.get('origin');
  return origin && ['product', 'home', 'dashboard','plan'].includes(origin)
    ? href + '&origin=' + origin
    : href;
}
export const isActive = (r: ScanRun) => ['RUNNING', 'QUEUED'].includes(r.status);
export const partial = (r: ScanRun) =>
  !isActive(r) && (r.status !== 'COMPLETED' || r.toolRuns.some(t => t.status !== 'COMPLETED'));
export const when = (date?: string) =>
  date && Number.isFinite(Date.parse(date)) ? shortDateTime(date) : 'Date unavailable';
export const runTitle = (r: ScanRun, summary: ProductScannerSummary) => {
  const source = summary.sources.find(s => s.id === r.scanSourceId);
  if (r.triggerType === 'EXTERNAL_IMPORT')
    return ['Imported report', source?.displayName, r.branchRef].filter(Boolean).join(' / ');
  const title =
    source?.displayName ||
    {
      SAFE_STATIC: 'Repository',
      RUNTIME_BASELINE: 'Website',
      DEPENDENCY_CONTAINER: 'Container',
      CI_EVIDENCE: 'Imported report',
      DEEP_REVIEW: 'Code review',
    }[r.depth];
  return [title, r.branchRef].filter(Boolean).join(' / ');
};
// A run covers only its selected checks. Full-suite coverage is a separate measure.
export function latestReview(summary: ProductScannerSummary) {
  const run = summary.recentRuns[0];
  if (!run) return;
  const tools = run.toolRuns || [];
  const complete = tools.filter(t => t.status === 'COMPLETED').length;
  const counts = run.triggerType === 'EXTERNAL_IMPORT'
    ? (!partial(run) && !isActive(run) ? 'Report imported' : '')
    : tools.length ? complete + ' of ' + tools.length + ' selected checks finished' : '';
  const state = isActive(run)
    ? run.status === 'QUEUED'
      ? 'Queued'
      : 'In progress'
    : run.status === 'FAILED'
      ? 'Failed'
      : run.status === 'CANCELED'
        ? 'Cancelled'
        : partial(run)
          ? 'Incomplete'
          : counts
            ? ''
            : 'Completed';
  return {
    label: [state, counts].filter(Boolean).join(' · '),
    context: [runTitle(run, summary), when(run.completedAt || run.startedAt || run.createdAt)]
      .filter(Boolean)
      .join(' · '),
    incomplete: partial(run),
  };
}
export function reviewsFor(productId: string) {
  const home = productWorkspaceRoute(productId, 'findings');
  const url = (view: string, params: Record<string, string> = {}) =>
    home + '&' + new URLSearchParams({ view, ...params });
  const list = (show: Filter = 'All', page = 1) =>
    url('risks', {
      ...(show === 'All' ? {} : { show }),
      ...(page > 1 ? { page: String(page) } : {}),
    });
  return {
    product: productWorkspaceRoute(productId),
    plan: productWorkspaceRoute(productId,'actions'),
    note: (id: string, show: Filter = 'All', page = 1) =>
      list(show, page) + '&note=' + encodeURIComponent(id),
    home,
    list,
    scopedWorkspace: (id: string, href: string) => {
      const query = new URLSearchParams(href.split('?')[1]);
      query.set('tab', 'workspaces');
      query.delete('view');
      query.set('workspace', id);
      query.set('workspaceView', 'proof');
      query.set('workspaceProofView', 'findings');
      return productWorkspaceRoute(productId) + '?' + query;
    },
    finding: (id: string, show: Filter = 'All', page = 1) =>
      list(show, page) + '&finding=' + encodeURIComponent(id),
    history: url('history'),
    run: (run: string) => url('history', { run }),
    ai: url('review'),
    aiReport: (report: string) => url('review', { report }),
    setup: url('technical', { proof: 'run', setup: 'run' }),
    settings: url('technical', { proof: 'run' }),
    importReport: url('technical', { proof: 'run', setup: 'attach' }),
    coverage: url('technical', { proof: 'result' }),
    tools: url('technical'),
    mapping: url('technical', { proof: 'fix' }),
    evidence: url('evidence'),
    groups: url('groups'),
    workspace: (id: string) =>
      productWorkspaceRoute(productId, 'workspaces') +
      '&workspace=' +
      encodeURIComponent(id) +
      '&workspaceView=proof&workspaceProofView=findings',
  };
}
export type ReviewLinks = ReturnType<typeof reviewsFor>;

// Rebuild a product-relative route. Never accept a raw redirect from a nested view.
export function noteReturn(links: ReviewLinks, id: string, params: Pick<URLSearchParams, 'get'>) {
  const page = Number(params.get('page'));
  const url = links.note(
    id,
    filterFor(params.get('show')),
    Number.isSafeInteger(page) && page > 0 ? page : 1
  );
  const context = new URLSearchParams();
  const space = params.get('space');
  const origin = params.get('origin');
  if (space) {
    context.set('space', space);
    for (const key of ['scope', 'item', 'milestone']) {
      const value = params.get(key);
      if (value) context.set(key, value);
    }
    if (origin === 'workspace') context.set('origin', origin);
  } else if (origin === 'product' || origin === 'home' || origin === 'plan') context.set('origin', origin);
  const query = context.toString();
  return query ? url + '&' + query : url;
}
