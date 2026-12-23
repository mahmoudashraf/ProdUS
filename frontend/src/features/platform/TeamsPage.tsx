'use client';

import NextLink from 'next/link';
import { Button, Stack } from '@mui/material';
import useAuth from '@/hooks/useAuth';
import { UserRole } from '@/types/auth';
import PublicTalentDirectoryPage from './PublicTalentDirectoryPage';
import AdminTeamsPage from './AdminTeamsPage';
import TeamProfilesPage from './TeamProfilesPage';
import {
  TeamMatchDecisionPanel,
  TeamMatchFocusNav,
  TeamMatchInternalHeader,
  TeamMatchMethodPanel,
  TeamMatchSelectedContextPanel,
} from './OwnerTeamMatchDecisionPanels';
import { TeamRecommendationsPanel } from './OwnerTeamRecommendationsPanel';
import { TeamProfileInspectorPanel } from './OwnerTeamProfileInspectorPanel';
import { TeamMatchShortlistPanel } from './OwnerTeamShortlistPanel';
import {
  TeamMatchView,
  teamVerificationScore,
} from './ownerTeamMatchConfig';
import {
  CapabilityManagementPanel,
  MemberManagementPanel,
  ReputationManagementPanel,
  TeamCreatePanel,
} from './TeamMatchManagementPanels';
import TeamMatchPlanPickerPanel from './TeamMatchPlanPickerPanel';
import {
  PageHeader,
  QueryState,
} from './PlatformComponents';
import {
  TeamShortlist,
} from './types';
import { PROJECT_START_PLAN_HREF } from './projectStartPlanLinks';
import { useTeamMatchData } from './useTeamMatchData';
import { useTeamMatchActions } from './useTeamMatchActions';
import { useTeamMatchUiState } from './useTeamMatchUiState';

export default function TeamsPage() {
  const { hasRole, isLoggedIn } = useAuth();
  if (!isLoggedIn) {
    return <PublicTalentDirectoryPage />;
  }

  if (hasRole(UserRole.ADMIN)) return <AdminTeamsPage/>;

  const shouldShowProfileStudio = hasRole([UserRole.TEAM_MANAGER, UserRole.SPECIALIST, UserRole.ADVISOR])
    && !hasRole([UserRole.ADMIN, UserRole.PRODUCT_OWNER]);

  return shouldShowProfileStudio ? <TeamProfilesPage /> : <MatchedTeamsPage />;
}

function MatchedTeamsPage() {
  const { hasRole } = useAuth();
  const canManageTeams = hasRole([UserRole.ADMIN, UserRole.TEAM_MANAGER]);
  const canManageTeamRoster = hasRole([UserRole.ADMIN, UserRole.TEAM_MANAGER]);
  const canCreateReputation = hasRole([UserRole.ADMIN, UserRole.PRODUCT_OWNER]);
  const {
    activeView,
    capabilityForm,
    hasActiveView,
    memberForm,
    openTeamPlanPicker,
    openTeamMatchHub,
    reputationForm,
    selectedPackageId,
    selectedTeamId,
    setActiveView,
    setSelectedPackageId,
    setSelectedTeamId,
    teamForm,
  } = useTeamMatchUiState();
  const {
    capabilities,
    categories,
    members,
    modules,
    packageList,
    queriesLoading,
    queryError,
    recommendations,
    reputation,
    selectedTeam,
    shortlists,
    teamList,
    workspaces,
  } = useTeamMatchData({
    canManageTeamRoster,
    selectedPackageId,
    selectedTeamId,
    setSelectedPackageId,
    setSelectedTeamId,
  });

  const {
    actionError,
    addMember,
    addReputation,
    createCapability,
    createTeam,
    upsertShortlist,
  } = useTeamMatchActions({
    capabilityForm,
    memberForm,
    reputationForm,
    selectedPackageId,
    selectedTeamId: selectedTeam?.id,
    setSelectedTeamId,
    teamForm,
  });

  const submit = teamForm.handleSubmit(() => {
    createTeam.mutate();
  });
  const submitCapability = capabilityForm.handleSubmit(() => {
    if (selectedTeam?.id) {
      createCapability.mutate();
    }
  });
  const submitMember = memberForm.handleSubmit(() => {
    if (selectedTeam?.id) {
      addMember.mutate();
    }
  });
  const submitReputation = reputationForm.handleSubmit(() => {
    if (selectedTeam?.id) {
      addReputation.mutate();
    }
  });

  const matchedTeams = selectedPackageId
    ? recommendations.data || []
    : teamList.map((team) => ({ team, score: teamVerificationScore(team) / 100, reasons: [team.capabilitiesSummary || team.description || 'Verified profile available'] }));
  const selectedPackage = packageList.find((item) => item.id === selectedPackageId);
  const avgMatch = matchedTeams.length
    ? Math.round((matchedTeams.reduce((total, item) => total + item.score, 0) / matchedTeams.length) * 100)
    : 0;
  const activeShortlists = (shortlists.data || []).filter((shortlist) => shortlist.status !== 'ARCHIVED');
  const servicePlanTeamHref = selectedPackageId ? `/packages?planId=${encodeURIComponent(selectedPackageId)}&view=team` : '/packages';
  const recordShortlist = (teamId: string, status: TeamShortlist['status']) => {
    if (!selectedPackageId) return;
    upsertShortlist.mutate({
      packageInstanceId: selectedPackageId,
      teamId,
      status,
      notes: status === 'COMPARED'
        ? 'Compared against this service plan, team capabilities, delivery history, and expected budget.'
        : 'Shortlisted for owner review and proposal follow-up.',
    });
  };
  const inspectTeam = (teamId: string) => {
    setSelectedTeamId(teamId);
    setActiveView('profile', { teamId });
  };
  const openProfileRoute = () => {
    const teamId = selectedTeam?.id || selectedTeamId || matchedTeams[0]?.team.id || '';
    if (teamId) {
      setSelectedTeamId(teamId);
      setActiveView('profile', { teamId });
      return;
    }
    setActiveView('profile');
  };
  const compareTeam = (teamId: string) => {
    setSelectedTeamId(teamId);
    recordShortlist(teamId, 'COMPARED');
    setActiveView('profile', { teamId });
  };
  const chooseTeam = (teamId: string) => {
    setSelectedTeamId(teamId);
    recordShortlist(teamId, 'ACTIVE');
    setActiveView('shortlist', { teamId });
  };
  const viewCounts: Record<TeamMatchView, number> = {
    matches: matchedTeams.length,
    profile: selectedTeam ? 1 : 0,
    shortlist: activeShortlists.length || Math.min(matchedTeams.length, 3),
  };
  const capabilityManagementPanel = canManageTeams ? (
    <CapabilityManagementPanel
      categories={categories.data || []}
      form={capabilityForm}
      isSaving={createCapability.isPending}
      modules={modules.data || []}
      onSubmit={submitCapability}
    />
  ) : null;
  const memberManagementPanel = canManageTeamRoster ? (
    <MemberManagementPanel
      form={memberForm}
      isSaving={addMember.isPending}
      onSubmit={submitMember}
    />
  ) : null;
  const reputationManagementPanel = canCreateReputation ? (
    <ReputationManagementPanel
      form={reputationForm}
      isSaving={addReputation.isPending}
      workspaces={workspaces.data || []}
      onSubmit={submitReputation}
    />
  ) : null;

  return (
    <>
      <PageHeader
        title="Team Match"
        description="Choose the delivery team that can move the current planning scope into launch-hardening work."
        action={
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
            <Button component={NextLink} href={PROJECT_START_PLAN_HREF} variant="outlined" sx={{ minHeight: 42 }}>
              Open Planning
            </Button>
            <Button component={NextLink} href={servicePlanTeamHref} variant="contained" sx={{ minHeight: 42 }}>
              Review service plan
            </Button>
          </Stack>
        }
      />
      <QueryState
        isLoading={queriesLoading}
        error={queryError || actionError}
      />

      <Stack spacing={2.5}>
        {hasActiveView ? (
          <>
            <TeamMatchInternalHeader activeView={activeView} onBack={openTeamMatchHub} />
            <TeamMatchSelectedContextPanel
              activeView={activeView}
              averageMatch={avgMatch}
              selectedPackage={selectedPackage}
              selectedTeam={selectedTeam}
              shortlistCount={activeShortlists.length}
              topRecommendation={matchedTeams[0]}
              onOpenMatches={() => setActiveView('matches')}
              onOpenProfile={openProfileRoute}
              onOpenShortlist={() => setActiveView('shortlist')}
            />
          </>
        ) : selectedPackageId ? (
          <>
            <TeamMatchDecisionPanel
              selectedPackageId={selectedPackageId}
              selectedPackage={selectedPackage}
              topRecommendation={matchedTeams[0]}
              averageMatch={avgMatch}
              shortlistCount={activeShortlists.length}
              onChangePlan={openTeamPlanPicker}
              onOpenShortlist={() => setActiveView('shortlist')}
            />
            <TeamMatchFocusNav activeView={null} counts={viewCounts} onChange={setActiveView} />
          </>
        ) : (
          <TeamMatchPlanPickerPanel
            packageList={packageList}
            onChoosePlan={setSelectedPackageId}
          />
        )}

        {hasActiveView && activeView === 'matches' && (
          <TeamRecommendationsPanel
            recommendations={matchedTeams}
            activeShortlists={activeShortlists}
            isLoading={recommendations.isLoading || recommendations.isFetching}
            selectedPackageId={selectedPackageId}
            isUpdating={upsertShortlist.isPending}
            onCompare={compareTeam}
            onChoose={chooseTeam}
            onInspect={inspectTeam}
          />
        )}

        {hasActiveView && activeView === 'profile' && (
          <Stack spacing={2.5}>
            <TeamProfileInspectorPanel
              team={selectedTeam}
              capabilities={capabilities.data || []}
              members={members.data || []}
              reputation={reputation.data || []}
              canManageRoster={canManageTeamRoster}
              capabilityForm={capabilityManagementPanel}
              memberForm={memberManagementPanel}
              reputationForm={reputationManagementPanel}
            />
            {canManageTeams && (
              <TeamCreatePanel
                form={teamForm}
                isSaving={createTeam.isPending}
                onSubmit={submit}
              />
            )}
          </Stack>
        )}

        {hasActiveView && activeView === 'shortlist' && (
          <TeamMatchShortlistPanel
            activeShortlists={activeShortlists}
            recommendations={matchedTeams}
            onInspect={inspectTeam}
          />
        )}

        {!hasActiveView && selectedPackageId && <TeamMatchMethodPanel />}
      </Stack>
    </>
  );
}
