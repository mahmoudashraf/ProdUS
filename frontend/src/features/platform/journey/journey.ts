import {
  isInventory,
  isReviewArea,
  type ReviewReport,
  type SavedReview,
  type ReviewRepositories,
} from '../review/reviewModel';
import {
  citationLabel,
  groupSourceFindings,
  inventoryOnlyForPlanning,
  type SourceCitation,
} from '../review/sourceFindings';
export type Flags = {
  enabled: boolean;
  help: boolean;
  drafts: boolean;
  execution: boolean;
  assistance: boolean;
  assignments?: boolean;
  portfolio?: boolean;
  assessment?: boolean;
  reassessment: boolean;
};
export type Fields = Record<string, unknown>;
export type Entry = { version: number; command: string; kind: string; time: number; data: Fields };
export type Option = {
  slug?: string;
  stamp?: string;
  id: string;
  name: string;
  service?: string;
  workspace?: string;
  state?: string;
};
export type Offer = {
  recipient: string;
  name: string;
  role: string;
  mode: string;
  revision: number;
  availability: string;
  language: string;
  timezone: string;
  updated: number;
  deliverable: string;
  window: string;
  valid: string;
  currency: string;
  basis: string;
  min?: number;
  max?: number;
  rate?: number;
  fees?: number;
  minMinutes?: number;
  maxMinutes?: number;
  terms: string;
};
export type Brief = {
  id: string;
  recipient: string;
  version: number;
  state: string;
  brief: {
    mode: string;
    step?: string;
    questions?: string[];
    question: string;
    output: string;
    due: string;
    offer?: Offer;
    ceiling?: number;
  };
  quote?: { scope: string; total: number; currency: string; due: string; valid: string };
  feedback?: { note: string; limits: string; edits: { index: number; text: string }[] };
};
export type ServiceLink = {
  workspace: string;
  module: string;
  service: string;
  workspaceName: string;
  serviceName: string;
  lead?: string | null;
  estimate?: string | null;
  timeline?: string | null;
};
export type Journey = {
  improvement?: {
    candidates: string[];
    shortlist?: string[];
    snapshot?: string;
    advice?: {
      status: 'draft' | 'pending' | 'stale' | 'question' | 'unconfirmed';
      finding?: string;
      why?: string;
      outcome?: string;
      unknowns?: string[];
      question?: string;
    };
  };
  linkedServices?: Record<string, ServiceLink>;
  id: string | null;
  product: string | null;
  name?: string;
  version: number;
  next?: string;
  flags: Flags;
  entries: Entry[];
  savedReviews?: SavedReview[];
  hasConversation?: boolean;
  repositoryChat?: boolean;
  choices?: {
    risks: Option[];
    services: Option[];
    workspaces: Option[];
    modules?: { workspace: string; service: string; module: string }[];
  };
  offers?: Offer[];
  briefs?: Brief[];
  activity?: { command?: string; time: number; status: string }[];
  outstanding?: string[];
  readiness?: { staleChecks: string[]; outstanding: number; pilot: boolean; proceed: boolean };
  releaseScope?: { version: string; code: string; blockers: number; revisions: string[] };
  scopeChanged?: boolean;
  recovery?: { version: number; confirmed: boolean };
  closed?: boolean;
  milestones?: Record<string, { title: string; status: string; changed: boolean }>;
  safeSummary?: { outcome: string; asOf: number };
  optedOut?: boolean;
  reminder?: string;
};
export type Context = {
  note?: Entry | undefined;
  destination?: string | undefined;
  j: Journey;
  go: (page: string) => void;
  save: (kind: string, data: Fields, after?: string) => void;
  busy: boolean;
  review?: ReviewReport | undefined;
  page: string;
  origin?: string | undefined;
  proofTarget?: string | undefined;
  source?: Entry | undefined;
};
export const last = (j: Journey, k: string) =>
  j.entries.findLast(
    e => e.kind === k || (k === 'guide' && e.kind === 'response' && !!e.data.guide)
  );
// Both a manually attached observation and an accepted note can identify the same work.
export function appliedFindings(j: Journey) {
  const refs = new Set<string>();
  const sources: Fields[] = [];
  for (const entry of j.entries) {
    if (entry.kind !== 'apply') continue;
    for (const step of entry.data.steps as { evidenceRefs?: string[]; observation?: Fields }[]) {
      if (step.observation) sources.push(step.observation);
      step.evidenceRefs?.forEach(ref => refs.add(ref));
    }
  }
  for (const e of j.entries) {
    if (e.kind === 'finding' && refs.has('e' + e.version)) sources.push(e.data);
  }
  return sources;
}

type PlanningItem = {
  id: string;
  name: string;
  summary: string;
  proof: string;
  citations?: SourceCitation[];
  detail?: string;
};

export const ownerNotesLabel = 'Plan from my own notes';

export function ownerNoteAreas(review: ReviewReport, connections?: ReviewRepositories) {
  const { source, timeline } = review;
  const final = timeline.at(-1);
  // The report's repositoryId identifies evidence, not the connection's source id.
  if (
    !review.productId ||
    !review.ref ||
    review.scanId !== null ||
    review.outcome !== 'completed' ||
    review.jobState !== 'completed' ||
    review.awaitingFinal ||
    review.verification ||
    review.verificationReview ||
    final?.type !== 'final' ||
    final.status !== 'completed' ||
    !source?.repositoryId ||
    source.provider !== 'GITHUB' ||
    !/^[a-f0-9]{40}$/.test(source.revision) ||
    !connections?.enabled ||
    !connections.repositories.some(
      pin =>
        pin.provider === source.provider &&
        pin.name === source.repository &&
        pin.revision === source.revision &&
        pin.privateRepositoryId == null
    )
  )
    return [];
  return (review.reviewAreas ?? []).filter(area => !isInventory(area) && isReviewArea(area));
}

type FindingSource = Pick<
  ReviewReport,
  | 'ref'
  | 'verification'
  | 'verificationReview'
  | 'archived'
  | 'sourceUpdates'
  | 'evidenceUpdates'
  | 'timeline'
  | 'reviewAreas'
>;

function planningItems(review: FindingSource): PlanningItem[] {
  if (review.verification || review.verificationReview) return [];
  if (review.archived && inventoryOnlyForPlanning(review)) return [];
  // Keep the report's original positions: the API checks these against the saved review.
  if (review.archived) {
    return review.timeline.flatMap((event, i) => {
      const final = event.type === 'final' && event.status === 'completed';
      if (
        !event.summary?.trim() ||
        !(
          final ||
          (event.type === 'proposal' && ['revised', 'provisional'].includes(event.status || ''))
        )
      )
        return [];
      const id = '0:' + i;
      return [
        {
          id,
          name: final ? 'Final assessment' : 'Recommendation ' + (i + 1),
          summary: event.summary,
          proof: '',
        },
      ];
    });
  }
  if (review.sourceUpdates) {
    return groupSourceFindings(review.sourceUpdates).map(({ id, finding, citations }) => ({
      id,
      name: finding.title,
      summary: [finding.title, finding.impact, finding.recommendation, finding.verify]
        .filter(Boolean)
        .join(' '),
      proof: finding.verify,
      citations,
      detail: citationLabel(citations),
    }));
  }
  return (review.evidenceUpdates || []).map((s, i) => ({
    id: i + ':0',
    name: i + 1 + '. ' + (s.check || s.reason),
    summary: s.check || s.reason,
    proof: s.check,
  }));
}

export function savedFindings(j: Journey, review?: FindingSource) {
  if (!review) return [];
  const goal = last(j, 'goal')?.version ?? 0;
  const applied = appliedFindings(j);
  const notes = j.entries.filter(
    e => e.kind === 'finding' && e.version > goal && e.data.basis !== 'owner'
  );
  return planningItems(review).map(item => {
    // Pre-grouping notes and direct work may reference any original step, not just the first.
    const ids = new Set([item.id, ...(item.citations ?? []).map(c => c.step + ':' + c.index)]);
    const identities = new Set<string>();
    if ('result' in review && review.result === 'complete') {
      for (const id of ids) {
        const [step, index] = id.split(':').map(Number);
        const stable = review.sourceUpdates?.[step!]?.identities?.[index!];
        if (stable) identities.add(stable);
      }
    }
    const matches = (s: Fields) =>
      (typeof s.identity === 'string' && identities.has(s.identity)) ||
      (s.review === review.ref &&
        (s.basis === 'assessment') === !!review.archived &&
        ids.has(s.step + ':' + s.index));
    const accepted = notes.filter(e => matches(e.data));
    const note = accepted.find(e => e.data.planningEligible !== false) ?? accepted[0];
    return {
      ...item,
      identity: [...identities][0],
      matches,
      note,
      accepted: !!note,
      planned: applied.some(matches),
    };
  });
}
export const money = (cents: unknown, currency = 'USD') =>
  typeof cents === 'number'
    ? new Intl.NumberFormat('en', { style: 'currency', currency }).format(cents / 100)
    : 'Not known';
export function estimate(o: Offer) {
  if (o.basis === 'quote' || o.min == null || o.max == null) return 'Quote needed';
  return (
    money(o.min, o.currency) +
    (o.min === o.max ? '' : ' to ' + money(o.max, o.currency)) +
    ' ' +
    o.currency
  );
}
export const roles = [
  'Business analyst',
  'Business developer',
  'Market researcher',
  'Product designer',
  'Operations specialist',
  'Security engineer',
  'DevOps engineer',
  'Performance engineer',
  'Software engineer',
];
export const outcomes: Record<string, string> = {
  'Business analyst': 'A customer profile, the problem and the biggest market risk.',
  'Business developer': 'A target buyer, pricing options and a sales approach.',
  'Market researcher': 'A sourced comparison of alternatives and reasons to switch.',
  'Product designer': 'A customer flow to try and features to defer.',
  'Operations specialist': 'A practical plan for supporting customers at launch.',
  'Security engineer': 'A review of data handling and a plan to verify improvements.',
  'DevOps engineer': 'A release and recovery rehearsal with named responders.',
  'Performance engineer': 'A plan to reduce delays and measure the change under load.',
  'Software engineer': 'A proposed code change and a way to verify the fix.',
};
export function findingSpecialist(suggested?: string, area?: string, service?: string) {
  const match = roles.find(role => suggested?.trim().toLowerCase() === role.toLowerCase());
  if (match) return match;
  const context = [suggested, area, service].join(' ');
  if (/security|secrets|credential|privacy/i.test(context)) return 'Security engineer';
  if (area === 'CRITICAL_FLOW') return 'Product designer';
  if (area === 'BUSINESS_RULES') return 'Business analyst';
  if (area === 'RESOURCE_COST') return 'Operations specialist';
  if (area === 'OBSERVABILITY' || area === 'ENV_CONFIG') return 'DevOps engineer';
  if (/performance|latency|load testing|sql_queries|frontend_weight/i.test(context))
    return 'Performance engineer';
  if (/devops|release|deployment|reliability|infrastructure|delivery_pipeline/i.test(context))
    return 'DevOps engineer';
  return 'Software engineer';
}
export function roleFor(
  j: Journey,
  page: string,
  question?: string,
  planVersion?: number,
  proofTarget?: string
) {
  const goal = String(question ?? last(j, 'goal')?.data.goal ?? '');
  if (page === 'followup') return 'Operations specialist';
  if (page === 'plan') {
    const draft = j.entries.find(e => e.version === planVersion && e.data.task === 'journey-plan');
    const refs = draft?.data.refs;
    const since = last(j, 'goal')?.version ?? 0;
    const findings = j.entries.filter(
      e =>
        e.kind === 'finding' &&
        e.version > since &&
        (!Array.isArray(refs) || refs.includes('e' + e.version))
    );
    if (findings.length) {
      const roles = new Set(
        findings.map(({ data }) => {
          const first = Array.isArray(data.citations) ? data.citations[0] : undefined;
          return findingSpecialist(undefined, String(data.topic ?? first?.topic ?? ''));
        })
      );
      return roles.size === 1 ? [...roles][0]! : 'Software engineer';
    }
  }
  if (page === 'proof' && proofTarget) {
    const [version, ref] = proofTarget.split(':');
    const work = j.entries.find(e => e.kind === 'apply' && e.version === Number(version));
    const step = (work?.data.steps as Fields[] | undefined)?.find(s => s.ref === ref);
    const refs = step?.evidenceRefs;
    const notes = j.entries
      .filter(e => e.kind === 'finding' && Array.isArray(refs) && refs.includes('e' + e.version))
      .map(e => e.data);
    if (step?.observation) notes.push(step.observation as Fields);
    const service = j.linkedServices?.[proofTarget]?.serviceName;
    if (notes.length || service) {
      const specialists = new Set(
        notes.map(note =>
          findingSpecialist(
            undefined,
            String(
              note.topic ?? (Array.isArray(note.citations) ? note.citations[0]?.topic : '') ?? ''
            ),
            service
          )
        )
      );
      return specialists.size === 1
        ? [...specialists][0]!
        : findingSpecialist(undefined, undefined, service);
    }
  }
  if (['proof', 'decision'].includes(page)) return 'DevOps engineer';
  if (page === 'demand') return 'Business analyst';
  if (page === 'fact' || page === 'alternative') return 'Market researcher';
  if (page === 'guide') return 'Business analyst';
  if (/security|sensitive|personal data|privacy|customer data/i.test(goal))
    return 'Security engineer';
  if (page === 'plan') return 'Product designer';
  if (/support load|cost|capacity|onboarding/i.test(goal)) return 'Operations specialist';
  if (/recovery|reliability|deployment|release/i.test(goal)) return 'DevOps engineer';
  if (/competitor|alternative|switch/i.test(goal)) return 'Market researcher';
  if (/sales|paying|pilot offer/i.test(goal)) return 'Business developer';
  return 'Business analyst';
}
export const stepForHelp = (step: string) =>
  (
    ({
      demand: 'fact',
      alternative: 'fact',
      followup: 'decision',
      'fact:recovery': 'decision',
      preview: 'plan',
      approve: 'plan',
      apply: 'proof',
    }) as Record<string, string>
  )[step] ||
  (['goal', 'fact', 'guide', 'plan', 'proof', 'decision'].includes(step) ? step : 'home');
export const pathFor = (product?: string | null) =>
  product ? '/products/' + product + '/journey' : '/journey';
export const apiFor = (product?: string | null) =>
  '/journeys' + (product ? '?product=' + encodeURIComponent(product) : '');
export const today = () => new Date().toISOString().slice(0, 10);
export const lines = (text: string) =>
  text
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(Boolean);
export const title = (key: string) =>
  key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replaceAll('-', ' ')
    .replace(/^./, s => s.toUpperCase());
export const names: Record<string, string> = {
  services: 'Services',
  findings: 'Plan from your review',
  finding: 'Accepted observation',
  steps: 'Choose another step',
  goal: 'Review question',
  demand: 'Customers and market fit',
  alternative: 'Competitors',
  fact: 'Add evidence',
  guide: 'Questions for a specialist',
  experiment: 'Previous test',
  start: 'Saved criteria',
  result: 'Past results',
  costs: 'Time and cost',
  calculated: 'Monthly capacity',
  trial: 'Past task notes',
  summary: 'Decision summary',
  plan: 'Plan the work',
  preview: 'Review changes',
  approve: 'Confirm work',
  proof: 'Check the result',
  decision: 'Record your decision',
  followup: 'Record a follow-up',
  reminder: 'Review reminder',
  history: 'Decision history',
  assist: 'Ask LoomAI',
  suggestion: 'Review suggestion',
  help: 'Who can help?',
  brief: 'Review the brief',
  responses: 'Replies and quotes',
  product: 'Connect my repository',
  apply: 'Work saved',
  response: 'Feedback',
  keep: 'Saved next step',
  assistance: 'LoomAI suggestion',
  send: 'Request sent',
};
