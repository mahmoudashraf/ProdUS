'use client';
import { Alert, Button, Stack, TextField } from '@mui/material';
import { IconBuildingCommunity, IconUser } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';

import useAuth from '@/hooks/useAuth';

import { formatLabel } from '../platform/PlatformComponents';
import type { TeamJoinRequest } from '../platform/types';

import { networkApi } from './api';
import { manages } from './networkModel';
import { displayName } from './networkPresentation';
import { Screen, State, Row, Empty, Section, Note, root } from './NetworkUI';
import { NoTeam, chooser } from './TeamHome';
import { useTeams } from './useNetwork';

const path = root + '/join-requests';
export function NetworkJoinRequestsPage() {
  const { user } = useAuth();
  const params = useSearchParams();
  const team = params?.get('team');
  const request = params?.get('request');
  const teams = useTeams();
  const selected = teams.data?.find(t => t.id === team);
  const lead = manages(selected, user?.id, user?.role);
  const received = useQuery({
    queryKey: ['network', 'team-join-requests', team, user?.id],
    queryFn: () => networkApi.teamJoinRequests(team!),
    enabled: !!team && lead,
    retry: false,
  });
  const sent = useQuery({
    queryKey: ['network', 'join-requests', 'mine', user?.id],
    queryFn: networkApi.myJoinRequests,
    enabled: !team,
    retry: false,
  });
  const list = team ? received : sent;
  const record = list.data?.find(i => i.id === request);
  const base = path + (team ? '?team=' + encodeURIComponent(team) : '');
  const back = request ? base : team ? root + '?team=' + team : chooser;
  const name = (i: TeamJoinRequest) =>
    team ? displayName(i.requester?.email) : i.team?.name || 'Team';
  return (
    <Screen
      title={request && record ? name(record) : selected?.name || 'Membership requests'}
      parent={back}
      back={request ? 'Membership requests' : selected?.name || 'My teams'}
    >
      <State query={teams} label="teams">
        {team && !lead ? (
          <NoTeam />
        ) : (
          <>
            {!team && !record && (
              <Section
                title={
                  teams.data?.some(t => manages(t, user?.id, user?.role))
                    ? 'Teams you manage'
                    : 'Membership'
                }
              >
                {teams.data
                  ?.filter(t => manages(t, user?.id, user?.role))
                  .map(t => (
                    <Row
                      icon={<IconBuildingCommunity />}
                      title={t.name}
                      key={t.id}
                      href={path + '?team=' + t.id + (request ? '&request=' + request : '')}
                    />
                  ))}
                <Row
                  title="Invitations and applications"
                  icon={<IconUser />}
                  href={chooser + '?view=requests'}
                />
              </Section>
            )}
            <State query={list} label="membership requests">
              {request ? (
                record ? (
                  <Decision key={record.id} row={record} received={!!team} />
                ) : (
                  <Empty>
                    {team
                      ? 'This request is no longer available.'
                      : 'Choose the receiving team to check an incoming request.'}
                  </Empty>
                )
              ) : (
                <Section title={team ? 'Requests to join' : 'Sent by you'}>
                  {[...(list.data || [])]
                    .sort((a, b) => Number(b.status === 'PENDING') - Number(a.status === 'PENDING'))
                    .map(r => (
                      <Row
                        key={r.id}
                        href={base + (team ? '&' : '?') + 'request=' + r.id}
                        title={name(r)}
                        hint={[formatLabel(r.status), r.reviewNote || r.message]
                          .filter(Boolean)
                          .join(' · ')}
                        icon={<IconUser />}
                      />
                    ))}
                  {!list.data?.length && <Empty>No membership requests.</Empty>}
                </Section>
              )}
            </State>
          </>
        )}
      </State>
    </Screen>
  );
}
function Decision({ row, received }: { row: TeamJoinRequest; received: boolean }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const [choice, choose] = useState<TeamJoinRequest['status']>();
  const [note, set] = useState('');
  const experts = useQuery({
    queryKey: ['network', 'experts'],
    queryFn: networkApi.experts,
    enabled: received,
  });
  const profile = experts.data?.find(e => e.user?.id === row.requester?.id);
  const review = useMutation({
    mutationFn: (status: TeamJoinRequest['status']) =>
      networkApi.reviewJoinRequest(row.id, { status, reviewNote: note.trim() }),
    retry: false,
    onSuccess: async () => {
      choose(undefined);
      await client.invalidateQueries({ queryKey: ['network'] });
      void client.invalidateQueries({ queryKey: ['teams'] });
    },
  });
  return (
    <Stack gap={2}>
      <Note title={row.team?.name || 'Team'}>{row.message || 'No note included.'}</Note>
      {profile && (
        <Button
          sx={{ alignSelf: 'start' }}
          component={Link}
          href={
            root +
            '/experts/' +
            profile.id +
            '?returnTo=' +
            encodeURIComponent(path + '?team=' + row.team?.id + '&request=' + row.id)
          }
        >
          View profile
        </Button>
      )}
      {row.status !== 'PENDING' ? (
        <Alert severity="info">
          {formatLabel(row.status)}
          {row.reviewNote ? ' · ' + row.reviewNote : ''}
        </Alert>
      ) : choice ? (
        <>
          <Alert severity="warning">
            {choice === 'APPROVED'
              ? 'Approve membership? Workspace access is managed separately.'
              : choice === 'CANCELLED'
                ? 'Withdraw your application?'
                : 'Decline this application?'}
          </Alert>
          <TextField
            label="Response note (optional)"
            value={note}
            onChange={e => set(e.target.value)}
          />
          <Stack direction="row" flexWrap="wrap" gap={1}>
            <Button
              variant="contained"
              disabled={review.isPending}
              onClick={() => review.mutate(choice)}
            >
              {choice === 'APPROVED'
                ? 'Approve membership'
                : choice === 'CANCELLED'
                  ? 'Confirm withdrawal'
                  : 'Confirm decline'}
            </Button>
            <Button disabled={review.isPending} onClick={() => choose(undefined)}>
              Go back
            </Button>
          </Stack>
        </>
      ) : (
        <Stack direction="row" gap={1} flexWrap="wrap">
          {received ? (
            <>
              <Button variant="contained" onClick={() => choose('APPROVED')}>
                Review approval
              </Button>
              <Button color="error" onClick={() => choose('DECLINED')}>
                Decline
              </Button>
            </>
          ) : user?.role === 'PRODUCT_OWNER' ? (
            <Alert severity="info">Awaiting the team’s decision.</Alert>
          ) : (
            <Button onClick={() => choose('CANCELLED')}>Withdraw request</Button>
          )}
        </Stack>
      )}
      {review.isError && (
        <Alert severity="warning">Decision not confirmed. Check the latest request.</Alert>
      )}
    </Stack>
  );
}
