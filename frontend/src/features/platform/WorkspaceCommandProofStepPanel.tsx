'use client';

import type { Dispatch, FormEvent, ReactNode, SetStateAction } from 'react';

import OwnerWorkspaceFixesRiskThreadPanel from './OwnerWorkspaceFixesRiskThreadPanel';
import {
  OwnerWorkspaceJourneyNav,
  WorkspaceBreadcrumbs,
  type JourneyStepItem,
} from './OwnerWorkspaceJourneyNav';
import { PastelChip, SectionTitle, Surface, appleColors } from './PlatformComponents';
import type {
  AcceptanceCriterion,
  AttachmentScope,
  AutomatedCheck,
  Deliverable,
  EvidenceRequirement,
  LaunchReadinessReport,
  Milestone,
  PackageModule,
  ProjectWorkspace,
  ReviewDecision,
  ScannerEvidenceItem,
  ScannerRiskSummary,
  ServiceModule,
  ShipConfidenceHistory,
  WorkspaceParticipant,
  WorkspaceScannerReadiness,
  CheckFixesResponse,
} from './types';
import WorkspaceAcceptanceReviewPanel from './WorkspaceAcceptanceReviewPanel';
import WorkspaceProofEvidencePanel, {
  type WorkspaceScannerUploadForm,
} from './WorkspaceProofEvidencePanel';
import WorkspaceProofMilestonesPanel from './WorkspaceProofMilestonesPanel';
import WorkspaceProofReadinessPanel from './WorkspaceProofReadinessPanel';

type FormController<TValues> = {
  values: TValues;
  setValue: <TKey extends keyof TValues>(key: TKey, value: TValues[TKey]) => void;
  handleSubmit: (onSubmit: () => void) => (event: FormEvent<HTMLFormElement>) => void;
};

type MilestoneFormValues = {
  title: string;
  description: string;
  dueDate: string | null;
  status: Milestone['status'];
};

type DeliverableFormValues = {
  title: string;
  evidence: string;
  status: Deliverable['status'];
};

type EvidenceStatusPayload = {
  status: EvidenceRequirement['status'];
  evidenceReference?: string;
};

type CheckPayload = {
  checkType: string;
  provider: string;
  externalRef?: string;
  status: AutomatedCheck['status'];
  summary?: string;
  rawPayload?: string;
};

type ReviewPayload = {
  decision: ReviewDecision['decision'];
  note: string;
};

type MilestoneRisk = WorkspaceScannerReadiness['milestoneRisks'][number];

export type WorkspaceCommandProofView = 'findings' | 'readiness' | 'steps' | 'proof' | 'acceptance';

const proofViewLabels: Record<WorkspaceCommandProofView, string> = {
  findings: 'Service findings',
  readiness: 'Readiness answer',
  steps: 'Work checklist',
  proof: 'Proof records',
  acceptance: 'Ready checks',
};

type WorkspaceCommandProofStepPanelProps = {
  view: WorkspaceCommandProofView | null;
  workspace: ProjectWorkspace;
  productId: string;
  selectedMilestone: Milestone | undefined;
  milestoneList: Milestone[];
  deliverableList: Deliverable[];
  catalogModules: ServiceModule[];
  milestoneRiskById: Record<string, MilestoneRisk>;
  packageModules: PackageModule[];
  participantList: WorkspaceParticipant[];
  workspaceRiskSummary?: ScannerRiskSummary | undefined;
  milestoneForm: FormController<MilestoneFormValues>;
  deliverableForm: FormController<DeliverableFormValues>;
  scannerEvidenceList: ScannerEvidenceItem[];
  scannerUploadForm: WorkspaceScannerUploadForm;
  selectedMilestoneCriteria: AcceptanceCriterion[];
  totalCriteriaCount: number;
  passedCriteriaCount: number;
  readiness: WorkspaceScannerReadiness | undefined;
  readinessScore: number;
  readinessStatus: string;
  launchReport: LaunchReadinessReport | null;
  shipConfidence: ShipConfidenceHistory | undefined;
  proofFileCount: number;
  isCreatingMilestone: boolean;
  isCreatingDeliverable: boolean;
  isUploadingScannerEvidence: boolean;
  isGeneratingLaunchReport: boolean;
  isLaunchReportLoading: boolean;
  launchReportUnavailable?: boolean;
  findingsUnavailable?: boolean;
  isRefreshingReadiness: boolean;
  isScannerLoading: boolean;
  isShipConfidenceLoading: boolean;
  isGovernanceFetching: boolean;
  isWorkspaceRiskLoading: boolean;
  isCheckingFixes: boolean;
  isGeneratingCriteria: boolean;
  isUpdatingEvidenceRequirement: boolean;
  isCreatingCheck: boolean;
  isReviewingCriterion: boolean;
  canSubmitScannerEvidence: boolean;
  lastCheckFixes?: CheckFixesResponse | undefined;
  changingServiceRiskId?: string | null | undefined;
  assigningFindingOwnerId?: string | null | undefined;
  removingRiskId?: string | null | undefined;
  onAssignFindingOwner?: ((riskId: string, ownerUserId: string) => void) | undefined;
  onChangeRiskService?:
    | ((riskId: string, serviceModuleId: string, note?: string) => void)
    | undefined;
  onCheckFixes: (riskIds: string[], mode?: CheckFixesResponse['mode']) => void;
  onRemoveRisk?: ((riskId: string) => void) | undefined;
  onCreateMilestone: () => void;
  onCreateDeliverable: () => void;
  onSelectMilestone: (milestoneId: string) => void;
  onScannerUploadFormChange: Dispatch<SetStateAction<WorkspaceScannerUploadForm>>;
  onSubmitScannerEvidence: () => void;
  onGenerateLaunchReport: () => void;
  onRefreshReadiness: () => void;
  onGenerateCriteria: () => void;
  onUpdateEvidenceRequirement: (id: string, payload: EvidenceStatusPayload) => void;
  onCreateCheck: (criterionId: string, payload: CheckPayload) => void;
  onReviewCriterion: (criterionId: string, payload: ReviewPayload) => void;
  evidencePanel: (scopeType: AttachmentScope, scopeId: string) => ReactNode;
  onOpenHub: () => void;
  onViewChange: (view: WorkspaceCommandProofView) => void;
};

export default function WorkspaceCommandProofStepPanel({
  view,
  workspace,
  productId,
  selectedMilestone,
  milestoneList,
  deliverableList,
  catalogModules,
  milestoneRiskById,
  packageModules,
  participantList,
  workspaceRiskSummary,
  milestoneForm,
  deliverableForm,
  scannerEvidenceList,
  scannerUploadForm,
  selectedMilestoneCriteria,
  totalCriteriaCount,
  passedCriteriaCount,
  readiness,
  readinessScore,
  readinessStatus,
  launchReport,
  shipConfidence,
  proofFileCount,
  isCreatingMilestone,
  isCreatingDeliverable,
  isUploadingScannerEvidence,
  isGeneratingLaunchReport,
  isLaunchReportLoading,
  launchReportUnavailable,
  findingsUnavailable,
  isRefreshingReadiness,
  isScannerLoading,
  isShipConfidenceLoading,
  isGovernanceFetching,
  isWorkspaceRiskLoading,
  isCheckingFixes,
  isGeneratingCriteria,
  isUpdatingEvidenceRequirement,
  isCreatingCheck,
  isReviewingCriterion,
  canSubmitScannerEvidence,
  lastCheckFixes,
  changingServiceRiskId,
  assigningFindingOwnerId,
  removingRiskId,
  onAssignFindingOwner,
  onChangeRiskService,
  onCheckFixes,
  onRemoveRisk,
  onCreateMilestone,
  onCreateDeliverable,
  onSelectMilestone,
  onScannerUploadFormChange,
  onSubmitScannerEvidence,
  onGenerateLaunchReport,
  onRefreshReadiness,
  onGenerateCriteria,
  onUpdateEvidenceRequirement,
  onCreateCheck,
  onReviewCriterion,
  evidencePanel,
  onOpenHub,
  onViewChange,
}: WorkspaceCommandProofStepPanelProps) {
  const assignedFindingCount = workspaceRiskSummary?.total || 0;
  const activeFindingCount =
    workspaceRiskSummary?.groups
      .filter(
        group => !['FIXED_BY_LATEST_SCAN', 'ACCEPTED_RISK', 'FALSE_POSITIVE'].includes(group.state)
      )
      .reduce((sum, group) => sum + group.count, 0) || 0;
  const proofItems: JourneyStepItem<WorkspaceCommandProofView>[] = [
    {
      value: 'findings',
      label: proofViewLabels.findings,
      detail: 'Scanner risks selected as service-owned work in this workspace.',
      accent: activeFindingCount ? appleColors.amber : appleColors.green,
      meta: (
        <PastelChip
          label={`${assignedFindingCount} finding${assignedFindingCount === 1 ? '' : 's'}`}
          accent={activeFindingCount ? appleColors.amber : appleColors.green}
          bg={activeFindingCount ? '#fff4dc' : '#e7f8ee'}
        />
      ),
    },
    {
      value: 'readiness',
      label: proofViewLabels.readiness,
      detail: 'Current launch confidence, open blockers, and the safest verification path.',
      accent: readiness?.blockerCount ? appleColors.red : appleColors.cyan,
      meta: (
        <PastelChip
          label={`${readiness?.blockerCount || 0} blockers`}
          accent={readiness?.blockerCount ? appleColors.red : appleColors.cyan}
          bg={readiness?.blockerCount ? '#fff1f1' : '#e4f9fd'}
        />
      ),
    },
    {
      value: 'steps',
      label: proofViewLabels.steps,
      detail: 'Lightweight service/finding checklist items and linked output proof.',
      accent: appleColors.purple,
      meta: (
        <PastelChip
          label={`${milestoneList.length} steps`}
          accent={appleColors.purple}
          bg="#f1efff"
        />
      ),
    },
    {
      value: 'proof',
      label: proofViewLabels.proof,
      detail: 'Evidence attached to fixes, checks, services, and handoff decisions.',
      accent: appleColors.blue,
      meta: (
        <PastelChip
          label={`${proofFileCount + scannerEvidenceList.length} records`}
          accent={appleColors.blue}
          bg="#eaf3ff"
        />
      ),
    },
    {
      value: 'acceptance',
      label: proofViewLabels.acceptance,
      detail: 'Final ready checks, proof requirements, and owner review decisions.',
      accent:
        totalCriteriaCount === passedCriteriaCount && totalCriteriaCount
          ? appleColors.green
          : appleColors.amber,
      meta: (
        <PastelChip
          label={`${passedCriteriaCount}/${totalCriteriaCount} passed`}
          accent={
            totalCriteriaCount === passedCriteriaCount && totalCriteriaCount
              ? appleColors.green
              : appleColors.amber
          }
          bg={
            totalCriteriaCount === passedCriteriaCount && totalCriteriaCount ? '#e7f8ee' : '#fff4dc'
          }
        />
      ),
    },
  ];

  if (!view) {
    return (
      <Surface>
        <SectionTitle
          title="Choose fix and verification work"
          action={<PastelChip label="One job at a time" accent={appleColors.purple} bg="#f1efff" />}
        />
        <OwnerWorkspaceJourneyNav
          label="Fix and verify internal pages"
          value={null}
          items={proofItems}
          onChange={onViewChange}
        />
      </Surface>
    );
  }

  return (
    <>
      <WorkspaceBreadcrumbs
        items={[{ label: 'Fix and verify', onClick: onOpenHub }, { label: proofViewLabels[view] }]}
        backLabel="Fix and verify"
        onBack={onOpenHub}
      />

      {view === 'findings' && !findingsUnavailable && (
        <OwnerWorkspaceFixesRiskThreadPanel
          workspaceId={workspace.id}
          catalogModules={catalogModules}
          packageModules={packageModules}
          participantList={participantList}
          riskSummary={workspaceRiskSummary}
          isLoading={isWorkspaceRiskLoading}
          isChecking={isCheckingFixes}
          changingServiceRiskId={changingServiceRiskId}
          assigningFindingOwnerId={assigningFindingOwnerId}
          removingRiskId={removingRiskId}
          lastCheck={lastCheckFixes}
          evidencePanel={evidencePanel}
          onAssignFindingOwner={onAssignFindingOwner}
          onChangeRiskService={onChangeRiskService}
          onCheckFixes={onCheckFixes}
          onRemoveRisk={onRemoveRisk}
        />
      )}

      {view === 'readiness' && (
        <WorkspaceProofReadinessPanel
          canRefresh={!!productId}
          isGeneratingLaunchReport={isGeneratingLaunchReport}
          isLaunchReportLoading={isLaunchReportLoading}
          launchReportUnavailable={launchReportUnavailable}
          isRefreshing={isRefreshingReadiness}
          isScannerLoading={isScannerLoading}
          isShipConfidenceLoading={isShipConfidenceLoading}
          launchReport={launchReport}
          productId={productId}
          readiness={readiness}
          readinessScore={readinessScore}
          readinessStatus={readinessStatus}
          scannerEvidenceCount={scannerEvidenceList.length}
          selectedMilestone={selectedMilestone}
          shipConfidence={shipConfidence}
          workspace={workspace}
          onGenerateLaunchReport={onGenerateLaunchReport}
          onRefresh={onRefreshReadiness}
        />
      )}

      {view === 'steps' && (
        <WorkspaceProofMilestonesPanel
          milestoneList={milestoneList}
          selectedMilestone={selectedMilestone}
          deliverableList={deliverableList}
          milestoneRiskById={milestoneRiskById}
          milestoneForm={milestoneForm}
          deliverableForm={deliverableForm}
          isCreatingMilestone={isCreatingMilestone}
          isCreatingDeliverable={isCreatingDeliverable}
          onCreateMilestone={onCreateMilestone}
          onCreateDeliverable={onCreateDeliverable}
          onSelectMilestone={onSelectMilestone}
          evidencePanel={evidencePanel}
        />
      )}

      {view === 'proof' && (
        <WorkspaceProofEvidencePanel
          workspaceId={workspace.id}
          proofFileCount={proofFileCount}
          scannerEvidenceList={scannerEvidenceList}
          milestoneList={milestoneList}
          selectedMilestone={selectedMilestone}
          scannerUploadForm={scannerUploadForm}
          isUploadingScannerEvidence={isUploadingScannerEvidence}
          canSubmitScannerEvidence={canSubmitScannerEvidence}
          onScannerUploadFormChange={onScannerUploadFormChange}
          onSubmitScannerEvidence={onSubmitScannerEvidence}
          evidencePanel={evidencePanel}
        />
      )}

      {view === 'acceptance' && (
        <WorkspaceAcceptanceReviewPanel
          selectedMilestone={selectedMilestone}
          criteria={selectedMilestoneCriteria}
          totalCriteriaCount={totalCriteriaCount}
          passedCriteriaCount={passedCriteriaCount}
          isGovernanceFetching={isGovernanceFetching}
          isGeneratingCriteria={isGeneratingCriteria}
          isUpdatingEvidenceRequirement={isUpdatingEvidenceRequirement}
          isCreatingCheck={isCreatingCheck}
          isReviewingCriterion={isReviewingCriterion}
          onGenerateCriteria={onGenerateCriteria}
          onUpdateEvidenceRequirement={onUpdateEvidenceRequirement}
          onCreateCheck={onCreateCheck}
          onReviewCriterion={onReviewCriterion}
        />
      )}
    </>
  );
}
