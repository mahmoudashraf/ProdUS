'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { paths } from './delivery/model';
import { Alert, Box, Button, Stack } from '@mui/material';
import { QueryState } from './PlatformComponents';
import OwnerWorkspaceActionsArea from './OwnerWorkspaceActionsArea';
import OwnerWorkspaceAiArea from './OwnerWorkspaceAiArea';
import OwnerWorkspaceFindingsArea from './OwnerWorkspaceFindingsArea';
import OwnerWorkspaceOverviewArea from './OwnerWorkspaceOverviewArea';
import OwnerProductWorkspacesArea from './OwnerProductWorkspacesArea';
import OwnerWorkspaceServicesArea from './OwnerWorkspaceServicesArea';
import OwnerWorkspaceShareArea from './OwnerWorkspaceShareArea';
import OwnerWorkspaceSideRailHost from './OwnerWorkspaceSideRailHost';
import OwnerWorkspaceAiChatDock from './OwnerWorkspaceAiChatDock';
import OwnerProductizationWorkspaceOverlays from './OwnerProductizationWorkspaceOverlays';
import {
  OwnerProductizationWorkspaceHeader,
  OwnerProductizationWorkspaceLead,
} from './OwnerProductizationWorkspaceHeader';
import { buildOwnerWorkspaceAssistantActions } from './ownerWorkspaceAssistantActions';
import {
  type ProductProfilePayload,
  type RequirementPayload,
  scanToolOptions,
} from './ownerProductizationWorkspaceConfig';
import { useOwnerWorkspaceNavigationState } from './useOwnerWorkspaceNavigationState';
import { useOwnerProductizationWorkspaceData } from './useOwnerProductizationWorkspaceData';
import { useOwnerWorkspaceScannerOperations } from './useOwnerWorkspaceScannerOperations';
import { useOwnerWorkspaceProductActions } from './useOwnerWorkspaceProductActions';
import { useOwnerWorkspaceInteractionHandlers } from './useOwnerWorkspaceInteractionHandlers';
import { useOwnerWorkspaceFindingReviewState } from './useOwnerWorkspaceFindingReviewState';
import { useOwnerProductizationWorkspaceUiState } from './useOwnerProductizationWorkspaceUiState';
import { buildOwnerProductizationWorkspaceJourneyContext } from './ownerProductizationWorkspaceJourneyContext';
import { useProductRisks } from './technical/useProductRisks';
import { buildOwnerWorkspaceViewModel } from './ownerWorkspaceViewModel';

export default function OwnerProductizationWorkspace({
  productId,
  showProductCreation = true,
}: {
  productId?: string;
  showProductCreation?: boolean;
} = {}) {
  const router = useRouter();
  const {
    cartNotice,
    diagnosisForm,
    evidenceFilter,
    pendingRequirementId,
    productForm,
    projectName,
    requirementForm,
    selectedFindingId,
    selectedPackageId,
    selectedProductId,
    setCartNotice,
    setEvidenceFilter,
    setPendingRequirementId,
    setProjectName,
    setSelectedFindingId,
    setSelectedPackageId,
    setSelectedProductId,
    setTimelineOpen,
    timelineOpen,
  } = useOwnerProductizationWorkspaceUiState(productId);
  const {
    workspaceTab,
    overviewView,
    actionView,
    findingsView,
    servicesView,
    aiView,
    shareView,
    riskGroupView,
    evidenceLibraryView,
    technicalProofDetailOpen,
    technicalProofView,
    scannerProofOperationView,
    workspaceDetailOpen,
    openWorkspaceArea,
    openWorkspaceAreaHub,
    openWorkspaceDetail,
    openActionView,
    openFindingsView,
    openServicesView,
    openAiView,
    openRiskGroupView,
    openEvidenceLibraryHub,
    openEvidenceLibraryView,
    openScannerProofOperationView,
  } = useOwnerWorkspaceNavigationState();
  const {
    categories,
    catalogModules,
    proposals,
    supportRequests,
    recommendations,
    teams,
    experts,
    cart,
    diagnoses,
    shipConfidence,
    launchReadinessReport,
    scannerSummary,
    repoSignals,
    connectorPermissions,
    scannerConnectors,
    packageModules,
    teamRecommendations,
    milestones,
    shortlists,
    assistantSuggestions,
    workspaces,
    productList,
    selectedProduct,
    selectedPackage,
    selectedProductRequirements,
    selectedWorkspace,
    queriesLoading,
    queryError,
  } = useOwnerProductizationWorkspaceData({
    workspaceTab,
    selectedProductId,
    selectedPackageId,
    selectedFindingId,
  });
  const productCart = cart.data?.productProfile && cart.data.productProfile.id !== selectedProduct?.id
    ? undefined
    : cart.data;
  const productWorkspaces = (workspaces.data || []).filter(
    (workspace) => workspace.packageInstance?.productProfile?.id === selectedProduct?.id
  );
  const activeSpaces = productWorkspaces.filter(
    (workspace) => workspace.status !== 'CLOSED' && workspace.status !== 'DELIVERED'
  );
  const focusWorkspace = activeSpaces.find(w=>w.status==='BLOCKED') || activeSpaces.find(w=>w.status==='MILESTONE_REVIEW') || activeSpaces[0];
  const scannerOperations = useOwnerWorkspaceScannerOperations({
    connectorPermissions: connectorPermissions.data || [],
    evidenceFilter,
    scannerConnectors: scannerConnectors.data || [],
    scannerSummary: scannerSummary.data,
    selectedProduct,
    selectedWorkspace: workspaceTab === 'findings' ? undefined : selectedWorkspace,
    setCartNotice,
  });
  const {
    createEvidenceExport,
    filteredScannerEvidence,
    hostedScanBlockedReason,
    hostedScanForm,
    openEvidenceArtifact,
    openSignedEvidence,
    scannerOperationError,
    startHostedScan,
    updateFindingStatus,
  } = scannerOperations;

  const productActions = useOwnerWorkspaceProductActions({
    cart: cart.data,
    diagnosisForm,
    productForm,
    projectName,
    requirementForm,
    selectedPackage,
    selectedProduct,
    selectedWorkspace,
    setCartNotice,
    setPendingRequirementId,
    setProjectName,
    setSelectedPackageId,
    setSelectedProductId,
  });
  const {
    acceptProposal,
    addServiceToCart,
    addTalentToCart,
    buildPackage,
    convertCart,
    createDiagnosis,
    createProduct,
    createRequirement,
    generateLaunchReadinessReport,
    productActionError,
    removeServiceFromCart,
    removeTalentFromCart,
    upsertShortlist,
  } = productActions;
  const currentRisks = useProductRisks(['overview','actions'].includes(workspaceTab) ? selectedProduct?.id : undefined);
  const {
    canStartProjectWorkspace,
    cartBlockers,
    cartBlockingGaps,
    cartBlockingRecommendations,
    cartServiceIds,
    cartServiceItems,
    cartStartContext,
    cartStartPromptFacts,
    cartTalentItems,
    recommendedServices,
    activeShortlists,
    blockedMilestones,
    buildTargetRequirementId,
    diagnosisPromptFacts,
    evidenceSummaryItems,
    groupedFindings,
    hasCompletedScannerRun,
    hasLaunchEvidenceContext,
    latestCompletedTools,
    latestCoveredTools,
    latestDiagnosis,
    latestMappedToolFindings,
    latestScannerDiagnosis,
    launchStatus,
    ownerActionGroups,
    productProposals,
    productSupport,
    scannerCounts,
    scannerCoverageGroups,
    scannerMappedFindings,
    scannerMappedServices,
    scannerOpenFindings,
    scannerProofSummary,
    scannerReadiness,
    scannerReadinessPromptFacts,
    scannerToolCoverage,
    selectedMilestone,
    serviceRiskItems,
    suggestedExperts,
    suggestedTeams,
    topOwnerRisks,
    topRecommendedServiceName,
    unavailableScannerTools,
    verdictRisks,
    workspaceTimeline,
  } = buildOwnerWorkspaceViewModel({
    currentRisks: currentRisks.isError ? undefined : currentRisks.data,
    reviewUnavailable: scannerSummary.isError || currentRisks.isError,
    reviewLoading: scannerSummary.isLoading || currentRisks.isLoading,
    cart: productCart,
    diagnoses: diagnoses.data || [],
    experts: experts.data || [],
    filteredScannerEvidence,
    hostedRuntimeTarget: hostedScanForm.runtimeTargetUrl,
    launchReadinessReport: launchReadinessReport.data,
    milestones: milestones.data || [],
    packageModules: packageModules.data,
    pendingRequirementId,
    proposals: proposals.data || [],
    repoSignals: repoSignals.data,
    scannerSummary: scannerSummary.data,
    selectedProduct,
    selectedPackage,
    selectedProductRequirements,
    selectedWorkspace,
    shipConfidenceLatest: shipConfidence.data?.latest,
    shipConfidenceTrendSummary: shipConfidence.data?.trendSummary,
    shortlists: shortlists.data || [],
    supportRequests: supportRequests.data || [],
    teams: teams.data || [],
  });
  const {
    closeFindingReview,
    findingDrawerOpen,
    findingReasonById,
    findingReviewDueById,
    openFindingGroups,
    openFindingReview,
    selectedFinding,
    selectedFindingCanAcceptRisk,
    selectedFindingCanResolve,
    selectedFindingEvidence,
    selectedFindingOwnerCategory,
    selectedFindingReason,
    selectedFindingRecommendedInCart,
    selectedFindingReviewDue,
    setFindingGroupOpen,
    setFindingReason,
    setFindingReviewDue,
    setSelectedFindingReason,
    setSelectedFindingReviewDue,
  } = useOwnerWorkspaceFindingReviewState({
    cartServiceIds,
    scannerEvidence: scannerSummary.data?.evidence || [],
    scannerFindings: scannerSummary.data?.findings || [],
    scannerOpenFindings,
    selectedFindingId,
    setSelectedFindingId,
  });
  const { assistantActionProps, assistantContext } = buildOwnerWorkspaceAssistantActions({
    buildTargetRequirementId,
    cartBlockers,
    cartBlockingGapTitles: cartBlockingGaps.map((gap) => gap.title),
    cartBlockingRecommendationNames: cartBlockingRecommendations.map((item) => item.recommendedModule.name),
    cartServiceItemCount: cartServiceItems.length,
    hostedScanBlockedReason,
    onAcceptFindingRisk: async (reason) => {
      if (!selectedFinding?.id) throw new Error('Select a scanner finding first.');
      await updateFindingStatus.mutateAsync({
        findingId: selectedFinding.id,
        payload: {
          status: 'ACCEPTED_RISK',
          reason,
        },
      });
    },
    onBuildPackage: async (requirementId) => {
      await buildPackage.mutateAsync(requirementId);
    },
    onConvertCart: async () => {
      await convertCart.mutateAsync();
    },
    onStartHostedScan: async () => {
      await startHostedScan.mutateAsync();
    },
    selectedFindingId: selectedFinding?.id,
    selectedPackage,
    selectedProduct,
    selectedWorkspace,
    startReadiness: cartStartContext,
  });

  const {
    addExpertToCart,
    addLifecycleService,
    addRecommendationTeamToCart,
    addTeamToCart,
    recordFindingDecision,
    recordShortlist,
    submitProduct,
    submitRequirement,
  } = useOwnerWorkspaceInteractionHandlers({
    addServiceToCart,
    addTalentToCart,
    createProduct,
    createRequirement,
    findingReasonById,
    findingReviewDueById,
    productForm,
    productId,
    productList,
    requirementForm,
    selectedPackage,
    selectedPackageId,
    selectedProduct,
    selectedProductId,
    setSelectedPackageId,
    setSelectedProductId,
    updateFindingStatus,
    upsertShortlist,
  });

  const loading = queriesLoading;
  const error = queryError
    || productActionError
    || scannerOperationError;

  const {
    currentAreaLabel,
    currentDetailLabel,
    currentJourneyItems,
    currentJourneyValue,
    isProductHome,
  } = buildOwnerProductizationWorkspaceJourneyContext({
    actionView,
    aiView,
    findingsView,
    hasLaunchReadinessReport: !!launchReadinessReport.data,
    hasSelectedPackage: !!selectedPackage,
    latestDiagnosisFindingCount: latestDiagnosis?.findings.length,
    launchStatus,
    overviewView,
    scannerFindingCount: scannerCounts?.total || 0,
    scannerOpenFindingCount: scannerOpenFindings.length,
    serviceFamilyCount: categories.data?.length || 0,
    servicesView,
    shareView,
    storedProofCount: filteredScannerEvidence.length,
    teamMatchCount: teamRecommendations.data?.length || 0,
    topOwnerRiskCount: topOwnerRisks.length,
    workspaceDetailOpen,
    workspaceTab,
  });

  if (productId && loading && !selectedProduct)
    return <QueryState isLoading={loading} error={error} />;
  if (productId && !selectedProduct) {
    return <Alert severity="warning" action={<Button component={Link} href="/dashboard">Home</Button>}>
      This product is unavailable. Choose another product from Home.
    </Alert>;
  }

  const compactContext = ['findings','ai','services','actions','share'].includes(workspaceTab);
  return (
    <>
      <OwnerProductizationWorkspaceHeader
        completedChecks={latestCompletedTools}
        error={error}
        hasLaunchEvidenceContext={hasLaunchEvidenceContext}
        isLoading={loading}
        launchStatus={launchStatus}
        risks={verdictRisks}
        selectedProduct={selectedProduct}
        totalChecks={scanToolOptions.length}
        onSeePlan={() => launchStatus.blockerCount ? openActionView('plan') : openServicesView('recommend')}
        onViewProof={() => openWorkspaceAreaHub('findings')}
        showReadinessReveal={false}
      />

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            lg: isProductHome || workspaceTab === 'workspaces' || compactContext ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) 340px',
          },
          gap: 2.5,
          minWidth: 0,
          pb: { xs: 12, md: 14 },
        }}
      >
        <Stack spacing={2.5} sx={{ minWidth: 0 }}>
          <OwnerProductizationWorkspaceLead
            reviewEnabled={!!scannerSummary.data?.ownerReviewEnabled}
            currentAreaLabel={currentAreaLabel}
            currentDetailLabel={currentDetailLabel}
            currentJourneyItems={currentJourneyItems}
            currentJourneyValue={currentJourneyValue}
            evidenceSummaryItems={evidenceSummaryItems}
            activeWorkspaceCount={activeSpaces.length}
            focusWorkspace={focusWorkspace}
            isExporting={createEvidenceExport.isPending}
            isProductHome={isProductHome}
            launchStatus={launchStatus}
            product={selectedProduct}
            scannerProofSummary={scannerProofSummary}
            topOwnerRisks={topOwnerRisks}
            totalWorkspaceCount={productWorkspaces.length}
            workspaceDetailOpen={workspaceDetailOpen}
            workspaceTab={workspaceTab}
            onAreaChange={openWorkspaceArea}
            onAreaHub={openWorkspaceAreaHub}
            onDetailChange={(value) => openWorkspaceDetail(workspaceTab, value)}
            onEditProfile={() => openWorkspaceDetail('overview', 'profile')}
            onExportReport={() => createEvidenceExport.mutate()}
            onPrimaryAction={() => openActionView('plan')}
            onOpenAiOpportunities={() => openAiView('opportunities')}
            onOpenWorkspaces={() => openWorkspaceAreaHub('workspaces')}
            onRefreshBrief={() => openWorkspaceDetail('overview', 'refresh')}
            onViewProof={() => openWorkspaceAreaHub('findings')}
          />

          <OwnerWorkspaceOverviewArea
            detailOpen={workspaceDetailOpen}
            launchReadinessReport={launchReadinessReport.data ?? null}
            launchReadinessReportGenerating={generateLaunchReadinessReport.isPending}
            launchReadinessReportLoading={launchReadinessReport.isFetching}
            launchReadinessReportUnavailable={launchReadinessReport.isError}
            launchStatus={launchStatus}
            latestCompletedTools={latestCompletedTools}
            onGenerateLaunchReadinessReport={() => generateLaunchReadinessReport.mutate()}
            onOpenFindingsEvidence={() => openFindingsView('evidence')}
            onOpenFindingsRisks={() => openFindingsView('risks')}
            onOpenServicesPlan={() => openServicesView('plan')}
            onOpenServicesRecommend={() => openServicesView('recommend')}
            onOpenTimeline={() => setTimelineOpen(true)}
            ownerActionGroups={ownerActionGroups}
            scannerCoverageGroups={scannerCoverageGroups}
            scannerMappedServices={scannerMappedServices}
            selectedPackage={selectedPackage}
            selectedProduct={selectedProduct}
            shipConfidenceHistory={shipConfidence.data}
            shipConfidenceLoading={shipConfidence.isFetching}
            topOwnerRisks={topOwnerRisks}
            topRecommendedServiceName={topRecommendedServiceName}
            totalScanTools={scannerProofSummary.hasCoverage ? scanToolOptions.length : 0}
            view={overviewView}
            workspaceTab={workspaceTab}
          />

          <OwnerProductWorkspacesArea
            isLoading={workspaces.isLoading}
            retry={workspaces.isError ? () => void workspaces.refetch() : undefined}
            selectedProduct={selectedProduct}
            workspaceTab={workspaceTab}
            workspaces={productWorkspaces}
          />

          <OwnerWorkspaceActionsArea
            reviewsEnabled={!!scannerSummary.data?.ownerReviewEnabled}
            proof={scannerProofSummary}
            launch={launchStatus}
            assistantActions={assistantActionProps}
            assistantContext={assistantContext('product-diagnosis')}
            cartServiceIds={cartServiceIds}
            catalogModules={catalogModules.data || []}
            detailOpen={workspaceDetailOpen}
            diagnosisForm={diagnosisForm}
            diagnosisPromptFacts={diagnosisPromptFacts}
            isAddingService={addServiceToCart.isPending}
            isCreatingDiagnosis={createDiagnosis.isPending}
            latestDiagnosis={latestDiagnosis}
            onAddService={addLifecycleService}
            onCreateDiagnosis={() => createDiagnosis.mutate()}
            onOpenFindingsRisks={() => openFindingsView('risks')}
            onOpenDiagnosisMap={() => openActionView('map')}
            onOpenDiagnosisSummary={() => openActionView('diagnosis')}
            onOpenServicesRecommend={() => openServicesView('recommend')}
            ownerActionGroups={ownerActionGroups}
            selectedProduct={selectedProduct}
            view={actionView}
            workspaceTab={workspaceTab}
          />

          <OwnerWorkspaceFindingsArea
            key={selectedProduct?.id}
            workspaces={productWorkspaces}
            summaryError={scannerSummary.isError}
            onRetrySummary={() => void scannerSummary.refetch()}
            assistantActionProps={assistantActionProps}
            assistantContext={assistantContext}
            cartServiceIds={cartServiceIds}
            catalogModules={catalogModules.data || []}
            detailOpen={workspaceDetailOpen}
            evidenceFilter={evidenceFilter}
            evidenceSummaryItems={evidenceSummaryItems}
            findingReasonById={findingReasonById}
            findingReviewDueById={findingReviewDueById}
            groupedFindings={groupedFindings}
            hasCompletedScannerRun={hasCompletedScannerRun}
            latestCoveredTools={latestCoveredTools}
            latestMappedToolFindings={latestMappedToolFindings}
            latestScannerDiagnosis={latestScannerDiagnosis}
            milestones={milestones.data || []}
            onAddService={addLifecycleService}
            onEvidenceFilterChange={setEvidenceFilter}
            onFindingReasonChange={setFindingReason}
            onFindingReviewDueChange={setFindingReviewDue}
            onOpenFindingsView={openFindingsView}
            onRecordFindingDecision={recordFindingDecision}
            onReviewFinding={openFindingReview}
            onToggleFindingGroup={setFindingGroupOpen}
            openFindingGroups={openFindingGroups}
            productActions={productActions}
            repoSignalsData={repoSignals.data}
            repoSignalsFetching={repoSignals.isFetching}
            riskGroupView={riskGroupView}
            evidenceLibraryView={evidenceLibraryView}
            scannerCounts={scannerCounts}
            scannerMappedFindings={scannerMappedFindings}
            scannerMappedServices={scannerMappedServices}
            scannerOpenFindings={scannerOpenFindings}
            scannerOperations={scannerOperations}
            scannerReadiness={scannerReadiness}
            scannerReadinessPromptFacts={scannerReadinessPromptFacts}
            scannerSummaryData={scannerSummary.data}
            scannerSummaryFetching={scannerSummary.isFetching}
            scannerToolCoverage={scannerToolCoverage}
            selectedFinding={selectedFinding}
            selectedProduct={selectedProduct}
            selectedWorkspace={selectedWorkspace}
            scannerProofOperationView={scannerProofOperationView}
            technicalProofDetailOpen={technicalProofDetailOpen}
            technicalProofView={technicalProofView}
            unavailableScannerTools={unavailableScannerTools}
            view={findingsView}
            workspaceTab={workspaceTab}
            onOpenRiskGroupView={openRiskGroupView}
            onOpenEvidenceLibraryHub={openEvidenceLibraryHub}
            onOpenEvidenceLibraryView={openEvidenceLibraryView}
            onOpenScannerProofOperationView={openScannerProofOperationView}
          />

          <OwnerWorkspaceServicesArea
            context={{
              cart:cart.data, spaces:activeSpaces, diagnosis:diagnoses.data?.[0],
              savedBrief:createRequirement.data,
              teams:teams.data||[], experts:experts.data||[],
              notice:cartNotice, resetNotice:()=>setCartNotice(''),
              catalogLoading:catalogModules.isLoading, catalogError:catalogModules.isError,
              retryCatalog:()=>void catalogModules.refetch(), peopleError:teams.isError||experts.isError,
              loadingPeople:teams.isLoading||experts.isLoading,
              converting: convertCart.isPending,
              convert: () => {
                const destination = selectedProduct?.id;
                const draftUrl = window.location.href;
                convertCart.mutate(undefined, {
                  onSuccess: ({ workspace, packageInstance }) => {
                    if (!destination || draftUrl !== window.location.href) return;
                    if (packageInstance.productProfile?.id !== destination || !workspace.id) return;
                    setCartNotice('');
                    router.replace(paths(destination, workspace.id).home);
                  },
                });
              },
              canStart:canStartProjectWorkspace, name:projectName, changeName:setProjectName,
              addingGap:(m,notes)=>addServiceToCart.mutate({serviceModuleId:m.id,notes})
            }}
            activeShortlists={activeShortlists}
            assistantActions={assistantActionProps}
            blockerCount={launchStatus.blockerCount}
            cartServiceIds={cartServiceIds}
            cartServiceItems={cartServiceItems}
            cartStartPromptFacts={cartStartPromptFacts}
            cartTalentItems={cartTalentItems}
            catalogModules={catalogModules.data || []}
            categories={categories.data || []}
            detailOpen={workspaceDetailOpen}
            hasServicePlan={!!selectedPackage}
            improvementCount={launchStatus.improvementCount}
            isAcceptingProposal={acceptProposal.isPending}
            isAddingService={addServiceToCart.isPending}
            isAddingTalent={addTalentToCart.isPending}
            isBuildingPackage={buildPackage.isPending}
            isCreatingProduct={createProduct.isPending}
            isCreatingRequirement={createRequirement.isPending}
            isPackageFetching={packageModules.isFetching}
            isRemovingService={removeServiceFromCart.isPending}
            isRemovingTalent={removeTalentFromCart.isPending}
            isShortlisting={upsertShortlist.isPending}
            isTeamRecommendationsFetching={teamRecommendations.isFetching}
            mappedServiceNames={scannerMappedServices}
            onAcceptProposal={(proposalId) => acceptProposal.mutate(proposalId)}
            onAddExpert={addExpertToCart}
            onAddRecommendationTeam={addRecommendationTeamToCart}
            onAddService={addLifecycleService}
            onAddTeam={addTeamToCart}
            onBuildPackage={(requirementId) => buildPackage.mutate(requirementId)}
            onProductValueChange={(key, value) => productForm.setValue(key as keyof ProductProfilePayload, value as any)}
            onRecordShortlist={recordShortlist}
            onRemoveService={(itemId) => removeServiceFromCart.mutate(itemId)}
            onRemoveTalent={(itemId) => removeTalentFromCart.mutate(itemId)}
            onRequirementValueChange={(key, value) => requirementForm.setValue(key as keyof RequirementPayload, value as any)}
            onSubmitProduct={submitProduct}
            onSubmitRequirement={submitRequirement}
            ownerRisks={serviceRiskItems}
            packageAssistantContext={assistantContext('package-recommendation')}
            packageModules={packageModules.data || []}
            productFormValues={productForm.values}
            productProposals={productProposals}
            recommendationAssistantContext={assistantContext('service-selection')}
            recommendations={teamRecommendations.data || []}
            recommendedServices={recommendedServices}
            requirementFormValues={requirementForm.values}
            selectedPackage={selectedPackage}
            selectedProduct={selectedProduct}
            selectedProductRequirements={selectedProductRequirements}
            showProductCreation={showProductCreation}
            suggestedExperts={suggestedExperts}
            suggestedTeams={suggestedTeams}
            view={servicesView}
            workspaceTab={workspaceTab}
          />

          <OwnerWorkspaceAiArea
            modules={catalogModules.data || []}
            selectedProduct={selectedProduct}
            view={aiView}
            workspaceTab={workspaceTab}
          />

          <OwnerWorkspaceShareArea
            spaces={productWorkspaces}
            loadingSpaces={workspaces.isLoading}
            retrySpaces={workspaces.isError ? () => void workspaces.refetch() : undefined}
            detailOpen={workspaceDetailOpen}
            selectedProduct={selectedProduct}
            view={shareView}
            workspaceTab={workspaceTab}
          />
        </Stack>

        {!isProductHome && workspaceTab !== 'workspaces' && (
          <Box component={compactContext?'details':'div'} sx={{ minWidth:0 }}>
          {compactContext && <summary style={{cursor:'pointer',fontWeight:600}}>Launch status, timeline and service plan</summary>}
          <OwnerWorkspaceSideRailHost
            activeSuggestions={assistantSuggestions.data?.suggestions || []}
            assistantActions={assistantActionProps}
            assistantContext={assistantContext}
            blockedMilestoneCount={blockedMilestones}
            blockingGaps={cartBlockingGaps}
            blockingRecommendationNames={cartBlockingRecommendations.map((item) => item.recommendedModule.name)}
            blockers={cartBlockers}
            buildTargetRequirementId={buildTargetRequirementId}
            canStartWorkspace={canStartProjectWorkspace}
            cart={productCart}
            deliveryMilestones={milestones.data || []}
            fallbackReason={assistantSuggestions.data?.fallbackReason}
            hasServicePlan={!!selectedPackage}
            hasStartWorkspace={!!(selectedWorkspace || productCart?.convertedWorkspace)}
            hasWorkspace={!!selectedWorkspace}
            isAddingService={addServiceToCart.isPending}
            isBuildingPlan={buildPackage.isPending}
            isConverting={convertCart.isPending}
            isFetchingSuggestions={assistantSuggestions.isFetching}
            isRemovingService={removeServiceFromCart.isPending}
            isRemovingTalent={removeTalentFromCart.isPending}
            launchStatus={launchStatus}
            latestCompletedTools={latestCompletedTools}
            mode={assistantSuggestions.data?.mode}
            notice={cartNotice}
            product={selectedProduct}
            productSupport={productSupport}
            projectName={projectName}
            proposals={productProposals}
            recommendationRationale={recommendations.data?.[0]?.rationale}
            scannerSummary={scannerSummary.data}
            selectedMilestone={selectedMilestone}
            servicesView={servicesView}
            topRecommendedServiceName={topRecommendedServiceName}
            workspace={selectedWorkspace}
            workspaceDetailOpen={workspaceDetailOpen}
            workspaceTab={workspaceTab}
            onAddGapService={(serviceModule, notes) => addServiceToCart.mutate({ serviceModuleId: serviceModule.id, notes })}
            onBuildPlan={(requirementId) => buildPackage.mutate(requirementId)}
            onCloseNotice={() => setCartNotice('')}
            onConvert={() => convertCart.mutate()}
            onOpenActionPlan={() => openActionView('plan')}
            onOpenFindingsEvidence={() => openFindingsView('evidence')}
            onOpenServicesRecommend={() => openServicesView('recommend')}
            onOpenTimeline={() => setTimelineOpen(true)}
            onProjectNameChange={setProjectName}
            onRefreshSuggestions={() => assistantSuggestions.refetch()}
            onRemoveService={(itemId) => removeServiceFromCart.mutate(itemId)}
            onRemoveTalent={(itemId) => removeTalentFromCart.mutate(itemId)}
          />
          </Box>
        )}
      </Box>
      <OwnerProductizationWorkspaceOverlays
        findingReview={{
          open: findingDrawerOpen,
          product: selectedProduct,
          finding: selectedFinding,
          ownerCategory: selectedFindingOwnerCategory,
          evidence: selectedFindingEvidence,
          decisionReason: selectedFindingReason,
          reviewDueOn: selectedFindingReviewDue,
          canResolve: selectedFindingCanResolve,
          canAcceptRisk: selectedFindingCanAcceptRisk,
          recommendedInCart: selectedFindingRecommendedInCart,
          isAddingService: addServiceToCart.isPending,
          isUpdatingStatus: updateFindingStatus.isPending,
          isOpeningEvidence: openSignedEvidence.isPending,
          onClose: closeFindingReview,
          onDecisionReasonChange: setSelectedFindingReason,
          onReviewDueChange: setSelectedFindingReviewDue,
          onRecordDecision: (status) => selectedFinding && recordFindingDecision(selectedFinding, status),
          onAddService: addLifecycleService,
          onOpenEvidence: openEvidenceArtifact,
          assistantActions: assistantActionProps,
          assistantContext,
        }}
        timeline={{
          open: timelineOpen,
          items: workspaceTimeline,
          onClose: () => setTimelineOpen(false),
        }}
      />
      <OwnerWorkspaceAiChatDock
        key={selectedProduct?.id}
        completedChecks={latestCompletedTools}
        currentAreaLabel={currentAreaLabel}
        currentDetailLabel={currentDetailLabel}
        launchStatus={launchStatus}
        product={selectedProduct}
        totalChecks={scanToolOptions.length}
        workspaceTab={workspaceTab}
      />
    </>
  );
}
