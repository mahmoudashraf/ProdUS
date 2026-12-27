import {
  Alert,
  Box,
  Button,
  MenuItem,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { IconBook2, IconUsersPlus } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';

import useAuth from '@/hooks/useAuth';

import { getJson, postJson, putJson } from '../api';
import ProfileHeroPanel from '../ProfileHeroPanel';
import type { Team, TeamMember, TeamInvitation } from '../types';

import { OfferCoverage, CoverageGaps } from './Coverage';
import { Caption, Trouble } from './Fields';
import { displayDate, status, type Me } from './model';
import { Heading, Jump, Person, Sheet, Tags } from './Network';
import { invitationText, releaseCheck } from './releaseChecks';
import { NewTeam, Roles } from './Roles';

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
  const check = releaseCheck(useSearchParams()?.get('check'));
  const members = useTeamInfo<TeamMember[]>(team.id + '/members');
  const invitations = useTeamInfo<TeamInvitation[]>(team.id + '/invitations', lead);
  const offer = me.applications.find(c => c.id === team.id);
  const save = useInvite();
  const [message, setMessage] = useState(() => (check ? invitationText(check) : ''));
  return (
    <>
      <ProfileHeroPanel
        team
        title={team.name}
        subtitle={offer?.headline || team.headline}
        avatarUrl={offer?.photo || team.profilePhotoUrl}
        coverUrl="/assets/images/profile/img-profile-bg.png"
        status={offer ? status(offer.state) : undefined}
        statusColor={offer?.state === 'VERIFIED' ? 'success' : 'default'}
        action={
          lead && (
            <Button
              component={Link}
              href={
                offer
                  ? '/experts?view=apply&edit=' + offer.id
                  : '/experts?view=apply&new=team&team=' + team.id
              }
              variant="outlined"
            >
              {offer ? 'Manage team offer' : 'Apply for a team listing'}
            </Button>
          )
        }
      />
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
                      message,
                    },
                    {
                      onSuccess: () => {
                        setMessage('');
                        form.reset();
                      },
                    }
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
                  value={message}
                  onChange={e => setMessage(e.target.value)}
                  name="message"
                  label="Invitation note"
                  multiline
                  minRows={2}
                  inputProps={{ maxLength: 500 }}
                />
                <Button type="submit" disabled={save.isPending} variant="contained">
                  Send invitation
                </Button>
                <Caption>
                  In-app only, for existing accounts. Invitations expire after 14 days. Joining does
                  not grant access to products or repositories.
                </Caption>
                <Trouble error={save.error ?? invitations.error} />
                {invitations.data
                  ?.filter(i => i.status === 'PENDING')
                  .map(i => (
                    <Stack key={i.id}>
                      <Caption>
                        {i.email} · Pending{' '}
                        {i.expiresAt && 'until ' + displayDate(i.expiresAt.slice(0, 10))}
                      </Caption>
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
              {me.enrolled && <OfferCoverage team={team.id} me={me} />}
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
        {offer && (
          <>
            <Typography variant="h4">What we deliver</Typography>
            {lead && offer.state === 'VERIFIED' && <CoverageGaps team={team.id} />}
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
        )}
        <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
          <Typography variant="h3" flex={1}>
            Team members
          </Typography>
          {lead && (
            <Button
              variant="contained"
              component={Link}
              href={'/experts?view=teams&tab=roles&new=role&team=' + team.id}
              startIcon={<IconUsersPlus size={17} />}
            >
              Open a role
            </Button>
          )}
        </Stack>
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
              <Person size={36} person={{ name: m.displayName || 'Member' }} />
              <Stack minWidth={0}>
                <Typography fontWeight={600}>{m.displayName || 'Team member'}</Typography>
                <Caption>
                  {m.responsibility || role(m.role)}
                  {m.rosterOnly && ' · Roster only'}
                </Caption>
              </Stack>
            </Stack>
          ))}
        <Jump
          href="/experts?view=knowledge"
          label="Release checks"
          detail="User journeys, performance and recovery"
          leading={<IconBook2 size={20} />}
        />
      </Sheet>
    </>
  );
}
export function Teams({ me }: { me: Me }) {
  const mine = useTeamInfo<Team[]>('mine');
  const inbox = useTeamInfo<TeamInvitation[]>('invitations/mine');
  const save = useInvite();
  const params = useSearchParams();
  const [id, set] = useState(
    params?.get('team') ?? (releaseCheck(params?.get('check')) ? me.teams[0]?.id : undefined)
  );
  const selected = mine.data?.find(t => t.id === id) ?? mine.data?.[0];
  const person = me.applications.find(a => !a.team);
  const canApply = person?.state === 'VERIFIED' && me.enrolled;
  const roles = params?.get('tab') === 'roles';
  if (canApply && params?.get('new') === 'private') return <NewTeam />;
  return (
    <>
      <Heading
        title={roles ? 'Open roles' : 'My teams'}
        action={
          canApply && (
            <Button
              component={Link}
              href="/experts?view=teams&new=private"
              startIcon={<IconUsersPlus size={18} />}
              variant={selected ? 'outlined' : 'contained'}
            >
              Start a team
            </Button>
          )
        }
      />
      <Tabs
        value={roles ? 'roles' : 'mine'}
        aria-label="Team views"
        variant="fullWidth"
        sx={{ maxWidth: 440, width: '100%', borderBottom: 1, borderColor: 'divider' }}
      >
        <Tab value="mine" label="My teams" component={Link} href="/experts?view=teams" />
        <Tab
          value="roles"
          label="Open roles"
          component={Link}
          href="/experts?view=teams&tab=roles"
        />
      </Tabs>
      {roles ? (
        <Roles me={me} />
      ) : (
        <>
          <Trouble error={inbox.error ?? mine.error ?? save.error} />
          {inbox.data
            ?.filter(i => i.status === 'PENDING')
            .map(i => (
              <Alert key={i.id} severity="info">
                <Typography fontWeight={600}>
                  {i.team?.name} · {role(i.role)}
                </Typography>
                <Typography>{i.message}</Typography>
                {i.expiresAt && (
                  <Caption>
                    Expires {displayDate(i.expiresAt.slice(0, 10))} · Team roster only
                  </Caption>
                )}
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
              <Sheet
                aside={
                  <Jump
                    href="/experts?view=knowledge"
                    label="Pick a release check"
                    leading={<IconBook2 size={20} />}
                    detail="Share a concrete task with a future teammate."
                  />
                }
              >
                <Stack direction="row" alignItems="center" gap={2}>
                  <Box
                    component="img"
                    src="/assets/images/profile/profile-back-10.png"
                    alt=""
                    sx={{
                      width: { xs: 62, sm: 90 },
                      height: { xs: 62, sm: 90 },
                      objectFit: 'cover',
                      borderRadius: 1,
                    }}
                  />
                  <Typography variant="h3">No team memberships yet</Typography>
                </Stack>
                <Typography>Invitations from other leads will appear here.</Typography>
                <Button
                  component={Link}
                  href="/experts?view=teams&tab=roles"
                  sx={{ alignSelf: 'start' }}
                  variant="outlined"
                >
                  Find a team
                </Button>
                {!canApply &&
                  (person?.state === 'SUBMITTED' ? (
                    <Caption>
                      Your application is under review. Once verified, you can start a team.
                    </Caption>
                  ) : (
                    <Button component={Link} href="/experts?view=apply" sx={{ alignSelf: 'start' }}>
                      Review my expert profile
                    </Button>
                  ))}
              </Sheet>
            )
          )}
        </>
      )}
    </>
  );
}
