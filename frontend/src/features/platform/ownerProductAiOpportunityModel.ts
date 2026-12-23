import type {
  AiAssistedProductAnalysisResponse,
  AiOpportunityUseCase,
  ProductAiOpportunityContextResponse,
  ServiceModuleRecommendation,
} from './types';

export interface AiOpportunitySelectionState {
  useCaseKeys: string[];
  serviceModuleKeys: string[];
  scannerFocus: string[];
  nextSteps: string[];
}

export const emptyAiOpportunitySelection: AiOpportunitySelectionState = {
  useCaseKeys: [],
  serviceModuleKeys: [],
  scannerFocus: [],
  nextSteps: [],
};

export const useCaseKey = (useCase: AiOpportunityUseCase, index: number) =>
  `${(useCase.title || `Opportunity ${index + 1}`).trim().toLowerCase()}::${index}`;

export const serviceRecommendationKey = (recommendation: ServiceModuleRecommendation) =>
  (recommendation.moduleCode || recommendation.moduleName || '').trim().toLowerCase();

const cleanList = (values?: string[]) => (values ?? []).map(value => value.trim()).filter(Boolean);

export function ownerFacingAiText(value?: string | null) {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  const looksLikeStructuredDiagnostic =
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'));
  if (looksLikeStructuredDiagnostic) {
    try {
      JSON.parse(trimmed);
      return undefined;
    } catch {
      // Keep non-JSON prose that happens to use braces.
    }
  }
  if (
    /provider response|configured ai provider|required documentusage|temporary document|transient file inputs/i.test(
      trimmed
    )
  ) {
    return undefined;
  }
  return trimmed;
}

export const hasLiveAiOpportunityResult = (
  analysis: AiAssistedProductAnalysisResponse | null | undefined
) => Boolean(analysis?.aiOpportunityReport?.live || analysis?.loomaiIntegrationOverview?.live);

export const aiOpportunityResultStatusLabel = (
  analysis: AiAssistedProductAnalysisResponse | null | undefined
) => {
  if (!analysis) return 'No AI result yet';
  if (hasLiveAiOpportunityResult(analysis)) return 'Live LoomAI result';
  return 'AI result failed';
};

const recommendationSourceLists = (
  analysis: AiAssistedProductAnalysisResponse
): ServiceModuleRecommendation[][] => [
  analysis.aiOpportunityReport?.live
    ? (analysis.aiOpportunityReport.recommendedServiceModules ?? [])
    : [],
  analysis.aiOpportunityReport?.live
    ? (analysis.aiOpportunityReport.useCases ?? []).flatMap(
        useCase => useCase.recommendedServiceModules ?? []
      )
    : [],
  analysis.loomaiIntegrationOverview?.live
    ? (analysis.loomaiIntegrationOverview.recommendedServiceModules ?? [])
    : [],
];

export function collectAiServiceRecommendations(analysis: AiAssistedProductAnalysisResponse) {
  const byKey = new Map<string, ServiceModuleRecommendation>();
  recommendationSourceLists(analysis)
    .flat()
    .forEach(recommendation => {
      const key = serviceRecommendationKey(recommendation);
      if (!key || byKey.has(key)) return;
      byKey.set(key, recommendation);
    });
  return Array.from(byKey.values()).map((recommendation, index) => ({
    ...recommendation,
    sequence: index + 1,
    accepted: recommendation.accepted !== false,
  }));
}

export function selectableScannerFocus(analysis: AiAssistedProductAnalysisResponse) {
  return analysis.aiOpportunityReport?.live
    ? Array.from(new Set(cleanList(analysis.aiOpportunityReport.scannerFocusAreas)))
    : [];
}

export function selectableNextSteps(analysis: AiAssistedProductAnalysisResponse) {
  return Array.from(
    new Set([
      ...(analysis.aiOpportunityReport?.live
        ? cleanList(analysis.aiOpportunityReport.suggestedNextSteps)
        : []),
      ...(analysis.loomaiIntegrationOverview?.live
        ? cleanList(analysis.loomaiIntegrationOverview.implementationSteps)
        : []),
    ])
  );
}

export function defaultAiOpportunitySelection(
  analysis: AiAssistedProductAnalysisResponse
): AiOpportunitySelectionState {
  if (!hasLiveAiOpportunityResult(analysis)) {
    return emptyAiOpportunitySelection;
  }
  return {
    useCaseKeys: (analysis.aiOpportunityReport?.live
      ? (analysis.aiOpportunityReport.useCases ?? [])
      : []
    ).map(useCaseKey),
    serviceModuleKeys: collectAiServiceRecommendations(analysis)
      .map(serviceRecommendationKey)
      .filter(Boolean),
    scannerFocus: selectableScannerFocus(analysis),
    nextSteps: selectableNextSteps(analysis),
  };
}

// Acceptance replaces the complete snapshot. Keep approved items outside the selection.
export const ideaLabel = (item: AiOpportunityUseCase) =>
  (item.title || '').trim().replace(/\s+/g, ' ').toLowerCase();
export function matchingIdeaIndex(
  old: AiOpportunityUseCase[],
  next: AiOpportunityUseCase[],
  item: AiOpportunityUseCase
) {
  const key = ideaLabel(item);
  const matches = (x: AiOpportunityUseCase) => ideaLabel(x) === key;
  return key && old.filter(matches).length === 1 && next.filter(matches).length === 1
    ? old.findIndex(matches)
    : -1;
}
function union<T>(a: T[], b: T[], key: (v: T) => string) {
  const entries = new Map(a.map(x => [key(x), x]));
  b.forEach(x => entries.set(key(x), x));
  return [...entries.values()];
}
export function buildAiOpportunityAcceptancePayload(
  analysis: AiAssistedProductAnalysisResponse,
  selection: AiOpportunitySelectionState,
  saved?: ProductAiOpportunityContextResponse
): Record<string, unknown> {
  const selectedServiceKeys = new Set(selection.serviceModuleKeys);
  const prev = saved?.hasAcceptedContext ? saved : undefined;
  const old = prev?.aiOpportunityReport;
  const overview = prev?.loomaiIntegrationOverview;
  const report = analysis.aiOpportunityReport?.live ? analysis.aiOpportunityReport : undefined;
  const fit = analysis.loomaiIntegrationOverview?.live
    ? analysis.loomaiIntegrationOverview
    : undefined;
  const approved = union(
    [...(old?.recommendedServiceModules || []), ...(overview?.recommendedServiceModules || [])],
    prev?.recommendedServiceModules || [],
    serviceRecommendationKey
  ).filter(s => s.accepted !== false);
  const selectedServiceRecommendations = union(
    approved,
    collectAiServiceRecommendations(analysis).filter(recommendation =>
      selectedServiceKeys.has(serviceRecommendationKey(recommendation))
    ),
    serviceRecommendationKey
  ).map((recommendation, index) => ({
    ...recommendation,
    sequence: index + 1,
    accepted: true,
  }));
  const selectedUseCases = [...(old?.useCases || [])];
  // Only pair unique titles. A duplicated title is not a safe identity for an update.
  (report?.useCases ?? [])
    .filter((useCase, index) => selection.useCaseKeys.includes(useCaseKey(useCase, index)))
    .forEach(useCase => {
      const index = matchingIdeaIndex(old?.useCases || [], report?.useCases || [], useCase);
      const existing = index < 0 ? undefined : selectedUseCases[index];
      const item = {
        ...existing,
        ...useCase,
        recommendedServiceModules: union(
          existing?.recommendedServiceModules || [],
          (useCase.recommendedServiceModules || [])
            .filter(x => selectedServiceKeys.has(serviceRecommendationKey(x)))
            .map(x => ({ ...x, accepted: true })),
          serviceRecommendationKey
        ),
      };
      if (index < 0) selectedUseCases.push(item);
      else selectedUseCases[index] = item;
    });
  const combine = (...lists: (string[] | undefined)[]) =>
    Array.from(new Set(lists.flatMap(cleanList)));
  const checks = combine(prev?.scannerFocusAreas, old?.scannerFocusAreas, selection.scannerFocus);
  const steps = combine(prev?.suggestedNextSteps, old?.suggestedNextSteps, selection.nextSteps);
  const recommendedServices = combine(
    old?.recommendedServices,
    selectedServiceRecommendations.map(r => r.moduleName || r.moduleCode)
  );
  const aiOpportunityReport = analysis.aiOpportunityReport?.live
    ? {
        ...analysis.aiOpportunityReport,
        useCases: selectedUseCases,
        recommendedServices,
        recommendedServiceModules: selectedServiceRecommendations,
        scannerFocusAreas: checks,
        suggestedNextSteps: steps,
      }
    : old;
  const loomaiIntegrationOverview = fit
    ? {
        ...fit,
        recommendedServiceModules: selectedServiceRecommendations,
        implementationSteps: combine(
          overview?.implementationSteps,
          cleanList(fit.implementationSteps).filter(x => selection.nextSteps.includes(x))
        ),
      }
    : overview;

  return {
    analysisMode: 'AI_OPPORTUNITIES',
    creationIntentId: analysis.intent.id,
    consentToken: analysis.intent.consentToken,
    idempotencyKey: analysis.intent.idempotencyKey,
    analysisProviderRequestId:
      (analysis.aiOpportunityReport?.live ? analysis.aiOpportunityReport.providerRequestId : '') ||
      (analysis.loomaiIntegrationOverview?.live
        ? analysis.loomaiIntegrationOverview.providerRequestId
        : '') ||
      analysis.intent.analysisProviderRequestId,
    aiCreationSummary: report?.summary || fit?.summary || prev?.aiCreationSummary,
    recommendedServices,
    recommendedServiceModules: selectedServiceRecommendations,
    scannerFocusAreas: checks,
    suggestedNextSteps: steps,
    sourceInsights: combine(
      prev?.sourceInsights,
      report?.sourceInsights,
      fit?.sourceInsights,
      analysis.analysis.sourceInsights
    ),
    assumptions: combine(prev?.assumptions, report?.assumptions, analysis.analysis.assumptions),
    missingEvidence: combine(
      prev?.missingEvidence,
      report?.missingEvidence,
      analysis.analysis.missingEvidence
    ),
    documentUsage: analysis.analysis.documentUsage ?? [],
    aiOpportunityReport,
    loomaiIntegrationOverview,
    sourceAttachmentIds: analysis.attachments.map(attachment => attachment.id),
    aiAccessibleAttachmentIds: analysis.aiSharedDocuments.map(document => document.attachmentId),
  };
}
