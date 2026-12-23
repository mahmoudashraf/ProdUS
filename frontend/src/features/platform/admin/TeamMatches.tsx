import { Alert, Button, Stack } from '@mui/material';
import { IconUsers, IconListCheck, IconBriefcase } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { postJson } from '../api';
import type { TeamRecommendation, TeamShortlist, PackageInstance, Team } from '../types';

import { useRecords } from './data';
import { Records, useAdminPath } from './Records';
import { More, Row, Load, Note, Next } from './UI';

function useList(id: string) {
  return useRecords<TeamShortlist[]>(
    'admin-shortlist:' + id,
    '/shortlists?packageId=' + encodeURIComponent(id)
  );
}
function useMatches(id: string) {
  return useRecords<TeamRecommendation[]>(
    'admin-matches:' + id,
    '/packages/' + encodeURIComponent(id) + '/team-recommendations'
  );
}
export function AdminMatches({ plan }: { plan: PackageInstance }) {
  const { view, href } = useAdminPath();
  const matches = useMatches(plan.id);
  const list = useList(plan.id);
  const shortlist = view === 'shortlist';
  const active = list.data?.filter(i => i.status !== 'ARCHIVED') || [];
  const profile = (id: string) =>
    href({ view: 'profile', team: id, origin: shortlist ? 'shortlist' : 'matches' });
  const ranked = matches.data || [];
  const rows = shortlist
    ? active.map(r => ({
        id: r.id,
        title: r.team.name,
        sub: r.notes,
        status: r.status,
        icon: <IconUsers />,
        href: profile(r.team.id),
      }))
    : ranked.map(r => ({
        id: r.team.id,
        title: r.team.name,
        sub: r.reasons.join(' · '),
        status: active.find(i => i.team.id === r.team.id)?.status || r.team.verificationStatus,
        group: r.team.verificationStatus,
        meta: Math.round(r.score * 100) + '% match',
        icon: <IconUsers />,
        href: profile(r.team.id),
      }));
  return (
    <Load sources={{ matches, shortlist: list }}>
      <Note
        title={shortlist ? 'Teams under consideration' : 'Recommended for this work plan'}
        tone="neutral"
        action={
          <Next
            href={href({
              view: shortlist ? 'matches' : 'shortlist',
              page: '',
              q: '',
              filter: '',
              team: '',
            })}
          >
            {shortlist
              ? 'Compare teams'
              : 'Shortlist (' + active.filter(item => item.status !== 'COMPARED').length + ')'}
          </Next>
        }
      >
        Shortlisting does not assign a team or grant access.
      </Note>
      <Records
        title={shortlist ? 'Shortlisted and compared' : 'Team matches'}
        filterLabel={shortlist ? 'Status' : 'Verification'}
        rows={rows}
        empty={
          shortlist
            ? 'No teams have been shortlisted or compared yet.'
            : 'No team recommendations were returned.'
        }
      />
      <Row
        href={'/packages?planId=' + encodeURIComponent(plan.id) + '&view=team'}
        title="Review service plan"
        icon={<IconBriefcase />}
      />
      <Row href="?view=plans" title="Choose another plan" icon={<IconListCheck />} />
    </Load>
  );
}
export function TeamDecision({ plan, team }: { plan: PackageInstance; team: Team }) {
  const list = useList(plan.id),
    matches = useMatches(plan.id);
  const client = useQueryClient();
  const current = list.data?.find(i => i.team.id === team.id && i.status !== 'ARCHIVED');
  const match = matches.data?.find(i => i.team.id === team.id);
  const mutation = useMutation({
    mutationFn: (status: 'ACTIVE' | 'COMPARED') =>
      postJson<TeamShortlist, object>('/shortlists', {
        packageInstanceId: plan.id,
        teamId: team.id,
        status,
        notes:
          status === 'ACTIVE'
            ? 'Shortlisted for owner review and proposal follow-up.'
            : 'Compared with the work plan.',
      }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['admin-shortlist:' + plan.id] }),
        client.invalidateQueries({ queryKey: ['shortlists', plan.id] }),
      ]),
  });
  return (
    <Load sources={{ matches, shortlist: list }}>
      <Note title={plan.name} tone="neutral">
        {match ? match.reasons.join(' · ') : 'No recommendation recorded for this plan.'}
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          gap={1.5}
          alignItems={{ sm: 'center' }}
          sx={{ mt: 1.5 }}
        >
          {current && <strong>{current.status}</strong>}
          {match && list.data && !list.error && (!current || current.status === 'COMPARED') && (
            <>
              <Button
                disabled={mutation.isPending}
                variant="contained"
                onClick={() => mutation.mutate('ACTIVE')}
              >
                Shortlist team
              </Button>
              {!current && (
                <Button
                  disabled={mutation.isPending}
                  variant="outlined"
                  onClick={() => mutation.mutate('COMPARED')}
                >
                  Mark compared
                </Button>
              )}
            </>
          )}
        </Stack>
        {mutation.error && (
          <Alert severity="error">
            Could not update the shortlist. Check your access to this plan.
          </Alert>
        )}
      </Note>
      <More title="What changes?">
        This records the team against this plan only. No assignment or workspace access changes.
      </More>
    </Load>
  );
}
