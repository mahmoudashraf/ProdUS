import { Alert, Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import useAuth from '@/hooks/useAuth';
import { getJson, postJson, putJson } from '../api';
import type { Team, TeamMember, TeamInvitation } from '../types';
import { Heading, Identity, Person, Sheet, Tags } from './Network';
import { Caption, Trouble } from './Fields';
import { status, type Me } from './model';

const role = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replaceAll('_', ' ');
function useTeamInfo<T>(path: string, enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['expert-teams', user?.id, path],
    queryFn: () => getJson<T>('/teams/' + path),
    enabled: !!user && enabled,
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
}
function useInvite() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      status,
      email,
      role,
      message,
    }: {
      id: string;
      status?: 'ACCEPTED' | 'DECLINED' | 'CANCELLED';
      email?: string;
      role?: string;
      message?: string;
    }) =>
      status
        ? putJson<TeamInvitation, object>('/teams/invitations/' + id, { status })
        : postJson<TeamInvitation, object>('/teams/' + id + '/invitations', {
            email,
            role,
            message,
          }),
    retry: false,
    onSuccess: async () => {
      await Promise.all(
        ['expert-teams', 'my-teams', 'team-invitations', 'teams', 'talent'].map(key =>
          client.invalidateQueries({ queryKey: [key] })
        )
      );
    },
  });
}
function Roster({ team, lead, me }: { team: Team; lead: boolean; me: Me }) {
  const members = useTeamInfo<TeamMember[]>(team.id + '/members');
  const invitations = useTeamInfo<TeamInvitation[]>(team.id + '/invitations', lead);
  const offer = me.applications.find(c => c.id === team.id);
  const save = useInvite();
  return (
    <Sheet
      aside={
        lead ? (
          <>
            <Typography variant="h4">Invite a teammate</Typography>
            <Stack
              component="form"
              gap={1.5}
              onSubmit={e => {
                e.preventDefault();
                const form = e.currentTarget;
                const data = new FormData(form);
                save.mutate(
                  {
                    id: team.id,
                    email: String(data.get('email')),
                    role: String(data.get('role')),
                    message: String(data.get('message')),
                  },
                  { onSuccess: () => form.reset() }
                );
              }}
            >
              <TextField name="email" type="email" label="Teammate email" required />
              <TextField name="role" select label="Role" defaultValue="SPECIALIST">
                {['SPECIALIST', 'ADVISOR', 'QUALITY_REVIEWER', 'DELIVERY_MANAGER'].map(r => (
                  <MenuItem key={r} value={r}>
                    {role(r)}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                name="message"
                label="Invitation note"
                multiline
                minRows={2}
                inputProps={{ maxLength: 500 }}
              />
              <Button type="submit" disabled={save.isPending} variant="outlined">
                Send invitation
              </Button>
              <Caption>
                In-app invitation only. Joining the team does not grant product or repository
                access.
              </Caption>
              <Trouble error={save.error ?? invitations.error} />
              {invitations.data
                ?.filter(i => i.status === 'PENDING')
                .map(i => (
                  <Stack key={i.id}>
                    <Caption>{i.email} · Pending</Caption>
                    <Button
                      type="button"
                      color="error"
                      disabled={save.isPending}
                      onClick={() => save.mutate({ id: i.id, status: 'CANCELLED' })}
                    >
                      Cancel invitation
                    </Button>
                  </Stack>
                ))}
            </Stack>
          </>
        ) : (
          <>
            <Typography variant="h4">Your membership</Typography>
            <Caption>
              Team membership is separate from your own listing and delivery assignments.
            </Caption>
            <Button component={Link} href="/experts?view=apply">
              My professional profile
            </Button>
          </>
        )
      }
    >
      {offer ? (
        <>
          <Identity person={offer} verified={offer.state === 'VERIFIED'} />
          <Tags skills={offer.skills} />
          <Typography>
            {me.services
              .filter(s => offer.services.includes(s.id))
              .map(s => s.name)
              .join(' · ')}
          </Typography>
          <Caption>
            {offer.remaining} {offer.remaining === 1 ? 'opening' : 'openings'} · {offer.completed}{' '}
            accepted {offer.completed === 1 ? 'delivery' : 'deliveries'}
          </Caption>
        </>
      ) : (
        <Stack direction="row" gap={1.5}>
          <Person person={{ team: true, name: team.name, photo: team.profilePhotoUrl ?? null }} />
          <Typography variant="h3">{team.name}</Typography>
        </Stack>
      )}
      {lead && (
        <Button component={Link} href="/experts?view=apply" sx={{ alignSelf: 'start' }}>
          {offer ? 'Manage team offer · ' + status(offer.state) : 'Apply for a team listing'}
        </Button>
      )}
      <Typography variant="h4">Team members</Typography>
      <Trouble error={members.error} />
      {members.data
        ?.filter(m => m.active)
        .map(m => (
          <Stack
            key={m.id}
            direction="row"
            alignItems="center"
            gap={1.5}
            sx={{ borderTop: 1, borderColor: 'divider', pt: 1.5 }}
          >
            <Person size={36} person={{ name: m.user.email?.toUpperCase() || 'Member' }} />
            <Stack>
              <Typography fontWeight={600}>{m.user.email || 'Member'}</Typography>
              <Caption>{role(m.role)}</Caption>
            </Stack>
          </Stack>
        ))}
    </Sheet>
  );
}
export function Teams({ me }: { me: Me }) {
  const mine = useTeamInfo<Team[]>('mine');
  const inbox = useTeamInfo<TeamInvitation[]>('invitations/mine');
  const save = useInvite();
  const [id, set] = useState('');
  const selected = mine.data?.find(t => t.id === id) ?? mine.data?.[0];
  return (
    <>
      <Heading title="My teams" sub="Memberships, invitations and delivery leads" />
      <Trouble error={inbox.error ?? mine.error ?? save.error} />
      {inbox.data
        ?.filter(i => i.status === 'PENDING')
        .map(i => (
          <Alert key={i.id} severity="info">
            <Typography fontWeight={600}>
              {i.team?.name} · {role(i.role)}
            </Typography>
            <Typography>{i.message}</Typography>
            <Button
              disabled={save.isPending}
              onClick={() => save.mutate({ id: i.id, status: 'ACCEPTED' })}
            >
              Accept invitation
            </Button>
            <Button
              disabled={save.isPending}
              onClick={() => save.mutate({ id: i.id, status: 'DECLINED' })}
            >
              Decline
            </Button>
          </Alert>
        ))}
      {(mine.data?.length ?? 0) > 1 && (
        <TextField
          select
          label="Team"
          value={selected?.id ?? ''}
          onChange={e => set(e.target.value)}
        >
          {mine.data!.map(t => (
            <MenuItem key={t.id} value={t.id}>
              {t.name}
            </MenuItem>
          ))}
        </TextField>
      )}
      {selected ? (
        <Roster
          key={selected.id}
          me={me}
          team={selected}
          lead={me.teams.some(t => t.id === selected.id)}
        />
      ) : (
        mine.data &&
        inbox.data &&
        !inbox.data.some(i => i.status === 'PENDING') && (
          <Sheet>
            <Typography variant="h3">No team memberships yet</Typography>
            <Caption>A verified lead can create a team listing. Invitations appear here.</Caption>
            <Button href="/experts?view=apply">Open expert profile</Button>
          </Sheet>
        )
      )}
    </>
  );
}
