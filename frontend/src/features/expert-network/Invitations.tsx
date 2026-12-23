'use client';
import { Alert, Button, Stack, Typography } from '@mui/material';
import { IconBuildingCommunity, IconSend } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import useAuth from '@/hooks/useAuth';

import { getJson } from '../platform/api';
import { formatLabel } from '../platform/PlatformComponents';
import type { TeamInvitation } from '../platform/types';

import { networkApi } from './api';
import { Section, Empty, Note, Row, State, root } from './NetworkUI';

export function Invitations() {
  const { user } = useAuth();
  const client = useQueryClient();
  const list = useQuery({
    queryKey: ['network', 'my-invitations', user?.id],
    queryFn: () => getJson<TeamInvitation[]>('/teams/invitations/mine'),
    retry: false,
  });
  const respond = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'ACCEPTED' | 'DECLINED' }) =>
      networkApi.reviewInvitation(id, { status }),
    retry: false,
    onSuccess: async () => {
      await Promise.all(
        [['network'], ['teams'], ['team-invitations'], ['teams-mine']].map(queryKey =>
          client.invalidateQueries({ queryKey })
        )
      );
    },
  });
  const sorted = [...(list.data || [])].sort(
    (a, b) => Number(b.status === 'PENDING') - Number(a.status === 'PENDING')
  );
  return (
    <>
      <Section title="Invitations">
        <State query={list} label="invitations">
          {sorted.map(i => (
            <Stack gap={1.5} key={i.id} sx={{ borderTop: 1, borderColor: 'divider', py: 2 }}>
              <Typography variant="h4">{i.team?.name || 'Team invitation'}</Typography>
              <Note title={formatLabel(i.role) + (i.invitedBy ? ' · ' + i.invitedBy.email : '')}>
                {i.message}
              </Note>
              {i.status === 'PENDING' ? (
                <Stack direction="row" gap={1} flexWrap="wrap">
                  <Button
                    variant="contained"
                    disabled={respond.isPending}
                    onClick={() => respond.mutate({ id: i.id, status: 'ACCEPTED' })}
                  >
                    Accept invitation
                  </Button>
                  <Button
                    disabled={respond.isPending}
                    onClick={() => respond.mutate({ id: i.id, status: 'DECLINED' })}
                  >
                    Decline
                  </Button>
                </Stack>
              ) : (
                <Typography>{formatLabel(i.status)}</Typography>
              )}
              {respond.isError && respond.variables.id === i.id && (
                <Alert severity="warning">
                  Response not confirmed. Check your invitation and try again.
                </Alert>
              )}
            </Stack>
          ))}
          {!sorted.length && <Empty>No invitations yet.</Empty>}
        </State>
      </Section>
      <Section title="Applications">
        <Row title="My membership requests" href={root + '/join-requests'} icon={<IconSend />} />
        <Row
          title="Find teams"
          href={root + '/directory?show=TEAMS'}
          icon={<IconBuildingCommunity />}
        />
      </Section>
    </>
  );
}
