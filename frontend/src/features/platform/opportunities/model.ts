import type { AiJourneyView } from '../ownerWorkspaceJourneyConfig';
import type {
  AiOpportunityUseCase as Idea,
  ProductProfile,
  ProductAiOpportunityContextResponse as Saved,
  ServiceModule,
  ServiceModuleRecommendation as Suggestion,
  AiAssistedProductAnalysisResponse as Analysis,
} from '../types';
import {
  ownerFacingAiText,
  serviceRecommendationKey,
  hasLiveAiOpportunityResult,
} from '../ownerProductAiOpportunityModel';

export type { Idea, Saved, Analysis, Suggestion };
export const text = ownerFacingAiText;
export const title = (item: Idea) => text(item.title) || 'Untitled opportunity';
export const value = (item: Idea) =>
  text(item.userValue) || text(item.businessValue) || text(item.workflow);
export const normalize = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
export const lines = (...lists: (string[] | undefined)[]) =>
  Array.from(
    new Set(
      lists
        .flatMap(rows => rows || [])
        .map(text)
        .filter((x): x is string => !!x)
    )
  );
export function date(value?: string) {
  const d = value ? new Date(value) : undefined;
  return d && Number.isFinite(d.getTime())
    ? d.toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Date unavailable';
}
export const savedItems = (ctx: Saved) =>
  ctx.hasAcceptedContext ? ctx.aiOpportunityReport?.useCases || [] : [];
export function firstStep(item: Idea) {
  return (
    text(item.recommendedServiceModules?.[0]?.expectedOutcome) ||
    'Pick one real example and compare the current approach with a simpler alternative.'
  );
}
export const shortLabel = (item: Idea) =>
  text(item.loomaiCapability) || text(item.loomaiCapabilityCode)?.replaceAll('_', ' ');
export const route = (
  id: string,
  view: AiJourneyView = 'opportunities',
  key?: string,
  sourceView?: string
) => {
  const params = new URLSearchParams({ tab: 'ai', view });
  if (key) params.set('opportunity', key);
  if (sourceView) params.set('sourceView', sourceView);
  return '/products/' + encodeURIComponent(id) + '?' + params;
};
// The API has no permanent use-case IDs. Never silently open another item after a reorder.
export function itemKey(item: Idea, index: number, items: Idea[]) {
  const label = normalize(item.title || '');
  const indexForTitle = items
    .slice(0, index)
    .filter(a => normalize(a.title || '') === label).length;
  let n = 0;
  for (const char of label) n = (Math.imul(n, 31) + char.charCodeAt(0)) >>> 0;
  return n.toString(36) + '-' + indexForTitle;
}
export function findItem(items: Idea[], key: string) {
  return items.find((idea, i) => itemKey(idea, i, items) === key);
}
export function relatedService(item: Suggestion | undefined, modules: ServiceModule[]) {
  if (!item) return;
  const aliases = [serviceRecommendationKey(item), normalize(item.moduleName || '')].filter(
    Boolean
  );
  return modules.find(
    m =>
      m.active &&
      m.visible &&
      [m.stableCode, m.slug, m.name].some(v => v && aliases.includes(normalize(v)))
  );
}
export function basis(product: ProductProfile, saved: Saved) {
  return JSON.stringify([
    product.id,
    product.updatedAt,
    product.summary,
    product.repositoryUrl,
    product.businessStage,
    saved.ownerApprovedAt,
    saved.analysisProviderRequestId,
    saved.projectIntelligenceId,
    savedItems(saved).map(x => x.title),
  ]);
}
export const isOutdated = (analysis: Analysis) =>
  analysis.intent.status !== 'READY_FOR_ACTION' ||
  !(Date.parse(analysis.intent.expiresAt) > Date.now());
export const goals = [
  'Explore the whole product',
  'Save time on repetitive tasks',
  'Help more customers finish a purchase',
  'Improve customer support',
  'Reduce operating costs',
];
export type Upload = { file: File; shared: boolean };
export function analysisForm(goal: string, note: string, uploads: Upload[]) {
  const body = new FormData();
  body.append('analysisMode', 'AI_OPPORTUNITIES');
  body.append('ownerMessage', ['Business goal: ' + goal, note.trim()].filter(Boolean).join('\n'));
  uploads.forEach(({ file, shared }, i) => {
    body.append('files', file);
    if (shared) body.append('aiSharedFileIndexes', String(i));
  });
  return body;
}
export const isUsable = hasLiveAiOpportunityResult;
export function confidence(n?: number) {
  return n == null ? '' : 'Confidence: ' + Math.round(n <= 1 ? n * 100 : n) + '%';
}
export function proofMissing(a: Analysis) {
  return (
    a.blockUnprovenAiDocumentUsage &&
    a.aiSharedDocuments.some(
      doc =>
        !(a.analysis.documentUsage || []).some(
          u =>
            (u.fileName?.toLowerCase() === doc.fileName?.toLowerCase() ||
              u.documentId === doc.attachmentId) &&
            u.status?.toUpperCase() === 'USED' &&
            u.accessMethod?.toUpperCase() === 'TEMPORARY_URL' &&
            !!u.evidence?.length
        )
    )
  );
}
