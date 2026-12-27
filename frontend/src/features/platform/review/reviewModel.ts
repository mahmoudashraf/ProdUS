import type { ScannerRiskThread } from '../types';

export type RelatedFindings = Map<string, { risk: ScannerRiskThread; href: string }>;

export const reviewPath = '/scanner/reviews';
export const repositoriesPath = reviewPath + '/repositories';

export const isCommit = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);

export type ReviewRepository = {
  id: string;
  provider: 'GITHUB' | 'GITLAB';
  name: string;
  branch: string;
  revision: string;
  updatedAt: number;
  privateRepositoryId?: number;
};

export type ReviewRepositories = {
  enabled: boolean;
  repositories: ReviewRepository[];
  privateRepositories?: string[];
  githubSelfService?: boolean;
};

export type RepositoryConnection = {
  productId: string;
  url: string;
  branch?: string;
  authorized: true;
  privateAccess?: true;
};

export type RepositoryScan = { scanId: string; findings: number; files: number };

export function isGitHubRepositoryUrl(url: string) {
  return /^https:\/\/github\.com\/[^/?#\s]+\/[^/?#\s]+\/?$/i.test(url.trim());
}

export type ReviewSource = {
  provider?: string;
  repositoryId?: string | null;
  repository: string;
  revision: string;
  files: { id: string; path: string }[];
};

export const evidenceKindLabels = {
  DOCUMENTED: 'Documented claim',
  OBSERVED_CHECK: 'Check observed in source',
  CI_DEFINITION: 'Verification step defined',
  CI_ATTESTATION: 'Recorded CI attestation',
  TEST_DEFINITION: 'Test definition',
  TEST_RESULT: 'Recorded software test result',
} as const;

type Citation = {
  title: string;
  path: string;
  line: number;
  reason: string;
  impact: string;
};

export type SourceFinding = Citation & {
  priority: string;
  confidence: string;
  recommendation: string;
  service: string;
  verify: string;
};

type SafeguardEvidence = Citation & {
  evidenceKind: keyof typeof evidenceKindLabels;
  effectiveness: 'unverified';
};

export const isInventory = (area: unknown): area is 'CONTROLS' | 'SK_LIB_CONTROLS' =>
  area === 'CONTROLS' || area === 'SK_LIB_CONTROLS';

export type SourceUpdate = {
  identities?: string[];
  revision?: string;
  verification?: {
    outcome: 'supported' | 'still-open' | 'inconclusive';
    path: string;
    line: number;
    reason: string;
  };
  paths?: string[];
  eligibleFiles?: number;
  reviewedLines?: number;
  focus: number[];
} & (
  | { topic: 'CONTROLS' | 'SK_LIB_CONTROLS'; effectiveness: 'unverified'; findings: SafeguardEvidence[] }
  | {
      topic: Exclude<ReviewArea | 'OVERVIEW', 'CONTROLS'>;
      findings: (SourceFinding | SafeguardEvidence)[];
    }
);

export type EvidenceChoice = {
  evidenceId: string;
  scanId: string;
  scanDate: string;
  title: string;
  severity: string;
  confidence: string;
};

export const productSkillLabels = {
  LIVE_FUNCTIONS: 'Simulated success',
  FEATURE_GAPS: 'Feature completeness',
  API_CONTRACTS: 'Frontend and API',
  CRITICAL_FLOW: 'Customer journey',
  DATA_INTEGRITY: 'Data integrity',
  BUSINESS_RULES: 'Business rules',
  TEST_GAPS: 'Critical test gaps',
  AI_CODE_CLEANUP: 'AI-built code cleanup',
  ERROR_RECOVERY: 'Error recovery',
  OBSERVABILITY: 'Monitoring and alerts',
  ENV_CONFIG: 'Environment setup',
  INTEGRATIONS: 'External integrations',
  AI_QUALITY: 'AI response quality',
  PAYMENTS: 'Payment journey',
  RESOURCE_COST: 'Resource efficiency',
} as const;

export const improvementLabels = {
  SQL_QUERIES: 'SQL queries',
  REQUEST_LATENCY: 'Request speed',
  CODE_SIZE: 'Simpler code',
  FRONTEND_WEIGHT: 'Page download size',
  DELIVERY_PIPELINE: 'Delivery pipeline',
  ...productSkillLabels,
} as const;

export const reviewAreaLabels = {
  PERFORMANCE: 'Performance',
  RELIABILITY: 'Reliability',
  MAINTAINABILITY: 'Code readability',
  DEVOPS: 'Release readiness',
  ARCHITECTURE: 'Architecture',
  CONTROLS: 'Documented safeguards',
  ...improvementLabels,
} as const;
export type StudioArea = `SK_${string}`;
export type ReviewArea = keyof typeof reviewAreaLabels | StudioArea;
export type SkillCard = {
  area: StudioArea;
  name: string;
  category: string;
  description: string;
  service: string;
  digest: string;
};

export function isStudioArea(area: string): area is StudioArea {
  return area.length >= 5 && area.length <= 31 && /^SK_[A-Z]+(?:_[A-Z]+)*$/.test(area);
}

export function areaLabel(area: string, skills?: SkillCard[]): string {
  if (area.startsWith('SK_LIB_') && Object.hasOwn(reviewAreaLabels, area.slice(7)))
    return skills?.find(skill => skill.area === area)?.name ?? areaLabel(area.slice(7));
  if (isStudioArea(area))
    return (
      skills?.find(skill => skill.area === area)?.name ??
      area
        .slice(3)
        .toLowerCase()
        .replaceAll('_', ' ')
        .replace(/^./, c => c.toUpperCase())
    );
  return Object.hasOwn(checkLabels, area) ? checkLabels[area as keyof typeof checkLabels] : area;
}

export const isReviewArea = (area: string): area is ReviewArea =>
  Object.hasOwn(reviewAreaLabels, area) || isStudioArea(area);
export type FixSelection = {
  journey: string;
  work: number;
  step: string;
  note: number;
};

export type FixComparison = FixSelection & {
  baseline: string;
  repository: string;
  topic: Exclude<ReviewArea, 'CONTROLS'>;
  path: string;
  line: number;
  text: string;
  title: string;
  proof: string;
  target: string;
};

export const checkLabels = { OVERVIEW: 'Overview', ...reviewAreaLabels };
const supportedAreas = Object.keys(reviewAreaLabels) as ReviewArea[];
// Missing plans and older grants cover only the original pair, never the whole catalogue.
export const defaultAreas: ReviewArea[] = ['PERFORMANCE', 'RELIABILITY'];

export function reviewPlan(areas?: ReviewArea[] | null) {
  return ['OVERVIEW' as const, ...(areas ?? defaultAreas)];
}

export type ReviewAllowance = {
  decisionProfile?: {
    pin: string;
    profile: { id: 'adaptive.v1' | 'adaptive.v2' };
    maxSteers: number;
    maxFollowUps: number;
    turnSeconds: number;
    deadlineSeconds: number;
  };
  reservationStarts?: number | null;
  reservationMicrosPerTurn?: number | null;
  timeLimitSeconds?: number | null;
};

export function reservedFollowUps(profile: ReviewAllowance['decisionProfile'], topics: number) {
  return profile && topics > 0 && topics < profile.maxSteers ? profile.maxFollowUps : 0;
}

export function reviewDuration({ deadlineSeconds }: NonNullable<ReviewAllowance['decisionProfile']>) {
  if (!Number.isSafeInteger(deadlineSeconds) || deadlineSeconds <= 0) return 'Review time limit unavailable.';
  const minutes = deadlineSeconds % 60 === 0;
  const value = minutes ? deadlineSeconds / 60 : deadlineSeconds;
  const unit = minutes ? 'minute' : 'second';
  return `Review runs for up to ${value} ${unit}${value === 1 ? '' : 's'} after it starts.`;
}

export type ReviewPackage = {
  id: string;
  title: string;
  description: string;
  areas: ReviewArea[];
};

export type ReviewOptions = ReviewAllowance & {
  skills?: SkillCard[] | null;
  reviewPackages?: ReviewPackage[];
  availableAreas?: string[] | null;
  maxAreas?: number;
  maxReviewAreas?: number;
  admissionNote?: string;
  sourceAvailable?: boolean;
  evidenceAvailable?: boolean;
  ownerEvidence?: boolean;
  source?: ReviewSource | null;
  sourceScanId?: string | null;
  available: boolean;
  syntheticReview?: boolean;
  codexSnapshot?: string | null;
  choices: EvidenceChoice[];
  recent: {
    reviewAreas?: ReviewArea[] | null;
    archived?: boolean;
    mode?: 'SOURCE' | 'EVIDENCE' | 'LEGACY';
    ref: string;
    scanId: string | null;
    expiresAt: number;
    outcome: string | null;
    selected: number;
    started: boolean;
  }[];
};

export function reviewCapacity(options: ReviewOptions) {
  const offered = options.availableAreas ?? defaultAreas;
  const published = (options.skills ?? []).filter(
    skill =>
      isStudioArea(skill.area) &&
      offered.includes(skill.area) &&
      !!skill.name?.trim() &&
      /^[0-9a-f]{64}$/.test(skill.digest)
  );
  // A Studio catalogue is authoritative, even when every skill is disabled.
  const availableAreas: ReviewArea[] = Array.isArray(options.skills)
    ? [...new Set(published.map(skill => skill.area))]
    : supportedAreas.filter(area => offered.includes(area));
  const limit = options.maxAreas ?? options.maxReviewAreas ?? defaultAreas.length;
  const maxAreas =
    Number.isInteger(limit) && limit > 0 ? Math.min(6, availableAreas.length, limit) : 0;
  return { availableAreas, maxAreas };
}

export type ReviewSelection = {
  approvedDecisionProfile?: string;
  retainFindings?: true;
  approvedSkillDigests?: Record<string, string>;
  verification?: FixSelection;
  reviewAreas?: ReviewArea[];
  approvedReservationMicros?: number;
  requestId: string;
  scanId: string | null;
  evidenceIds: string[];
  approveReadOnlyReview: true;
  approveSyntheticReview?: true;
  approveOwnerEvidence?: true;
  approveSecurityGuidance?: true;
  approveNativeCheckout?: true;
  approvedCodexSnapshot?: string;
  approvedSourceRevision?: string;
};

type ReviewEvent = {
  type: 'progress' | 'proposal' | 'final';
  cursor: string;
  status?: string;
  proposalId?: string;
  revision?: number;
  evidenceRefs?: string[];
  summary?: string;
  message?: string;
  progress?: number;
  total?: number;
  coverage?: string[];
  gaps?: string[];
};

export type SavedReview = Pick<ReviewReport, 'ref' | 'productId' | 'skills' | 'sourceUpdates' | 'source'> & {
  origin: 'chat' | 'review';
  result: 'pending' | 'complete' | 'incomplete';
  startedAt: number;
};

export type ReviewReport = {
  retainsFindings?: boolean;
  skills?: SkillCard[];
  verification?: FixComparison;
  verificationReview?: boolean;
  reviewAreas?: ReviewArea[] | null;
  currentCheck?: ReviewArea | 'OVERVIEW';
  archived?: boolean;
  prioritizedCount?: number;
  detailCount?: number;
  evidenceUpdates?: {
    step: number;
    focus: string;
    reason: string;
    check: string;
    advice?: { limitation: string; fix: string; verification: string };
  }[];
  source?: ReviewSource;
  sourceUpdates?: SourceUpdate[];
  deliveredMethods?: string[];
  selectionDigest?: string;
  codexSnapshot?: string;
  readinessUpdates?: string[];
  productId: string;
  scanId: string | null;
  ref: string;
  started: boolean;
  status?: string;
  outcome: string | null;
  deadline: number | null;
  expiresAt: number;
  stopping?: boolean;
  cancelRequested?: boolean;
  stopUnconfirmed?: boolean;
  awaitingFinal?: boolean;
  delayed?: boolean;
  offline?: boolean;
  revision?: number;
  inputRequestId?: string;
  questions?: string[];
  jobState: string;
  evidenceIds: string[];
  evidence: Record<string, string>;
  timeline: ReviewEvent[];
};

export const dateLabel = (date: string | number) =>
  new Date(date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export const planningDeadline = (expiresAt: number) =>
  new Date(expiresAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'long' });

export function hasPlanningWindow(
  review: Pick<ReviewReport, 'reviewAreas' | 'expiresAt' | 'outcome' | 'archived'>
) {
  return (
    !review.archived &&
    review.expiresAt > Date.now() &&
    (!review.outcome || review.outcome === 'completed') &&
    review.reviewAreas?.some(isInventory) &&
    review.reviewAreas.length > 1
  );
}

function stepUpdate(event?: ReviewEvent) {
  const { progress, total, status, message, summary } = event ?? {};
  const percent =
    progress != null && total && total > 0 && progress >= 0 && progress <= total
      ? Math.round((progress / total) * 100)
      : null;
  const label =
    status === 'dispatching'
      ? 'Contacting the review worker'
      : status === 'observation'
        ? 'Evidence received'
        : status === 'completed'
          ? 'Evidence collection finished'
          : '';
  return { percent, description: message || summary || label };
}

export function reviewChecks(review: ReviewReport) {
  const plan = reviewPlan(review.reviewAreas);
  const topics = new Set(review.sourceUpdates?.map(update => update.topic));
  const received = plan.filter(topic => topics.has(topic)).length;
  const safeguardsOnly = review.reviewAreas?.length === 1 && isInventory(review.reviewAreas[0]);
  return { plan, topics, received, safeguardsOnly };
}

export function reviewProgress(review: ReviewReport) {
  const checks = reviewChecks(review);
  const proposals = new Map<string, ReviewEvent>();
  let progress: ReviewEvent | undefined;
  let final: ReviewEvent | undefined;
  for (const event of review.timeline) {
    if (event.type === 'proposal' && event.proposalId) proposals.set(event.proposalId, event);
    if (event.type === 'progress') progress = event;
    if (event.type === 'final') final = event;
  }
  const pastDeadline = !!review.deadline && Date.now() >= review.deadline;
  const paused = review.status === 'PAUSED' || review.status === 'WAITING_FOR_INPUT';
  const managerStopped = ['FAILED', 'CANCELLED', 'EXPIRED', 'TIMED_OUT'].includes(
    review.status ?? ''
  );
  const workerFinished = ['completed', 'failed', 'expired', 'cancelled'].includes(review.jobState);
  const needsOwner =
    !!review.inputRequestId &&
    !!review.questions?.some(question => question.trim()) &&
    !review.delayed &&
    !review.offline &&
    !pastDeadline &&
    !managerStopped;
  // The manager can finish before its signed final event reaches ProdUS.
  const preparing =
    review.started &&
    !review.outcome &&
    !review.archived &&
    !review.stopping &&
    !review.offline &&
    !paused &&
    !managerStopped &&
    !review.inputRequestId &&
    !pastDeadline &&
    (review.jobState === 'completed' || !!review.awaitingFinal);
  const needsRecovery =
    !preparing &&
    !review.outcome &&
    !review.stopping &&
    (!review.started ||
      review.offline ||
      managerStopped ||
      review.delayed ||
      review.awaitingFinal ||
      pastDeadline ||
      (!needsOwner && (workerFinished || !!review.inputRequestId)));
  const state = () => {
    if (review.outcome === 'completed') {
      if (
        review.detailCount === 0 ||
        (review.prioritizedCount != null && review.prioritizedCount < review.evidenceIds.length)
      )
        return 'Review incomplete';
      if (review.source && !review.archived && checks.received < checks.plan.length)
        return 'Some checks were missed';
      return checks.safeguardsOnly ? 'Safeguards inventory complete' : 'Review complete';
    }
    if (review.outcome === 'cancelled')
      return review.stopUnconfirmed ? 'Worker stop not confirmed' : 'Review cancelled';
    if (review.outcome === 'failed') return 'Review failed';
    if (review.outcome === 'partial') return 'Review incomplete';
    if (review.outcome === 'expired') return 'Review expired';
    if (!review.started) return 'Start not confirmed';
    if (review.offline) return 'Showing saved updates';
    if (review.stopping)
      return review.cancelRequested ? 'Cancellation requested' : 'Review stopping';
    if (pastDeadline) return 'Time limit reached';
    if (managerStopped) {
      if (review.status === 'CANCELLED') return 'Review cancelled';
      if (review.status === 'EXPIRED' || review.status === 'TIMED_OUT') return 'Review expired';
      return 'Review failed';
    }
    if (preparing) return 'Preparing your recommendation';
    if (needsOwner) return 'LoomAI has a question';
    if (review.delayed || review.inputRequestId) return 'Checking for missing updates';
    if (paused) return 'Review paused';
    if (['failed', 'expired', 'cancelled'].includes(review.jobState))
      return 'Worker stopped. Waiting for the final assessment';
    if (review.jobState === 'running')
      return review.source ? 'Reviewing your code' : 'Reviewing selected evidence';
    return 'Starting review';
  };
  return {
    checks,
    title: state(),
    proposals: [...proposals.values()],
    final,
    step: stepUpdate(preparing ? undefined : progress),
    preparing,
    managerStopped,
    needsRecovery,
    needsOwner,
    busy:
      preparing ||
      (!workerFinished &&
        !review.outcome &&
        !review.stopping &&
        !paused &&
        !review.inputRequestId &&
        !needsRecovery),
  };
}
