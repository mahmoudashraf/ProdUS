'use client';
import { Alert, Button, TextField, Stack, MenuItem } from '@mui/material';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';

import useAuth from '@/hooks/useAuth';

import type { ExpertProfile, Team } from '../platform/types';

import { networkApi } from './api';
import { manages } from './networkModel';
import { invitationForExpert, memberForExpert, joinRequestForTeam } from './networkPresentation';
import { root, State, Note } from './NetworkUI';
import { useTeams } from './useNetwork';

export function useProfileParent() {
  const back = useSearchParams()?.get('returnTo');
  if (back?.startsWith(root + '/') && !back.includes('\\'))
    return {
      parent: back,
      back: back.startsWith(root + '/join-requests')
        ? 'Membership request'
        : back.startsWith(root + '/search')
          ? 'Search'
          : back.startsWith(root + '/profile')
            ? 'My profile'
            : back.startsWith(root + '/formation')
              ? 'Team opening'
              : 'Network',
    };
  return { parent: root + '/directory', back: 'Network' };
}
export function Invite({ expert }: { expert: ExpertProfile }) {
  const { user } = useAuth();
  const teams = useTeams();
  const managed = teams.data?.filter(t => manages(t, user?.id, user?.role) && t.active) || [];
  const [key, set] = useState('');
  const selected = managed.find(t => t.id === key);
  if (!expert.user?.email || expert.user.id === user?.id) return null;
  return (
    <State query={teams} label="teams">
      {!!managed.length && (
        <Stack gap={2}>
          <TextField
            select
            label="Invite to a team"
            value={selected?.id || ''}
            onChange={e => set(e.target.value)}
          >
            {managed.map(t => (
              <MenuItem value={t.id} key={t.id}>
                {t.name}
              </MenuItem>
            ))}
          </TextField>
          {selected && <Invitation key={key} team={selected} expert={expert} />}
        </Stack>
      )}
    </State>
  );
}
function Invitation({ team, expert }: { team: Team; expert: ExpertProfile }) {
  const client = useQueryClient();
  const [message, set] = useState('');
  const invites = useQuery({
    queryKey: ['network', 'team-invitations', team.id],
    queryFn: () => networkApi.teamInvitations(team.id),
    retry: false,
  });
  const members = useQuery({
    queryKey: ['network', 'team-members', team.id],
    queryFn: () => networkApi.teamMembers(team.id),
    retry: false,
  });
  const invite = invitationForExpert(invites.data, expert);
  const pending = invite?.status === 'PENDING';
  const active = memberForExpert(members.data, expert);
  const save = useMutation({
    mutationFn: () =>
      pending && invite
        ? networkApi.reviewInvitation(invite.id, { status: 'CANCELLED' })
        : networkApi.inviteToTeam(team.id, {
            email: expert.user!.email,
            role: 'SPECIALIST',
            message: message.trim(),
          }),
    onSuccess: async () => {
      await Promise.all([invites.refetch(), members.refetch()]);
      void client.invalidateQueries({ queryKey: ['teams', team.id] });
    },
  });
  return (
    <State query={invites} label="invitations">
      <State query={members} label="members">
        {active ? (
          <Alert severity="success">Already a member of {team.name}.</Alert>
        ) : (
          <>
            {pending ? (
              <Note title="Invitation pending">{invite.message}</Note>
            ) : (
              <TextField
                label="Invitation note (optional)"
                value={message}
                onChange={e => set(e.target.value)}
              />
            )}
            <Button variant="outlined" disabled={save.isPending} onClick={() => save.mutate()}>
              {pending ? 'Cancel invitation' : 'Invite to ' + team.name}
            </Button>
          </>
        )}
        {save.isError && <Alert severity="warning">Invitation not updated.</Alert>}
        {save.data?.status === 'CANCELLED' && <Alert severity="info">Invitation cancelled.</Alert>}
      </State>
    </State>
  );
}
export function Join({ team }: { team: Team }) {
  const { user } = useAuth();
  const teams = useTeams();
  const [message, type] = useState('');
  const requests = useQuery({
    queryKey: ['network', 'join-requests', 'mine', user?.id],
    queryFn: networkApi.myJoinRequests,
    retry: false,
  });
  const request = joinRequestForTeam(requests.data, team.id);
  const pending = request?.status === 'PENDING';
  const member = teams.data?.some(t => t.id === team.id);
  const save = useMutation({
    mutationFn: () =>
      pending && request
        ? networkApi.reviewJoinRequest(request.id, { status: 'CANCELLED' })
        : networkApi.requestToJoinTeam(team.id, { message: message.trim() }),
    onSuccess: async () => {
      await requests.refetch();
    },
  });
  if (user?.role === 'PRODUCT_OWNER') return null;
  return (
    <State query={teams} label="membership">
      <State query={requests} label="your application">
        {member ? (
          <Alert severity="success">You belong to {team.name}.</Alert>
        ) : (
          <Stack gap={2}>
            {request && (
              <Note
                title={
                  pending
                    ? 'Application pending'
                    : 'Last application: ' + request.status.toLowerCase()
                }
              >
                {request.reviewNote || request.message}
              </Note>
            )}
            {!pending && (
              <TextField
                label="Introduction (optional)"
                value={message}
                multiline
                onChange={e => type(e.target.value)}
              />
            )}
            <Button
              disabled={save.isPending}
              variant="outlined"
              sx={{ alignSelf: 'start' }}
              onClick={() => save.mutate()}
            >
              {pending ? 'Withdraw request' : 'Request to join'}
            </Button>
            {save.isError && <Alert severity="warning">Application not updated.</Alert>}
          </Stack>
        )}
      </State>
    </State>
  );
}
