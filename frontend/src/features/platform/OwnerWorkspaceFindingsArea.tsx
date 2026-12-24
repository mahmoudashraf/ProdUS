'use client';

import { Alert, Button, LinearProgress } from '@mui/material';
import { useSearchParams, useRouter } from 'next/navigation';
import type { ComponentProps } from 'react';

import type { EvidenceLibraryView } from './ownerEvidenceLibraryModel';
import OwnerFindingsEvidencePanel from './OwnerFindingsEvidencePanel';
import OwnerFindingsRiskPanel from './OwnerFindingsRiskPanel';
import type { OwnerRiskGroupView } from './ownerRiskGroupRouteModel';
import type { TechnicalProofView } from './ownerTechnicalProofJourneyModel';
import type { OwnerTechnicalProofProps } from './OwnerTechnicalProofJourneyPanel';
import OwnerWorkspaceEvidenceArea from './OwnerWorkspaceEvidenceArea';
import type { FindingsJourneyView } from './ownerWorkspaceJourneyConfig';
import type { WorkspaceTab } from './ownerWorkspaceModel';
import OwnerWorkspaceRiskArea from './OwnerWorkspaceRiskArea';
import OwnerWorkspaceScannersOverview from './OwnerWorkspaceScannersOverview';
import OwnerWorkspaceTechnicalProofArea from './OwnerWorkspaceTechnicalProofArea';
import OwnerEvidenceReview from './review/OwnerEvidenceReview';
import type { RelatedFindings } from './review/reviewModel';
import type { ScannerProofOperationView } from './scannerProofOperationModel';
import type { StudioAssistantContext } from './StudioAssistantCard';
import CheckFix from './technical/CheckFix';
import { demoCapabilities } from '../../config/demoCapabilities';
import OwnerReportImport from './technical/OwnerReportImport';
import { FindingDetails, linkedEvidence } from './technical/FindingDetails';
import Findings from './technical/Findings';
import ReviewHistory from './technical/ReviewHistory';
import { Back } from './technical/ReviewLayout';
import { reviewsFor, filterFor, findingReturn, noteReturn, open } from './technical/reviews';
import ServicePlan, { ExpertHelp } from './technical/ServicePlan';
import { useFindingRecord } from './technical/useFindingRecord';
import { useProductRisks } from './technical/useProductRisks';
import type { NormalizedFinding, ProjectWorkspace } from './types';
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
  workspaces: ProjectWorkspace[];
  summaryError: boolean;
  onRetrySummary: () => void;
  milestones: OwnerTechnicalProofProps['operations']['milestones'];
  scannerReadiness: OwnerTechnicalProofProps['runway']['scannerReadiness'];
  scannerCounts: IScannerCounts | undefined;
  latestCoveredTools: OwnerTechnicalProofProps['runway']['latestCoveredTools'];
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
  onReviewFinding: (
    id: string,
    details?: NonNullable<IOwnerWorkspaceFindingsAreaProps['scannerSummaryData']>
  ) => void;
  onOpenFindingsView: (view: FindingsJourneyView) => void;

  onOpenRiskGroupView: (view: OwnerRiskGroupView) => void;
  onOpenEvidenceLibraryHub: () => void;
  onOpenEvidenceLibraryView: (view: EvidenceLibraryView) => void;
  onOpenScannerProofOperationView: (view: ScannerProofOperationView) => void;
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
  workspaces,
  summaryError,
  onRetrySummary,
  milestones,
  scannerReadiness,
  scannerCounts,
  latestCoveredTools,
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

  onOpenRiskGroupView,
  onOpenEvidenceLibraryHub,
  onOpenEvidenceLibraryView,
  onOpenScannerProofOperationView,
  onEvidenceFilterChange,
  onFindingReasonChange,
  onFindingReviewDueChange,
  onAddService,
  onRecordFindingDecision,
}: IOwnerWorkspaceFindingsAreaProps) {
  const params = useSearchParams() ?? new URLSearchParams();
  const router = useRouter();
  const selectedProductId = selectedProduct?.id;
  const productRiskSummary = useProductRisks(
    workspaceTab === 'findings' ? selectedProductId : undefined
  );
  const finding = params.get('finding');
  const risks = productRiskSummary.isError ? [] : (productRiskSummary.data ?? []);
  const risk =
    workspaceTab === 'findings' && finding
      ? risks.find(r => r.id === finding && r.productProfileId === selectedProductId)
      : undefined;
  const record = useFindingRecord(scannerSummaryData, risk);
  if (!selectedProduct || workspaceTab !== 'findings') return null;
  const links = reviewsFor(selectedProduct.id);
  const { summary } = record;
  const unavailable = productRiskSummary.isError || !productRiskSummary.data;
  const show = filterFor(params.get('show'));
  const page = Math.max(1, Math.floor(Number(params.get('page')) || 1));
  const runId = params.get('run') || '';
  const task = params.get('task');
  const fromRun = params.get('fromRun');
  const home = params.get('origin') === 'home';
  const productOrigin = params.get('origin') === 'product';
  const dashboardOrigin = params.get('origin') === 'dashboard';
  const href = findingReturn(selectedProduct.id, finding || '', params);
  const [parent, back] = fromRun
    ? ([links.run(fromRun), 'Review report'] as const)
    : params.get('origin') === 'plan'
      ? ([links.plan, 'Action plan'] as const)
    : home
      ? ([links.home, 'Technical reviews'] as const)
      : productOrigin
        ? ([links.product, 'Product details'] as const)
        : dashboardOrigin
          ? (['/dashboard', 'Home'] as const)
          : ([
              links.list(show, page) + (finding ? '&expand=' + encodeURIComponent(finding) : ''),
              'Findings',
            ] as const);
  const retry = (
    <Alert
      severity="warning"
      action={<Button onClick={() => void productRiskSummary.refetch()}>Retry</Button>}
    >
      Current findings could not be loaded.
    </Alert>
  );
  const modules = catalogModules || [];
  if (!summary || summary.product.id !== selectedProduct.id)
    return (
      <>
        <Back href={links.product} label="Product details" />
        {summaryError ? (
          <Alert severity="warning" action={<Button onClick={onRetrySummary}>Retry</Button>}>
            Could not load the technical reviews.
          </Alert>
        ) : (
          <LinearProgress aria-label="Loading reviews" />
        )}
      </>
    );
  const common = { summary, links, risks, spaces: workspaces, unavailable };
  if (
    record.loading ||
    (productRiskSummary.isLoading && (!detailOpen || view === 'risks' || finding))
  )
    return <LinearProgress aria-label="Loading findings" />;
  if (!detailOpen)
    return (
      <>
        {unavailable && retry}
        <OwnerWorkspaceScannersOverview {...common} />
      </>
    );
  const suite = scannerOperations.startFullHostedScan.data;
  if (view === 'history')
    return (
      <>
        {suite?.productId === selectedProduct.id &&
          suite.skippedTargets.map(target => (
            <Alert severity="warning" key={target.depth}>
              Skipped {target.toolKeys.join(', ')}: {target.reason}
            </Alert>
          ))}
        <ReviewHistory
          {...common}
          runId={runId}
          cancel={id => scannerOperations.cancelScannerRun.mutate(id)}
          busy={scannerOperations.cancelScannerRun.isPending}
        />
      </>
    );
  if (view === 'risks' && !riskGroupView) {
    if (!finding)
      return (
        <>
          {unavailable && retry}
          <Findings {...common} show={show} page={page} />
        </>
      );
    if (!risk || unavailable)
      return (
        <>
          <Back href={parent} label={back} />
          {unavailable ? (
            retry
          ) : (
            <Alert severity="info">This finding is no longer available for this product.</Alert>
          )}
        </>
      );
    const details = { risk, summary, spaces: workspaces, links, href };

    if ((open(risk) && task === 'service') || task === 'remove')
      return (
        <ServicePlan
          key={href + task}
          {...details}
          modules={modules}
          initialServiceId={params.get('serviceId')}
          remove={task === 'remove'}
        />
      );
    if (open(risk) && task === 'help')
      return <ExpertHelp {...details} modules={modules} serviceId={params.get('serviceId')} />;
    if (task === 'check') return <CheckFix key={href} {...details} runId={runId} />;
    return (
      <>
        {record.incomplete && (
          <Alert severity="warning">Some saved evidence could not be loaded.</Alert>
        )}
        <FindingDetails
          {...details}
          parent={parent}
          back={back}
          onDecision={id => onReviewFinding(id, summary)}
        />
      </>
    );
  }
  if (view === 'review') {
    const report = params.get('report') || '';
    const context = new URLSearchParams(params.get('back') || '');
    const note = context.get('note');
    const history = params.get('origin') === 'history';
    const evidence = risk && linkedEvidence(risk, summary);
    if (finding && (!evidence || unavailable))
      return (
        <>
          <Back href={href} label="Finding" />
          {unavailable ? (
            retry
          ) : (
            <Alert severity="info">This evidence is not available for review.</Alert>
          )}
        </>
      );
    const related: RelatedFindings = new Map();
    for (const item of unavailable ? [] : risks) {
      const evidenceId = linkedEvidence(item, summary);
      if (evidenceId) related.set(evidenceId, {
        risk: item,
        href: finding === item.id ? href : links.finding(item.id, item.securityFinding ? 'Security' : 'All'),
      });
    }
    return (
      <OwnerEvidenceReview
        related={related}
        key={selectedProduct.id + report + href}
        productId={selectedProduct.id}
        enabled={!!summary.ownerReviewEnabled}
        initialReport={report}
        initialEvidence={evidence || ''}
        loading={false}
        onExit={() =>
          router.push(
            finding
              ? href
              : note
                ? noteReturn(links, note, context)
                : history
                  ? links.history
                  : productOrigin
                    ? links.product
                    : links.home
          )
        }
        exitLabel={
          finding || note
            ? 'Finding'
            : history
              ? 'Review history'
              : productOrigin
                ? 'Product details'
                : 'Technical reviews'
        }
      />
    );
  }
  if (view === 'evidence') {
    return (
      <>
        {!evidenceLibraryView && <Back href={links.home} label="Technical reviews" />}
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
      </>
    );
  }

  if (view === 'technical') {
    if (scannerProofOperationView === 'attach' && demoCapabilities.findingsOnlyImport) {
      return <OwnerReportImport key={selectedProduct.id} product={summary.product} />;
    }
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
        onOpenScannerProofOperationView={onOpenScannerProofOperationView}
      />
    );
  }

  return (
    <>
      {!riskGroupView && <Back href={links.list()} label="Findings" />}
      <OwnerWorkspaceRiskArea
        onOpenHub={() => onOpenFindingsView('groups')}
        groups={groupedFindings}
        totalFindingCount={scannerSummaryData?.findings.length || 0}
        openGroups={openFindingGroups}
        activeGroupView={riskGroupView}
        onGroupToggle={onToggleFindingGroup}
        onReviewFinding={onReviewFinding}
        onOpenGroupView={onOpenRiskGroupView}
        onOpenTechnicalProof={() => onOpenFindingsView('technical')}
      />
    </>
  );
}
