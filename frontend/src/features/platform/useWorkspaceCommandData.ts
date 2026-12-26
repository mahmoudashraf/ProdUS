'use client';

import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { getJson } from './api';
import type {
  Deliverable,
  DisputeCase,
  LaunchReadinessReport,
  Milestone,
  PackageInstance,
  PackageModule,
  ProjectWorkspace,
  ScannerEvidenceItem,
  ServiceModule,
  ShipConfidenceHistory,
  SupportRequest,
  Team,
  WorkspaceGovernance,
  WorkspaceParticipant,
  WorkspaceScannerReadiness,
  WorkspaceServiceFindingImpact,
} from './types';
import {
  useWorkspaceCommandMilestoneSelection,
  useWorkspaceCommandSelection,
} from './useWorkspaceCommandSelection';
import { useWorkspaceEvidenceAttachmentControls } from './useWorkspaceEvidenceAttachmentControls';

interface IWorkspaceCommandDataInput {
  view?: string;
  milestoneId?: string;
  memberId?: string | undefined;
  canAttachEvidence: boolean;
  productId?: string | undefined;
  selectedWorkspaceId?: string | null;
}

export function useWorkspaceCommandData({
  canAttachEvidence,
  milestoneId,
  memberId,
  view,
  productId,
  selectedWorkspaceId,
}: IWorkspaceCommandDataInput) {
  const panel = (...names: string[]) => !view || names.includes(view);
  const packages = useQuery({
    queryKey: ['packages'],
    queryFn: () => getJson<PackageInstance[]>('/packages'),
  });
  const workspaces = useQuery({
    queryKey: ['workspaces'],
    queryFn: () => getJson<ProjectWorkspace[]>('/workspaces'),
  });
  const teams = useQuery({
    enabled: panel('team', 'services'),
    queryKey: ['teams'],
    queryFn: () => getJson<Team[]>('/teams'),
  });
  const catalogModules = useQuery({
    queryKey: ['catalog-modules'],
    enabled: panel('services', 'team', 'proof'),
    queryFn: () => getJson<ServiceModule[]>('/catalog/modules'),
  });
  const allPackages = useMemo(() => packages.data || [], [packages.data]);
  const allWorkspaces = useMemo(() => workspaces.data || [], [workspaces.data]);
  const packageList = useMemo(
    () =>
      productId ? allPackages.filter(item => item.productProfile?.id === productId) : allPackages,
    [allPackages, productId]
  );
  const productWorkspaceList = useMemo(
    () =>
      productId
        ? allWorkspaces.filter(
            workspace => workspace.packageInstance?.productProfile?.id === productId
          )
        : allWorkspaces,
    [allWorkspaces, productId]
  );

  const { selectedWorkspace, selectedWorkspaceProductId, setSelectedWorkspaceId, workspaceList } =
    useWorkspaceCommandSelection(productWorkspaceList, selectedWorkspaceId);
  const packageModules = useQuery({
    queryKey: ['workspaces', selectedWorkspace?.id, 'services'],
    enabled: !!selectedWorkspace?.id,
    queryFn: () => getJson<PackageModule[]>(`/workspaces/${selectedWorkspace?.id}/services`),
  });
  const serviceFindingImpact = useQuery({
    queryKey: ['workspaces', selectedWorkspace?.id, 'services', 'finding-impact'],
    enabled: panel('services', 'proof') && !!selectedWorkspace?.id,
    queryFn: () =>
      getJson<WorkspaceServiceFindingImpact[]>(
        `/workspaces/${selectedWorkspace?.id}/services/finding-impact`
      ),
  });

  const milestones = useQuery({
    queryKey: ['workspaces', selectedWorkspace?.id, 'milestones'],
    enabled: !!selectedWorkspace?.id,
    queryFn: () => getJson<Milestone[]>(`/workspaces/${selectedWorkspace?.id}/milestones`),
  });
  const milestoneList = milestones.data || [];
  const {
    clearSelectedMilestone,
    selectedMilestone: defaultMilestone,
    setSelectedMilestoneId,
  } = useWorkspaceCommandMilestoneSelection(milestoneList);

  const selectedMilestone = milestoneId
    ? milestoneList.find(m => m.id === milestoneId)
    : defaultMilestone;
  const deliverables = useQuery({
    queryKey: ['workspaces', 'milestones', selectedMilestone?.id, 'deliverables'],
    enabled: panel('proof', 'handoff', 'services') && !!selectedMilestone?.id,
    queryFn: () =>
      getJson<Deliverable[]>(`/workspaces/milestones/${selectedMilestone?.id}/deliverables`),
  });
  const participants = useQuery({
    queryKey: ['workspaces', selectedWorkspace?.id, 'participants'],
    enabled: !!selectedWorkspace?.id,
    queryFn: () =>
      getJson<WorkspaceParticipant[]>(`/workspaces/${selectedWorkspace?.id}/participants`),
  });
  const supportRequests = useQuery({
    queryKey: ['commerce-support-requests', selectedWorkspace?.id],
    enabled: !!selectedWorkspace?.id,
    queryFn: () =>
      getJson<SupportRequest[]>(`/commerce/workspaces/${selectedWorkspace?.id}/support-requests`),
  });
  const disputes = useQuery({
    queryKey: ['commerce-disputes', selectedWorkspace?.id],
    enabled: !!selectedWorkspace?.id,
    queryFn: () => getJson<DisputeCase[]>(`/commerce/workspaces/${selectedWorkspace?.id}/disputes`),
  });
  const member = participants.data?.find(p => p.user.id === memberId);
  const attachmentControls = useWorkspaceEvidenceAttachmentControls({
    canAttachEvidence: memberId
      ? selectedWorkspace?.status !== 'CLOSED' &&
        !participants.isError &&
        participants.isSuccess &&
        (member ? member.active && !['VIEWER', 'ADVISOR'].includes(member.role) : canAttachEvidence)
      : canAttachEvidence,
    selectedWorkspaceId: panel('services', 'team', 'proof', 'handoff')
      ? selectedWorkspace?.id
      : undefined,
  });
  const governance = useQuery({
    queryKey: ['productization-engine', 'workspace-governance', selectedWorkspace?.id],
    enabled: !!selectedWorkspace?.id,
    queryFn: () =>
      getJson<WorkspaceGovernance>(
        `/productization-engine/workspaces/${selectedWorkspace?.id}/governance`
      ),
  });
  const scannerEvidence = useQuery({
    queryKey: ['scanner-evidence', selectedWorkspace?.id],
    enabled: panel('proof', 'handoff') && !!selectedWorkspace?.id,
    queryFn: () =>
      getJson<ScannerEvidenceItem[]>(`/scanner/evidence?workspaceId=${selectedWorkspace?.id}`),
  });
  const workspaceScannerReadiness = useQuery({
    queryKey: ['productization-engine', 'workspace-scanner-readiness', selectedWorkspace?.id],
    enabled: !!selectedWorkspace?.id,
    queryFn: () =>
      getJson<WorkspaceScannerReadiness>(
        `/productization-engine/workspaces/${selectedWorkspace?.id}/scanner-readiness`
      ),
  });
  const shipConfidence = useQuery({
    queryKey: ['productization-engine', 'workspace-ship-confidence', selectedWorkspace?.id],
    enabled: panel('proof') && !!selectedWorkspace?.id,
    queryFn: () =>
      getJson<ShipConfidenceHistory>(
        `/productization-engine/workspaces/${selectedWorkspace?.id}/ship-confidence`
      ),
  });
  const launchReadinessReport = useQuery({
    queryKey: ['productization-engine', 'workspace-launch-readiness-report', selectedWorkspace?.id],
    enabled: panel('proof') && !!selectedWorkspace?.id,
    retry: false,
    queryFn: async () =>
      (await getJson<LaunchReadinessReport | null>(
        `/productization-engine/workspaces/${selectedWorkspace?.id}/launch-readiness-report/latest`
      )) || null,
  });

  const deliverableList = deliverables.data || [];
  const catalogModuleList = catalogModules.data || [];
  const packageModuleList = packageModules.data || [];
  const participantList = participants.data || [];
  const serviceFindingImpactList = serviceFindingImpact.data || [];
  const supportList = supportRequests.data || [];
  const disputeList = disputes.data || [];
  const scannerEvidenceList = scannerEvidence.data || [];
  const readiness = workspaceScannerReadiness.data;
  const sections = {
    plans: packages,
    workspaces,
    teams,
    catalog: catalogModules,
    'service links': serviceFindingImpact,
    services: packageModules,
    milestones,
    deliverables,
    people: participants,
    support: supportRequests,
    disputes,
    files: attachmentControls.attachments,
    'acceptance criteria': governance,
    evidence: scannerEvidence,
    'check results': workspaceScannerReadiness,
    history: shipConfidence,
    report: launchReadinessReport,
  };
  const queries = Object.values(sections);
  const failed = Object.entries(sections).filter(([, query]) => query.isEnabled && query.isError);

  return {
    ...attachmentControls,
    clearSelectedMilestone,
    catalogModuleList,
    catalogModules,
    deliverableList,
    deliverables,
    disputeList,
    disputes,
    governance,
    launchReadinessReport,
    milestoneList,
    milestones,
    packageModuleList,
    packageModules,
    packageList,
    packages,
    participantList,
    participants,
    missingSections: failed.map(([key]) => key),
    failed,
    retryMissing: () => failed.forEach(([, q]) => void q.refetch()),
    queriesLoading: queries.some(query => query.isLoading),
    queryError: queries.find(query => query.error)?.error,
    readiness,
    scannerEvidence,
    scannerEvidenceList,
    serviceFindingImpact,
    serviceFindingImpactList,
    selectedMilestone,
    selectedWorkspace,
    selectedWorkspaceProductId,
    setSelectedMilestoneId,
    setSelectedWorkspaceId,
    shipConfidence,
    supportList,
    supportRequests,
    teams,
    workspaceList,
    workspaceScannerReadiness,
  };
}
