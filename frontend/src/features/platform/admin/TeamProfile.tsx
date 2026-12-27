import { Alert, Button, Stack } from '@mui/material';
import { useQueryClient } from '@tanstack/react-query';

import {
  TeamCreatePanel,
  MemberManagementPanel,
  CapabilityManagementPanel,
  ReputationManagementPanel,
} from '../TeamMatchManagementPanels';
import type {
  Team,
  TeamCapability,
  TeamMember,
  TeamReputationEvent,
  PackageInstance,
  ProjectWorkspace,
  ServiceCategory,
  ServiceModule,
} from '../types';
import { useTeamMatchActions } from '../useTeamMatchActions';
import { useTeamMatchUiState } from '../useTeamMatchUiState';

import { useRecords } from './data';
import { useAdminPath } from './Records';
import { TeamDecision } from './TeamMatches';
import { Facts, More, Section, Load, human } from './UI';

function useManager(id?: string) {
  const forms = useTeamMatchUiState();
  const { router, path } = useAdminPath();
  const actions = useTeamMatchActions({
    ...forms,
    selectedTeamId: id,
    setSelectedTeamId: key =>
      router.replace(path + '?view=profile&team=' + encodeURIComponent(key)),
  });
  return { forms, actions };
}
export function CreateTeam() {
  const { forms, actions } = useManager();
  return (
    <>
      {actions.actionError && (
        <Alert severity="error">Unable to create this team. Check the details and try again.</Alert>
      )}
      <TeamCreatePanel
        form={forms.teamForm}
        isSaving={actions.createTeam.isPending}
        onSubmit={forms.teamForm.handleSubmit(() => actions.createTeam.mutate())}
      />
    </>
  );
}
export function AdminTeamProfile({
  team,
  plan,
}: {
  team: Team;
  plan: PackageInstance | undefined;
}) {
  const { get, replace } = useAdminPath();
  const { forms, actions } = useManager(team.id);
  const client = useQueryClient();
  const task = ['members', 'capabilities', 'reputation'].includes(get('task')) ? get('task') : '';
  const root = '/teams/' + encodeURIComponent(team.id);
  const caps = useRecords<TeamCapability[]>(
    'admin-capabilities:' + team.id,
    root + '/capabilities'
  );
  const members = useRecords<TeamMember[]>('admin-members:' + team.id, root + '/members');
  const reviews = useRecords<TeamReputationEvent[]>(
    'admin-reputation:' + team.id,
    '/commerce' + root + '/reputation'
  );
  const categories = useRecords<ServiceCategory[]>('catalog-categories', '/catalog/categories');
  const modules = useRecords<ServiceModule[]>('catalog-modules', '/catalog/modules');
  const workspaces = useRecords<ProjectWorkspace[]>('workspaces', '/workspaces');
  const saved = (key: string) => {
    client.invalidateQueries({ queryKey: ['admin-' + key + ':' + team.id] });
    replace({ task: '' });
  };
  const show = (key: string, label: string) => (
    <Button variant="outlined" onClick={() => replace({ task: key })}>
      {label}
    </Button>
  );
  return (
    <Load
      sources={{ capabilities: caps, members, reviews, categories, services: modules, workspaces }}
    >
      {plan && <TeamDecision team={team} plan={plan} />}
      <Facts
        items={{
          Verification: team.verificationStatus,
          Description: team.description || team.headline,
          Timezone: team.timezone,
          'Project size': team.typicalProjectSize,
          Specialties: team.capabilitiesSummary,
        }}
      />
      {actions.actionError && (
        <Alert severity="error">
          We could not save this change. Check the details and permissions.
        </Alert>
      )}
      <Section title="Capabilities" action={!task && show('capabilities', 'Add capability')}>
        {task === 'capabilities' && (
          <CapabilityManagementPanel
            categories={categories.data || []}
            modules={modules.data || []}
            form={forms.capabilityForm}
            isSaving={actions.createCapability.isPending}
            onSubmit={forms.capabilityForm.handleSubmit(() =>
              actions.createCapability.mutate(undefined, { onSuccess: () => saved('capabilities') })
            )}
          />
        )}
        {task === 'capabilities' && show('', 'Cancel')}
        {caps.data?.map(c => (
          <More key={c.id} title={c.serviceModule?.name || c.serviceCategory.name}>
            <Facts
              items={{ Category: c.serviceCategory.name, Notes: c.notes, Evidence: c.evidenceUrl }}
            />
          </More>
        ))}
        {caps.data && !caps.data.length && 'No capabilities recorded.'}
      </Section>
      <Section title="Members" action={!task && show('members', 'Add member')}>
        {task === 'members' && (
          <>
            <MemberManagementPanel
              form={forms.memberForm}
              isSaving={actions.addMember.isPending}
              onSubmit={forms.memberForm.handleSubmit(() =>
                actions.addMember.mutate(undefined, { onSuccess: () => saved('members') })
              )}
            />
            {show('', 'Cancel')}
          </>
        )}
        {members.data?.map(m => (
          <Stack
            direction={{ sm: 'row' }}
            justifyContent="space-between"
            key={m.id}
            sx={{ py: 1.5, borderTop: 1, borderColor: 'divider' }}
          >
            <strong>{m.displayName || m.user.email || 'Team member'}</strong>
            {human(m.role) + (m.active ? '' : ' · Inactive')}
          </Stack>
        ))}
        {members.data && !members.data.length && 'No members listed.'}
      </Section>
      <Section title="Workspace reviews" action={!task && show('reputation', 'Add review')}>
        {task === 'reputation' && (
          <>
            <ReputationManagementPanel
              workspaces={workspaces.data || []}
              form={forms.reputationForm}
              isSaving={actions.addReputation.isPending}
              onSubmit={forms.reputationForm.handleSubmit(() =>
                actions.addReputation.mutate(undefined, { onSuccess: () => saved('reputation') })
              )}
            />
            {show('', 'Cancel')}
          </>
        )}
        {reviews.data?.map(r => (
          <More key={r.id} title={r.rating + '/5 · ' + human(r.eventType)}>
            <Facts items={{ Workspace: r.workspace?.name, Verified: r.verified, Notes: r.notes }} />
          </More>
        ))}
        {reviews.data && !reviews.data.length && 'No reviews recorded.'}
      </Section>
    </Load>
  );
}
