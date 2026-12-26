'use client';

import type { ComponentProps } from 'react';
import OwnerWorkspaceActionsPane from './OwnerWorkspaceActionsPane';
import type { ActionJourneyView } from './ownerWorkspaceJourneyConfig';
import type { WorkspaceTab } from './ownerWorkspaceModel';
import type { ProductProfile } from './types';

type ActionsPaneProps = ComponentProps<typeof OwnerWorkspaceActionsPane>;
type ActionPlanProps = ActionsPaneProps['actionPlan'];
type DiagnosisProps = ActionsPaneProps['diagnosis'];

interface OwnerWorkspaceActionsAreaProps {
  reviewsEnabled: boolean;
  proof: ActionPlanProps['proof'];
  launch: ActionPlanProps['launch'];
  assistantActions: DiagnosisProps['assistantActions'];
  assistantContext: DiagnosisProps['assistantContext'];
  cartServiceIds: DiagnosisProps['cartServiceIds'];
  catalogModules: DiagnosisProps['catalogModules'];
  detailOpen: boolean;
  diagnosisForm: DiagnosisProps['diagnosisForm'];
  diagnosisPromptFacts: DiagnosisProps['diagnosisPromptFacts'];
  isAddingService: boolean;
  isCreatingDiagnosis: boolean;
  latestDiagnosis: DiagnosisProps['latestDiagnosis'];
  onAddService: DiagnosisProps['onAddService'];
  onCreateDiagnosis: DiagnosisProps['onCreateDiagnosis'];
  onOpenFindingsRisks: DiagnosisProps['onOpenFindingsRisks'];
  onOpenDiagnosisMap: DiagnosisProps['onOpenMap'];
  onOpenDiagnosisSummary: DiagnosisProps['onOpenSummary'];
  onOpenServicesRecommend: ActionPlanProps['onOpenServicesRecommend'];
  ownerActionGroups: ActionPlanProps['ownerActionGroups'];
  selectedProduct: ProductProfile | undefined;
  view: ActionJourneyView;
  workspaceTab: WorkspaceTab;
}

export default function OwnerWorkspaceActionsArea({
  reviewsEnabled,
  proof, launch,
  assistantActions,
  assistantContext,
  cartServiceIds,
  catalogModules,
  detailOpen,
  diagnosisForm,
  diagnosisPromptFacts,
  isAddingService,
  isCreatingDiagnosis,
  latestDiagnosis,
  onAddService,
  onCreateDiagnosis,
  onOpenFindingsRisks,
  onOpenDiagnosisMap,
  onOpenDiagnosisSummary,
  onOpenServicesRecommend,
  ownerActionGroups,
  selectedProduct,
  view,
  workspaceTab,
}: OwnerWorkspaceActionsAreaProps) {
  if (!selectedProduct || workspaceTab !== 'actions') return null;

  return (
    <OwnerWorkspaceActionsPane
      view={detailOpen?view:'plan'}
      detailOpen
      actionPlan={{
        reviewsEnabled,
        proof, launch,
        productId: selectedProduct.id,
        modules:catalogModules,
        ownerActionGroups,
        onOpenServicesRecommend,
      }}
      diagnosis={{
        product: selectedProduct,
        diagnosisForm,
        latestDiagnosis,
        catalogModules,
        cartServiceIds,
        diagnosisPromptFacts,
        assistantContext,
        assistantActions,
        isCreatingDiagnosis,
        isAddingService,
        onCreateDiagnosis,
        onAddService,
        onOpenFindingsRisks,
        onOpenMap: onOpenDiagnosisMap,
        onOpenSummary: onOpenDiagnosisSummary,
      }}
    />
  );
}
