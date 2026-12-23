'use client';
import { Button } from '@mui/material';
import {
  IconBuildingCommunity,
  IconCalendar,
  IconMail,
  IconUser,
  IconUserPlus,
} from '@tabler/icons-react';
import Link from 'next/link';
import { redirect, useSearchParams } from 'next/navigation';

import useAuth from '@/hooks/useAuth';

import TeamProfilesPage from '../platform/TeamProfilesPage';

import { Invitations } from './Invitations';
import { manages } from './networkModel';
import { Screen, Row, Section, State, root } from './NetworkUI';
import { chooser, NoTeam } from './TeamHome';
import { useTeams } from './useNetwork';

export function NetworkTeamProfilePage() {
  const params = useSearchParams();
  const { user } = useAuth();
  const teams = useTeams();
  const id = params?.get('team');
  const view = params?.get('view');
  const team = teams.data?.find(t => t.id === id);
  const create = !id && view === 'profile' && params?.get('new') === 'yes';
  const canCreate = ['ADMIN', 'TEAM_MANAGER', 'SPECIALIST'].includes(user?.role || '');
  if ((id && !team) || teams.isError)
    return (
      <Screen title="My teams">
        <State query={teams} label="teams">
          <NoTeam />
        </State>
      </Screen>
    );
  if (view === 'expert') redirect(root + '/profile');
  if (view === 'requests')
    return (
      <Screen title="Invitations and applications" parent={chooser} back="My teams">
        <Invitations />
      </Screen>
    );
  if ((team && ['team', 'profile'].includes(view || '')) || (create && canCreate)) {
    const title = create
      ? 'Create team'
      : view === 'team'
        ? 'Members and invitations'
        : 'Team profile';
    return (
      <Screen
        wide
        title={title}
        parent={team ? root + '?team=' + team.id : chooser}
        back={team ? team.name : 'My teams'}
      >
        <TeamProfilesPage
          key={[id, view, create].join(':')}
          network
          teamId={team?.id}
          create={create && canCreate}
        />
      </Screen>
    );
  }
  return (
    <Screen
      title="My teams"
      action={
        canCreate && (
          <Button component={Link} href={chooser + '?view=profile&new=yes'}>
            Create team
          </Button>
        )
      }
    >
      <Section title="Choose where to work">
        <Row
          href={root}
          title="Independent"
          icon={<IconUser />}
          hint="Personal requests and assignments"
        />
        <State query={teams} label="teams">
          {teams.data?.map(t => (
            <Row
              key={t.id}
              href={root + '?team=' + t.id}
              title={t.name}
              icon={<IconBuildingCommunity />}
              hint={manages(t, user?.id, user?.role) ? 'Team lead' : 'Member'}
            />
          ))}
        </State>
      </Section>
      <Section title="Membership">
        <Row
          icon={<IconMail />}
          title="Invitations and applications"
          href={chooser + '?view=requests'}
        />
        <Row icon={<IconUserPlus />} title="Membership requests" href={root + '/join-requests'} />
        <Row icon={<IconCalendar />} title="Trial collaborations" href={root + '/trials'} />
      </Section>
    </Screen>
  );
}
