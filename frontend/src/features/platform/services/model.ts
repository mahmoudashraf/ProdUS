import {
  relatedService,
  route,
  savedItems,
  itemKey,
  title,
  text,
  type Saved,
} from '../opportunities/model';
import type { ServicesJourneyView } from '../ownerWorkspaceJourneyConfig';
import { open, rank, reviewsFor } from '../technical/reviews';
import type {
  ProductDiagnosis,
  ProductProfile,
  ProductizationCart,
  ScannerRiskThread,
  ServiceModule,
} from '../types';

export const serviceUrl = (
  id: string,
  view: ServicesJourneyView = 'recommend',
  params: Record<string, string> = {}
) =>
  '/products/' +
  encodeURIComponent(id) +
  '?' +
  new URLSearchParams({ tab: 'services', view, ...params });
export const briefKey = (owner: string, product: string, ref: string) =>
  ['service-question', owner, product, ref] as const;
export const terms = (m: ServiceModule) =>
  [
    m.priceRange ? m.priceRange + ' est.' : 'Quote needed',
    m.timelineRange || 'Timing to confirm',
  ].join(' · ');
export const outcome = (m: ServiceModule) =>
  m.ownerOutcome || m.expectedDeliverables || m.description;
export const available = (m: ServiceModule) => m.active && m.visible;
export const matches = (query: string, fields: (string | undefined)[]) => {
  const combined = fields.filter(Boolean).join(' ').toLowerCase();
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every(word => combined.includes(word));
};
export const searchCatalog = (all: ServiceModule[], query: string, category: string) =>
  all.filter(
    m =>
      available(m) &&
      (!category || category === (m.category?.id || 'other')) &&
      matches(query, [
        m.name,
        m.slug,
        m.stableCode,
        m.description,
        m.ownerOutcome,
        m.category?.name,
        m.suggestedTeamRoles,
        m.expectedDeliverables,
        m.aiAssistanceTags,
        m.serviceLayer,
      ])
  );
export type Reason = { source: string; why: string; href: string };
export type Picked = { service: ServiceModule; reasons: Reason[] };
const byStage = {
  IDEA: ['validation.business_alignment', 'Check the problem and who would pay before you build.'],
  PROTOTYPE: [
    'validation.product_readiness',
    'For a prototype, consider which gaps could get in the way of launch.',
  ],
  VALIDATED: [
    'validation.launch_risk',
    'Before launch, consider what could interrupt onboarding, payments or support.',
  ],
  LIVE: [
    'support.monthly_health_review',
    'For a live product, consider a regular review of incidents and running costs.',
  ],
  SCALING: [
    'scale.cost_to_scale',
    'As usage grows, consider how the cost of serving customers changes.',
  ],
} as const;
export function suggestions(
  id: string,
  all: ServiceModule[],
  risks: ScannerRiskThread[],
  saved?: Saved,
  diagnosis?: ProductDiagnosis,
  cart?: ProductizationCart,
  stage?: ProductProfile['businessStage']
) {
  const rows = new Map<string, Picked>();
  const add = (moduleId: string | undefined, reason: Reason) => {
    const service = all.find(m => m.id === moduleId && available(m));
    if (!service) return;
    const item: Picked = rows.get(service.id) || { service, reasons: [] };
    if (!item.reasons.some(r => r.href === reason.href && r.why === reason.why))
      item.reasons.push(reason);
    rows.set(service.id, item);
  };
  const current = risks.filter(r => r.productProfileId === id);
  for (const r of current.filter(r => open(r) && !r.workspaceId).sort(rank)) {
    add(r.recommendedModule?.id, {
      source: r.serviceMappingChangedAt ? 'Your mapping' : 'Technical review',
      why: r.title,
      href: reviewsFor(id).finding(r.id),
    });
  }
  if (cart?.productProfile?.id === id && cart.status === 'DRAFT') {
    for (const gap of cart.startReadiness?.gaps || [])
      if (gap.blocking)
        add(gap.serviceModule?.id, {
          source: 'Required for your draft',
          why: gap.title,
          href: serviceUrl(id, 'draft'),
        });
  }
  // A diagnosis is a snapshot. Do not revive a resolved or reassigned scanner finding.
  if (
    diagnosis?.productId === id &&
    diagnosis.status !== 'ARCHIVED' &&
    diagnosis.diagnosisSource !== 'SCANNER_READINESS'
  ) {
    for (const f of diagnosis.findings || []) {
      if (f.status !== 'OPEN' || f.normalizedFindingId) continue;
      const m = all.find(m =>
        f.recommendedModuleId
          ? m.id === f.recommendedModuleId
          : f.recommendedModuleCode
            ? m.stableCode === f.recommendedModuleCode
            : m.name === f.recommendedModuleName
      );
      add(m?.id, {
        source: 'Product assessment',
        why: f.title,
        href: '/products/' + id + '?tab=actions&view=map',
      });
    }
  }
  if (saved?.product?.id === id && saved.hasAcceptedContext) {
    const items = savedItems(saved);
    items.forEach((item, i) => {
      for (const s of item.recommendedServiceModules || [])
        if (s.accepted !== false)
          add(relatedService(s, all)?.id, {
            source: saved.aiOpportunityReport?.live ? 'Saved AI opportunity' : 'Saved opportunity',
            why: text(s.reason) || title(item),
            href: route(id, 'opportunity', itemKey(item, i, items)),
          });
    });
    for (const s of [
      ...(saved.recommendedServiceModules || []),
      ...(saved.aiOpportunityReport?.recommendedServiceModules || []),
      ...(saved.loomaiIntegrationOverview?.recommendedServiceModules || []),
    ]) {
      if (s.accepted === false) continue;
      add(relatedService(s, all)?.id, {
        source: 'Saved analysis',
        why:
          text(s.reason) || text(s.expectedOutcome) || 'Included in your saved product analysis.',
        href: route(id, 'details'),
      });
    }
  }
  const suggestion = stage && byStage[stage];
  if (suggestion) {
    const m = all.find(m => m.stableCode === suggestion[0]);
    if (m && !rows.has(m.id))
      add(m.id, {
        source: 'Product stage · ' + stage.toLowerCase(),
        why: suggestion[1],
        href: '/products/' + id,
      });
  }
  return Array.from(rows.values());
}
export function pages<T>(items: T[], page: string, size = 6) {
  const count = Math.max(1, Math.ceil(items.length / size));
  const index = Math.max(1, Math.min(count, Math.floor(Number(page)) || 1));
  return { items: items.slice((index - 1) * size, index * size), count, index };
}
