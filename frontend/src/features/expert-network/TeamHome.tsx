'use client';
import { Alert, Button, Stack, Typography } from '@mui/material';
import {
  IconBuildingCommunity,
  IconCalendar,
  IconClipboardCheck,
  IconHash,
  IconSpeakerphone,
  IconUser,
  IconUsers,
  IconUserPlus,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import useAuth from '@/hooks/useAuth';

import { getJson } from '../platform/api';
import { formatLabel } from '../platform/PlatformComponents';
import type { Team, SupportRequest, QuoteProposal } from '../platform/types';

import { networkApi } from './api';
import { manages } from './networkModel';
import { displayName } from './networkPresentation';
import { Screen, Empty, Section, Row, Next, Focus, State, root, Split } from './NetworkUI';
import { TeamTask } from './TeamTask';
import { useTeams } from './useNetwork';

export const chooser = root + '/team-profile';
export function NoTeam() {
  return (
    <Alert
      severity="warning"
      action={
        <Button color="inherit" component={Link} href={chooser}>
          My teams
        </Button>
      }
    >
      This team is unavailable or your membership changed.
    </Alert>
  );
}

export function TeamHome({ id }: { id: string }) {
  const teams = useTeams();
  const params = useSearchParams();
  const support = params?.get('support');
  const proposal = params?.get('proposal');
  const queue = params?.get('list');
  const kind = support ? 'support' : proposal ? 'proposal' : queue;
  const selected = teams.data?.find(t => t.id === id);
  if (!selected || teams.isError)
    return (
      <Screen title="Team" parent={chooser} back="My teams">
        <State query={teams} label="your teams">
          <NoTeam />
        </State>
      </Screen>
    );
  if (kind === 'support' || kind === 'proposal')
    return (
      <TeamTask
        key={support || proposal}
        team={selected}
        kind={kind}
        fromList={queue === kind}
        id={support || proposal || ''}
      />
    );
  return <SelectedTeam team={selected} />;
}
function SelectedTeam({ team }: { team: Team }) {
  const { user } = useAuth();
  const manager = manages(team, user?.id, user?.role);
  const { id } = team;
  const link = chooser + '?team=' + id;
  const requests = root + '/join-requests?team=' + id;
  const received = useQuery({
    queryKey: ['network', 'team-join-requests', id, user?.id],
    queryFn: () => networkApi.teamJoinRequests(id),
    enabled: manager,
    retry: false,
  });
  const pending = received.data?.filter(r => r.status === 'PENDING') || [];
  const first = pending[0];
  return (
    <Screen
      title={team.name}
      parent={chooser}
      back="My teams"
      wide
      action={<Typography color="text.secondary">{manager ? 'Team lead' : 'Member'}</Typography>}
    >
      <Split
        aside={
          <Section title="Team">
            <Row
              title={manager ? 'Edit team profile' : 'Team profile'}
              hint={team.headline}
              href={link + '&view=profile'}
              icon={<IconBuildingCommunity />}
            />
            <Row
              title={manager ? 'Members and invitations' : 'Members'}
              href={link + '&view=team'}
              icon={<IconUsers />}
            />
            {manager && (
              <Row
                title="Membership requests"
                hint={pending.length ? pending.length + ' waiting' : 'Requests and decisions'}
                href={requests}
                icon={<IconUserPlus />}
              />
            )}
            <Row
              title="Team openings"
              href={root + '/formation?team=' + id}
              icon={<IconSpeakerphone />}
            />
            <Row title="Channels" href={root + '/channels'} icon={<IconHash />} />
          </Section>
        }
      >
        {manager && (
          <State query={received} label="membership requests">
            {first ? (
              <Focus
                tone="warning"
                kicker="Decision needed"
                title={displayName(first.requester?.email) + ' wants to join ' + team.name}
              >
                <Typography>{first.message}</Typography>
                <Next href={requests + '&request=' + first.id}>Review request</Next>
              </Focus>
            ) : (
              <Empty>No pending membership requests.</Empty>
            )}
          </State>
        )}
        <TeamWork team={team} />
      </Split>
    </Screen>
  );
}
function TeamWork({ team }: { team: Team }) {
  const { user } = useAuth();
  const options = { retry: false };
  const support = useQuery({
    ...options,
    queryKey: ['network', 'support', user?.id],
    queryFn: () => getJson<SupportRequest[]>('/commerce/support-requests'),
  });
  const proposals = useQuery({
    ...options,
    queryKey: ['network', 'proposals', user?.id],
    queryFn: () => getJson<QuoteProposal[]>('/commerce/proposals'),
  });
  const link = '/dashboard?team=' + team.id + '&view=';
  const detail = root + '?team=' + team.id;
  const allSupport = support.data?.filter(s => s.team?.id === team.id) || [];
  const items = allSupport.filter(s => !['CANCELLED', 'RESOLVED'].includes(s.status));
  const offers = proposals.data?.filter(p => p.team?.id === team.id) || [];
  return (
    <Stack spacing={2}>
      <Section title="Team work">
        <State query={support} label="support requests">
          {items.slice(0, 3).map(i => (
            <Row
              key={i.id}
              href={detail + '&support=' + i.id}
              icon={<IconClipboardCheck />}
              title={i.title}
              hint={[i.workspace?.name, formatLabel(i.status)].filter(Boolean).join(' · ')}
            />
          ))}
        </State>
        <State query={proposals} label="team proposals">
          {offers.slice(0, 3).map(p => (
            <Row
              key={p.id}
              title={p.title}
              href={detail + '&proposal=' + p.id}
              icon={<IconClipboardCheck />}
              hint={formatLabel(p.status)}
            />
          ))}
        </State>
        {!items.length && !offers.length && support.isSuccess && proposals.isSuccess && (
          <Empty>No open support requests or proposals for this team.</Empty>
        )}
        {support.isSuccess && allSupport.length > Math.min(items.length, 3) ? (
          <Row
            title="All support requests"
            href={detail + '&list=support'}
            icon={<IconClipboardCheck />}
          />
        ) : null}
        {offers.length > 3 && (
          <Row
            title="All proposals"
            href={detail + '&list=proposal'}
            icon={<IconClipboardCheck />}
          />
        )}
        <Row
          title="Trial collaborations"
          icon={<IconCalendar />}
          href={root + '/trials?team=' + team.id}
        />
        <Row title="Team capabilities and history" icon={<IconUsers />} href={link + 'team'} />
      </Section>
      <Row
        title="My assignments"
        hint="Your work across workspaces"
        href={root + '/work'}
        icon={<IconUser />}
      />
    </Stack>
  );
}
