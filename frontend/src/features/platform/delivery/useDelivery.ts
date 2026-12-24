import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';

import useAuth from '@/hooks/useAuth';
import { UserRole } from '@/types/auth';

import { getJson } from '../api';
import { useReviewNotes } from '../technical/useReviewNotes';
import type { ProductProfile, ProjectWorkspace, WorkspaceCheckProgress } from '../types';
import { useWorkspaceCommandActions } from '../useWorkspaceCommandActions';
import { useWorkspaceCommandData } from '../useWorkspaceCommandData';
import { useWorkspaceCommandRouteState } from '../useWorkspaceCommandRouteState';
import { useWorkspaceCommandSummary } from '../useWorkspaceCommandSummary';
import { useWorkspaceCommandUiState } from '../useWorkspaceCommandUiState';

import { assigned, paths, permissions, outstanding } from './model';
import { useAssignedFindings } from './useAssignedFindings';

export function useDelivery(product: ProductProfile, workspace: ProjectWorkspace) {
  const params = useSearchParams()!;
  const { workspaceView, workspaceProofView, workspaceHandoffView, workspaceTeamView } =
    useWorkspaceCommandRouteState({
      viewParamName: 'workspaceView',
      proofViewParamName: 'workspaceProofView',
      handoffViewParamName: 'workspaceHandoffView',
      teamViewParamName: 'workspaceTeamView',
    });
  const legacySteps = params.get('workspaceView') === 'milestones';
  const view = legacySteps ? 'proof' : workspaceView;
  const proofView = legacySteps ? 'steps' : workspaceProofView;
  const { user, hasRole } = useAuth();
  const client = useQueryClient();
  const ui = useWorkspaceCommandUiState();
  const { id } = workspace;
  const path = '/workspaces/' + id;
  const links = paths(product.id, id);
  const data = useWorkspaceCommandData({
    view,
    selectedWorkspaceId: id,
    productId: product.id,
    milestoneId: params.get('milestone') || '',
    memberId: user?.id,
    canAttachEvidence: hasRole([UserRole.ADMIN, UserRole.PRODUCT_OWNER]),
  });
  const access = permissions(user, data.participantList);
  const editable =
    !data.participants.isError && data.participants.isSuccess && workspace.status !== 'CLOSED';
  const summary = useWorkspaceCommandSummary({ ...data, governance: data.governance.data });
  const actions = useWorkspaceCommandActions({
    ...ui,
    ...data,
    selectedMilestone: proofView === 'proof' ? undefined : data.selectedMilestone,
    selectedWorkspace: workspace,
    selectedWorkspaceProductId: product.id,
    workspaceProgress: summary.workspaceProgress,
  });
  const risks = useAssignedFindings(product.id, id);
  const review = useReviewNotes(product.id);
  const notes = review.notes.filter(n => n.tasks.some(t => t.link?.workspace === id))
    .map(n => ({ ...n, tasks:n.tasks.filter(t=>t.link?.workspace===id || !t.task.workspace) }));
  const progress = useQuery({
    queryKey: ['workspace-check-progress', id],
    retry: false,
    enabled:
      view === 'overview' ||
      proofView === 'findings' ||
      view === 'handoff' ||
      proofView === 'acceptance',
    queryFn: async () => {
      const p = await getJson<WorkspaceCheckProgress>(path + '/scanner/check-progress');
      if (
        p?.workspaceId !== id ||
        p.productProfileId !== product.id ||
        !Array.isArray(p.runs) ||
        !Number.isInteger(p.activeCount) ||
        p.runs.some(
          run =>
            !run?.runId ||
            !Array.isArray(run.riskThreadIds) ||
            !Array.isArray(run.hints) ||
            !Array.isArray(run.limitations)
        )
      )
        throw Error('Check history unavailable');
      return p;
    },
    refetchInterval: q => (q.state.data?.activeCount ? 3500 : false),
  });
  const previous = useRef(false);
  const { setGovernanceNotice } = ui;
  const route = params.toString();
  useEffect(() => {
    setGovernanceNotice('');
  }, [route, setGovernanceNotice]);
  const checking = !!progress.data?.activeCount;
  const refresh = useCallback(
    () =>
      Promise.all(
        [
          ['workspaces', id],
          ['journey', user?.id, product.id],
          ['packages'],
          ['workspace-current-risks', id],
          ['scanner-current-risks', product.id],
          ['scanner-summary', product.id],
          ['productization-engine', 'workspace-scanner-readiness', id],
          ['productization-engine', 'workspace-governance', id],
          ['scanner-evidence', id],
        ].map(queryKey => client.invalidateQueries({ queryKey }))
      ),
    [client, id, product.id, user?.id]
  );
  useEffect(() => {
    if (previous.current && !checking && !progress.isError) void refresh();
    previous.current = checking;
  }, [checking, progress.isError, refresh]);
  const missing = data.failed.map(([label, q]) => ({ label, retry: () => void q.refetch() }));
  const rows = !risks.isError && assigned(risks.data, product.id, id);
  if (review.error) missing.push({ label: 'review notes', retry: () => void review.reload() });
  if (!rows && !risks.isLoading)
    missing.push({ label: 'findings', retry: () => void risks.refetch() });
  if (progress.isEnabled && progress.isError)
    missing.push({ label: 'check progress', retry: () => void progress.refetch() });
  const unavailable = (...names: string[]) => missing.some(i => names.includes(i.label));
  const requests = data.supportList.filter(outstanding);
  const disputes = data.disputeList.filter(d => !['RESOLVED', 'CANCELLED'].includes(d.status));
  return {
    viewer:user?.id,
    workspace,
    product,
    path,
    links,
    params,
    view,
    proofView,
    teamView: workspaceTeamView,
    handoffView: workspaceHandoffView,
    data,
    ui,
    actions,
    summary,
    client,
    requests,
    disputes,
    checking,
    progress,
    refresh,
    problems: missing,
    unavailable,
    canShare: user?.role === 'ADMIN' || (user?.role === 'PRODUCT_OWNER' && access.manage),
    manage: editable && access.manage,
    contribute: editable && access.contribute,
    check: editable && access.check,
    notes,
    loading: data.queriesLoading || risks.isLoading || progress.isLoading || review.loading,
    risks: rows || [],
  };
}
export type Work = ReturnType<typeof useDelivery>;
export type Props = { w: Work };
