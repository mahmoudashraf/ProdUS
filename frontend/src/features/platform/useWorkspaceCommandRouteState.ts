'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';

import type { WorkspaceCommandHandoffView } from './WorkspaceCommandHandoffPanels';
import type { WorkspaceCommandView } from './WorkspaceCommandJourneyNav';
import type { WorkspaceCommandProofView } from './WorkspaceCommandProofStepPanel';
import type { WorkspaceCommandTeamView } from './WorkspaceCommandTeamPanels';

interface IWorkspaceCommandRouteStateOptions {
  viewParamName?: string;
  proofViewParamName?: string;
  teamViewParamName?: string;
  handoffViewParamName?: string;
}

const isWorkspaceCommandView = (value: string | null): value is WorkspaceCommandView =>
  value === 'overview' ||
  value === 'plan' ||
  value === 'services' ||
  value === 'proof' ||
  value === 'team' ||
  value === 'chat' ||
  value === 'milestones' ||
  value === 'handoff';

const isWorkspaceCommandTeamView = (value: string | null): value is WorkspaceCommandTeamView =>
  value === 'participants' || value === 'support' || value === 'risks';

const isWorkspaceCommandProofView = (value: string | null): value is WorkspaceCommandProofView =>
  value === 'findings' ||
  value === 'readiness' ||
  value === 'steps' ||
  value === 'proof' ||
  value === 'acceptance';

const isWorkspaceCommandHandoffView = (
  value: string | null
): value is WorkspaceCommandHandoffView =>
  value === 'review' || value === 'signals' || value === 'assistant';

export function useWorkspaceCommandRouteState({
  handoffViewParamName = 'handoffView',
  proofViewParamName = 'proofView',
  teamViewParamName = 'teamView',
  viewParamName = 'view',
}: IWorkspaceCommandRouteStateOptions = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchParamString = searchParams?.toString() || '';
  const workspaceParam = searchParams?.get('workspace') || null;
  const viewParam = searchParams?.get(viewParamName) || null;
  const proofViewParam = searchParams?.get(proofViewParamName) || null;
  const teamViewParam = searchParams?.get(teamViewParamName) || null;
  const handoffViewParam = searchParams?.get(handoffViewParamName) || null;
  const parsedWorkspaceView = isWorkspaceCommandView(viewParam) ? viewParam : 'overview';
  const workspaceView: WorkspaceCommandView =
    parsedWorkspaceView === 'plan' || parsedWorkspaceView === 'milestones'
      ? 'services'
      : parsedWorkspaceView;
  const workspaceProofView =
    workspaceView === 'proof' && isWorkspaceCommandProofView(proofViewParam)
      ? proofViewParam
      : null;
  const workspaceTeamView =
    workspaceView === 'team' && isWorkspaceCommandTeamView(teamViewParam) ? teamViewParam : null;
  const workspaceHandoffView =
    workspaceView === 'handoff' && isWorkspaceCommandHandoffView(handoffViewParam)
      ? handoffViewParam
      : null;

  const pushWorkspaceRoute = (
    view: WorkspaceCommandView,
    workspaceId?: string,
    options?: {
      proofView?: WorkspaceCommandProofView;
      teamView?: WorkspaceCommandTeamView;
      handoffView?: WorkspaceCommandHandoffView;
    }
  ) => {
    const next = new URLSearchParams(searchParamString);
    if (workspaceId) next.set('workspace', workspaceId);
    if(viewParamName==='workspaceView')for(const key of ['finding','page','show','fromRun','origin'])next.delete(key);
    next.delete(proofViewParamName);
    next.delete(teamViewParamName);
    next.delete(handoffViewParamName);
    if (view === 'overview') {
      next.delete(viewParamName);
    } else {
      next.set(viewParamName, view);
    }
    if (view === 'proof' && options?.proofView) next.set(proofViewParamName, options.proofView);
    if (view === 'team' && options?.teamView) next.set(teamViewParamName, options.teamView);
    if (view === 'handoff' && options?.handoffView)
      next.set(handoffViewParamName, options.handoffView);
    const suffix = next.toString();
    router.push(suffix ? `${pathname || '/workspaces'}?${suffix}` : pathname || '/workspaces', {
      scroll: false,
    });
  };

  return {
    workspaceParam,
    workspaceView,
    workspaceProofView,
    workspaceTeamView,
    workspaceHandoffView,
    pushWorkspaceRoute,
  };
}
