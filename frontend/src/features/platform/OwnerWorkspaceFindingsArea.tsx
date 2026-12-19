'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ComponentProps } from 'react';

import { deleteJson, getJson, postJson } from './api';
import type { EvidenceLibraryView } from './ownerEvidenceLibraryModel';
import OwnerFindingsEvidencePanel from './OwnerFindingsEvidencePanel';
import OwnerFindingsRiskPanel from './OwnerFindingsRiskPanel';
import OwnerProductScannerRiskThreadPanel from './OwnerProductScannerRiskThreadPanel';
import type { OwnerRiskGroupView } from './ownerRiskGroupRouteModel';
import type { TechnicalProofView } from './ownerTechnicalProofJourneyModel';
import type { OwnerTechnicalProofProps } from './OwnerTechnicalProofJourneyPanel';
import OwnerWorkspaceEvidenceArea from './OwnerWorkspaceEvidenceArea';
import OwnerWorkspaceFixesRiskThreadPanel from './OwnerWorkspaceFixesRiskThreadPanel';
import type { FindingsJourneyView } from './ownerWorkspaceJourneyConfig';
import type { WorkspaceTab } from './ownerWorkspaceModel';
import OwnerWorkspaceRiskArea from './OwnerWorkspaceRiskArea';
import OwnerWorkspaceScannersOverview from './OwnerWorkspaceScannersOverview';
import OwnerEvidenceReview from './review/OwnerEvidenceReview';
import OwnerWorkspaceTechnicalProofArea from './OwnerWorkspaceTechnicalProofArea';
import type { ScannerProofOperationView } from './scannerProofOperationModel';
import type { StudioAssistantContext } from './StudioAssistantCard';
import type {
  CheckFixesResponse,
  NormalizedFinding,
  PackageModule,
  ScannerRiskSummary,
  WorkspaceServiceAddResponse,
  WorkspaceServiceFindingsUpdateResponse,
} from './types';
import type { useOwnerWorkspaceProductActions } from './useOwnerWorkspaceProductActions';
import type { useOwnerWorkspaceScannerOperations } from './useOwnerWorkspaceScannerOperations';

type RiskProps = ComponentProps<typeof OwnerFindingsRiskPanel>;
type EvidenceProps = ComponentProps<typeof OwnerFindingsEvidencePanel>;
type ScannerOperations = ReturnType<typeof useOwnerWorkspaceScannerOperations>;
type ProductActions = ReturnType<typeof useOwnerWorkspaceProductActions>;

interface IScannerCounts {
  critical?: number;
  high?: number;
  open?: number;
  total?: number;
}

interface IOwnerWorkspaceFindingsAreaProps {
  workspaceTab: WorkspaceTab;
  view: FindingsJourneyView;
  detailOpen: boolean;
  selectedProduct: OwnerTechnicalProofProps['operations']['selectedProduct'];
  selectedWorkspace: OwnerTechnicalProofProps['operations']['selectedWorkspace'];
  groupedFindings: RiskProps['groups'];
  openFindingGroups: RiskProps['openGroups'];
  evidenceSummaryItems: EvidenceProps['summaryItems'];
  evidenceFilter: EvidenceProps['evidenceFilter'];
  riskGroupView: OwnerRiskGroupView | null;
  evidenceLibraryView: EvidenceLibraryView | null;
  repoSignalsData: ComponentProps<typeof OwnerWorkspaceEvidenceArea>['repoSummary'];
  repoSignalsFetching: ComponentProps<typeof OwnerWorkspaceEvidenceArea>['repoSignalsFetching'];
  scannerSummaryData: OwnerTechnicalProofProps['companion']['scannerSummary'];
  scannerSummaryFetching: boolean;
  catalogModules: OwnerTechnicalProofProps['fixPath']['serviceModules'];
  packageModules: PackageModule[];
  milestones: OwnerTechnicalProofProps['operations']['milestones'];
  scannerReadiness: OwnerTechnicalProofProps['runway']['scannerReadiness'];
  scannerCounts: IScannerCounts | undefined;
  latestCoveredTools: OwnerTechnicalProofProps['runway']['latestCoveredTools'];
  totalScanTools: number;
  latestMappedToolFindings: OwnerTechnicalProofProps['coverage']['latestMappedToolFindings'];
  unavailableScannerTools: OwnerTechnicalProofProps['coverage']['unavailableScannerTools'];
  scannerToolCoverage: OwnerTechnicalProofProps['coverage']['tools'];
  latestScannerDiagnosis: OwnerTechnicalProofProps['fixPath']['diagnosis'];
  scannerMappedFindings: OwnerTechnicalProofProps['fixPath']['mappedFindings'];
  scannerMappedServices: OwnerTechnicalProofProps['fixPath']['mappedServiceNames'];
  hasCompletedScannerRun: OwnerTechnicalProofProps['fixPath']['hasCompletedScannerRun'];
  scannerOpenFindings: NormalizedFinding[];
  scannerReadinessPromptFacts: string;
  selectedFinding: OwnerTechnicalProofProps['companion']['selectedFinding'];
  cartServiceIds: OwnerTechnicalProofProps['companion']['cartServiceIds'];
  findingReasonById: OwnerTechnicalProofProps['companion']['findingReasonById'];
  findingReviewDueById: OwnerTechnicalProofProps['companion']['findingReviewDueById'];
  scannerOperations: ScannerOperations;
  productActions: Pick<
    ProductActions,
    'addServiceToCart' | 'createScannerReadinessDiagnosis' | 'refreshRepoSignals'
  >;
  assistantActionProps: Pick<
    OwnerTechnicalProofProps['assistant'],
    'onConfirmAction' | 'actionDisabledReason'
  >;
  assistantContext: (
    pageType: string,
    overrides?: Partial<StudioAssistantContext>
  ) => StudioAssistantContext;
  scannerProofOperationView: ScannerProofOperationView | null;
  technicalProofView: TechnicalProofView;
  technicalProofDetailOpen: boolean;
  onToggleFindingGroup: RiskProps['onGroupToggle'];
  onReviewFinding: RiskProps['onReviewFinding'];
  onOpenFindingsView: (view: FindingsJourneyView) => void;
  onOpenRiskGroupHub: () => void;
  onOpenRiskGroupView: (view: OwnerRiskGroupView) => void;
  onOpenEvidenceLibraryHub: () => void;
  onOpenEvidenceLibraryView: (view: EvidenceLibraryView) => void;
  onOpenScannerProofOperationHub: () => void;
  onOpenScannerProofOperationView: (view: ScannerProofOperationView) => void;
  onOpenTechnicalProofHub: () => void;
  onOpenTechnicalProofView: (view: TechnicalProofView) => void;
  onEvidenceFilterChange: EvidenceProps['onEvidenceFilterChange'];
  onFindingReasonChange: OwnerTechnicalProofProps['companion']['onFindingReasonChange'];
  onFindingReviewDueChange: OwnerTechnicalProofProps['companion']['onFindingReviewDueChange'];
  onAddService: OwnerTechnicalProofProps['fixPath']['onAddService'];
  onRecordFindingDecision: OwnerTechnicalProofProps['companion']['onRecordFindingDecision'];
}

export default function OwnerWorkspaceFindingsArea({
  workspaceTab,
  view,
  detailOpen,
  selectedProduct,
  selectedWorkspace,
  groupedFindings,
  openFindingGroups,
  evidenceSummaryItems,
  evidenceFilter,
  riskGroupView,
  evidenceLibraryView,
  repoSignalsData,
  repoSignalsFetching,
  scannerSummaryData,
  scannerSummaryFetching,
  catalogModules,
  packageModules,
  milestones,
  scannerReadiness,
  scannerCounts,
  latestCoveredTools,
  totalScanTools,
  latestMappedToolFindings,
  unavailableScannerTools,
  scannerToolCoverage,
  latestScannerDiagnosis,
  scannerMappedFindings,
  scannerMappedServices,
  hasCompletedScannerRun,
  scannerOpenFindings,
  scannerReadinessPromptFacts,
  selectedFinding,
  cartServiceIds,
  findingReasonById,
  findingReviewDueById,
  scannerOperations,
  productActions,
  assistantActionProps,
  assistantContext,
  scannerProofOperationView,
  technicalProofView,
  technicalProofDetailOpen,
  onToggleFindingGroup,
  onReviewFinding,
  onOpenFindingsView,
  onOpenRiskGroupHub,
  onOpenRiskGroupView,
  onOpenEvidenceLibraryHub,
  onOpenEvidenceLibraryView,
  onOpenScannerProofOperationHub,
  onOpenScannerProofOperationView,
  onOpenTechnicalProofHub,
  onOpenTechnicalProofView,
  onEvidenceFilterChange,
  onFindingReasonChange,
  onFindingReviewDueChange,
  onAddService,
  onRecordFindingDecision,
}: IOwnerWorkspaceFindingsAreaProps) {
  const queryClient = useQueryClient();
  const selectedProductId = selectedProduct?.id;
  const selectedWorkspaceId = selectedWorkspace?.id;
  const productRiskSummary = useQuery({
    queryKey: ['scanner-current-risks', selectedProductId],
    enabled: !!selectedProductId && workspaceTab === 'findings',
    queryFn: () =>
      getJson<ScannerRiskSummary>(`/scanner/products/${selectedProductId}/risks/current`),
  });
  const workspaceRiskSummary = useQuery({
    queryKey: ['workspace-current-risks', selectedWorkspaceId],
    enabled: !!selectedWorkspaceId && workspaceTab === 'findings',
    queryFn: () =>
      getJson<ScannerRiskSummary>(`/workspaces/${selectedWorkspaceId}/scanner/risks/current`),
  });
  const checkFixes = useMutation({
    mutationFn: ({
      mode = 'RELEVANT_TO_FIXES',
      riskThreadIds,
    }: {
      mode?: CheckFixesResponse['mode'];
      riskThreadIds: string[];
    }) =>
      postJson<
        CheckFixesResponse,
        {
          riskThreadIds: string[];
          mode: CheckFixesResponse['mode'];
          authorizationConfirmed: boolean;
        }
      >(`/workspaces/${selectedWorkspaceId}/scanner/check-fixes`, {
        riskThreadIds,
        mode,
        authorizationConfirmed: true,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace-current-risks', selectedWorkspaceId] });
      queryClient.invalidateQueries({ queryKey: ['scanner-current-risks', selectedProductId] });
      queryClient.invalidateQueries({ queryKey: ['scanner-summary', selectedProductId] });
    },
  });
  const removeRiskFromWorkspace = useMutation({
    mutationFn: (riskThreadId: string) => deleteJson(`/scanner/risks/${riskThreadId}/workspace`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace-current-risks', selectedWorkspaceId] });
      queryClient.invalidateQueries({ queryKey: ['scanner-current-risks', selectedProductId] });
      queryClient.invalidateQueries({ queryKey: ['scanner-summary', selectedProductId] });
    },
  });
  const includeRiskInWorkspaceService = useMutation<
    WorkspaceServiceFindingsUpdateResponse | WorkspaceServiceAddResponse,
    Error,
    {
      riskThreadId: string;
      serviceAlreadyInWorkspace: boolean;
      serviceModuleId: string;
    }
  >({
    mutationFn: ({
      riskThreadId,
      serviceAlreadyInWorkspace,
      serviceModuleId,
    }) => {
      if (!selectedWorkspaceId) throw new Error('Open a workspace first');
      if (serviceAlreadyInWorkspace) {
        return postJson<
          WorkspaceServiceFindingsUpdateResponse,
          { riskThreadIds: string[]; includeExcluded: boolean; note: string }
        >(`/workspaces/${selectedWorkspaceId}/services/${serviceModuleId}/findings`, {
          riskThreadIds: [riskThreadId],
          includeExcluded: true,
          note: 'Owner added this scanner finding under its mapped service.',
        });
      }
      return postJson<
        WorkspaceServiceAddResponse,
        {
          serviceModuleId: string;
          required: boolean;
          rationale: string;
          createMilestone: boolean;
          addMatchingFindings: boolean;
          selectedRiskThreadIds: string[];
          includeExcluded: boolean;
        }
      >(`/workspaces/${selectedWorkspaceId}/services`, {
        serviceModuleId,
        required: true,
        rationale: 'Added from product scanner finding.',
        createMilestone: true,
        addMatchingFindings: true,
        selectedRiskThreadIds: [riskThreadId],
        includeExcluded: true,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace-current-risks', selectedWorkspaceId] });
      queryClient.invalidateQueries({ queryKey: ['scanner-current-risks', selectedProductId] });
      queryClient.invalidateQueries({ queryKey: ['scanner-summary', selectedProductId] });
      queryClient.invalidateQueries({
        queryKey: ['workspaces', selectedWorkspaceId, 'services'],
      });
      queryClient.invalidateQueries({
        queryKey: ['workspaces', selectedWorkspaceId, 'services', 'finding-impact'],
      });
    },
  });
  if (!selectedProduct || workspaceTab !== 'findings') return null;

  if (!detailOpen) {
    return (
      <OwnerWorkspaceScannersOverview
        scannerCounts={scannerCounts}
        scannerReadiness={scannerReadiness}
        latestCoveredTools={latestCoveredTools}
        totalTools={totalScanTools}
        latestMappedToolFindings={latestMappedToolFindings}
        scannerToolCoverage={scannerToolCoverage}
        scannerSummary={scannerSummaryData || undefined}
        riskSummary={productRiskSummary.data}
        storedProofCount={scannerOperations.filteredScannerEvidence.length}
        isFetching={scannerSummaryFetching || productRiskSummary.isFetching}
        onOpenRisks={() => onOpenFindingsView('risks')}
        onOpenProofLibrary={() => onOpenFindingsView('evidence')}
        onOpenScannerTools={() => onOpenFindingsView('technical')}
        onOpenReview={() => onOpenFindingsView('review')}
      />
    );
  }

  if (view === 'review') {
    return (
      <OwnerEvidenceReview
        key={selectedProduct.id}
        productId={selectedProduct.id}
        enabled={!!scannerSummaryData?.ownerReviewEnabled}
        loading={scannerSummaryFetching && !scannerSummaryData}
      />
    );
  }

  if (view === 'evidence') {
    return (
      <OwnerWorkspaceEvidenceArea
        summaryItems={evidenceSummaryItems}
        sources={scannerSummaryData?.sources || []}
        evidence={scannerOperations.filteredScannerEvidence}
        evidenceFilter={evidenceFilter}
        view={evidenceLibraryView}
        repoSummary={repoSignalsData}
        scannerSummary={scannerSummaryData}
        repoSignalsFetching={repoSignalsFetching}
        isRefreshingRepoSignals={productActions.refreshRepoSignals.isPending}
        isExporting={scannerOperations.createEvidenceExport.isPending}
        isOpeningEvidence={scannerOperations.openSignedEvidence.isPending}
        onEvidenceFilterChange={onEvidenceFilterChange}
        onExport={() => scannerOperations.createEvidenceExport.mutate()}
        onOpenEvidence={scannerOperations.openEvidenceArtifact}
        onOpenHub={onOpenEvidenceLibraryHub}
        onViewChange={onOpenEvidenceLibraryView}
        onRefreshRepoSignals={() => productActions.refreshRepoSignals.mutate()}
      />
    );
  }

  if (view === 'technical') {
    return (
      <OwnerWorkspaceTechnicalProofArea
        assistantActionProps={assistantActionProps}
        assistantContext={assistantContext}
        cartServiceIds={cartServiceIds}
        catalogModules={catalogModules}
        evidenceFilter={evidenceFilter}
        findingReasonById={findingReasonById}
        findingReviewDueById={findingReviewDueById}
        hasCompletedScannerRun={hasCompletedScannerRun}
        latestCoveredTools={latestCoveredTools}
        latestMappedToolFindings={latestMappedToolFindings}
        latestScannerDiagnosis={latestScannerDiagnosis}
        milestones={milestones}
        onAddService={onAddService}
        onEvidenceFilterChange={onEvidenceFilterChange}
        onFindingReasonChange={onFindingReasonChange}
        onFindingReviewDueChange={onFindingReviewDueChange}
        onRecordFindingDecision={onRecordFindingDecision}
        onReviewBlockers={() => onOpenFindingsView('risks')}
        onSelectFinding={onReviewFinding}
        productActions={productActions}
        scannerCounts={scannerCounts}
        scannerMappedFindings={scannerMappedFindings}
        scannerMappedServices={scannerMappedServices}
        scannerOpenFindings={scannerOpenFindings}
        scannerOperations={scannerOperations}
        scannerReadiness={scannerReadiness}
        scannerReadinessPromptFacts={scannerReadinessPromptFacts}
        scannerSummaryData={scannerSummaryData}
        scannerSummaryFetching={scannerSummaryFetching}
        scannerToolCoverage={scannerToolCoverage}
        selectedFinding={selectedFinding}
        selectedProduct={selectedProduct}
        selectedWorkspace={selectedWorkspace}
        scannerProofOperationView={scannerProofOperationView}
        technicalProofDetailOpen={technicalProofDetailOpen}
        technicalProofView={technicalProofView}
        unavailableScannerTools={unavailableScannerTools}
        onOpenScannerProofOperationHub={onOpenScannerProofOperationHub}
        onOpenScannerProofOperationView={onOpenScannerProofOperationView}
        onOpenTechnicalProofHub={onOpenTechnicalProofHub}
        onOpenTechnicalProofView={onOpenTechnicalProofView}
      />
    );
  }

  return (
    <>
      <OwnerProductScannerRiskThreadPanel
        riskSummary={productRiskSummary.data}
        selectedWorkspace={selectedWorkspace || undefined}
        catalogModules={catalogModules}
        packageModules={packageModules}
        isLoading={productRiskSummary.isFetching}
        isAssigning={includeRiskInWorkspaceService.isPending}
        onAssignRisk={(riskId, serviceModuleId, serviceAlreadyInWorkspace) => {
          if (selectedWorkspaceId) {
            includeRiskInWorkspaceService.mutate({
              riskThreadId: riskId,
              serviceAlreadyInWorkspace,
              serviceModuleId,
            });
          }
        }}
      />
      <OwnerWorkspaceFixesRiskThreadPanel
        workspaceId={selectedWorkspaceId}
        riskSummary={workspaceRiskSummary.data}
        isLoading={workspaceRiskSummary.isFetching}
        isChecking={checkFixes.isPending}
        removingRiskId={
          removeRiskFromWorkspace.isPending ? String(removeRiskFromWorkspace.variables || '') : null
        }
        lastCheck={checkFixes.data}
        onCheckFixes={(riskIds, mode) =>
          checkFixes.mutate({ riskThreadIds: riskIds, mode: mode ?? 'RELEVANT_TO_FIXES' })
        }
        onRemoveRisk={riskId => removeRiskFromWorkspace.mutate(riskId)}
      />
      <OwnerWorkspaceRiskArea
        groups={groupedFindings}
        totalFindingCount={scannerSummaryData?.findings.length || 0}
        openGroups={openFindingGroups}
        activeGroupView={riskGroupView}
        onGroupToggle={onToggleFindingGroup}
        onReviewFinding={onReviewFinding}
        onOpenHub={onOpenRiskGroupHub}
        onOpenGroupView={onOpenRiskGroupView}
        onOpenTechnicalProof={() => onOpenFindingsView('technical')}
      />
    </>
  );
}
