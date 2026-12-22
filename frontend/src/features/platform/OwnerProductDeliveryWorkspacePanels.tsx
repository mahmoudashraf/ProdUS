'use client';

import type { PackageModule, ProjectWorkspace, ScannerRiskSummary, SupportRequest, WorkspaceParticipant } from './types';
import WorkspaceOverviewFocusPanel from './WorkspaceOverviewFocusPanel';

export function DeliveryOverview({
  activeWorkspace,
  unavailable,
  blockerCount,
  openRequests,
  remainingMilestones,
  missingEvidenceCount,
  packageModules,
  participantList,
  riskSummary,
  supportList,
  onManageTeam,
  onManageServices,
  onPrepareHandoff,
  onReviewProof,
}: {
  activeWorkspace: ProjectWorkspace;
  unavailable: string[];
  blockerCount: number;
  openRequests: number;
  remainingMilestones: number;
  missingEvidenceCount: number;
  packageModules: PackageModule[];
  participantList: WorkspaceParticipant[];
  riskSummary?: ScannerRiskSummary | undefined;
  supportList: SupportRequest[];
  onManageTeam: () => void;
  onManageServices: () => void;
  onPrepareHandoff: () => void;
  onReviewProof: () => void;
}) {
  return (
    <WorkspaceOverviewFocusPanel
      workspace={activeWorkspace}
      unavailable={unavailable}
      blockerCount={blockerCount}
      openRequests={openRequests}
      remainingMilestones={remainingMilestones}
      packageModules={packageModules}
      participantList={participantList}
      riskSummary={riskSummary}
      supportList={supportList}
      missingEvidenceCount={missingEvidenceCount}
      onOpenFindings={onReviewProof}
      onOpenHandoff={onPrepareHandoff}
      onOpenServices={onManageServices}
      onOpenTeam={onManageTeam}
    />
  );
}
