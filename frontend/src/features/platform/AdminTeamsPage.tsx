'use client';

import {
  IconUsers,
  IconListCheck,
  IconBriefcase,
  IconFolder,
  IconWorld,
} from '@tabler/icons-react';

import { useRecords } from './admin/data';
import { adminLink, useAdminPath, Records } from './admin/Records';
import { AdminMatches } from './admin/TeamMatches';
import { AdminTeamProfile, CreateTeam } from './admin/TeamProfile';
import { Heading, Load, Missing, Next, Row, More } from './admin/UI';
import { PROJECT_START_PLAN_HREF } from './projectStartPlanLinks';
import type { Team, PackageInstance } from './types';

export default function AdminTeamsPage() {
  const { get, view, href, path } = useAdminPath();
  const teams = useRecords<Team[]>('teams', '/teams');
  const plans = useRecords<PackageInstance[]>('packages', '/packages');
  const planId = get('planId'),
    teamId = get('team');
  const team = teams.data?.find(t => t.id === teamId);
  const plan = plans.data?.find(p => p.id === planId);
  const choose = view === 'plans' || (!planId && ['shortlist', 'matches'].includes(view));
  const matching = !!planId && (view !== 'profile' || !teamId);
  const fromPlan = get('from') === 'plan';
  const shortlist = view === 'shortlist';
  const previous = planId ? (get('origin') === 'shortlist' ? 'shortlist' : 'matches') : '';
  const parent = href({ view: previous, team: '', task: '', origin: '' });
  const profile = view === 'profile' && teamId;
  const newTeam = view === 'new';
  const title = choose
    ? 'Choose a work plan'
    : profile
      ? team?.name || 'Team profile'
      : matching
        ? shortlist
          ? 'Team shortlist'
          : 'Compare teams'
        : newTeam
          ? 'New team'
          : 'Teams';
  const planSearch = {
    filter: get('planFilter'),
    page: get('planPage'),
    q: get('planQuery'),
  };
  const back = profile
    ? parent
    : matching
      ? fromPlan
        ? adminLink('/dashboard', { view: 'pipeline', record: planId, ...planSearch })
        : href({
            view: 'plans',
            planId: '',
            team: '',
            ...planSearch,
            planFilter: '',
            planPage: '',
            planQuery: '',
          })
      : choose || newTeam
        ? path
        : '/dashboard';
  const label = profile
    ? planId
      ? previous === 'shortlist'
        ? 'Team shortlist'
        : 'Compare teams'
      : 'Teams'
    : matching
      ? fromPlan
        ? 'Work plan'
        : 'Work plans'
      : choose || newTeam
        ? 'Teams'
        : 'Overview';
  return (
    <Load sources={{ teams, plans }}>
      <Heading
        title={title}
        back={back}
        label={label}
        sub={matching ? plan?.name : undefined}
        action={
          !profile && !newTeam && !choose && !matching ? (
            <Next href={path + '?view=new'}>Create team</Next>
          ) : null
        }
      />
      {newTeam ? (
        <CreateTeam />
      ) : profile ? (
        team ? (
          <AdminTeamProfile team={team} key={team.id} plan={plan} />
        ) : (
          !teams.isLoading && <Missing />
        )
      ) : choose ? (
        <>
          <Records
            title="Work plans"
            searchable
            rows={(plans.data || []).map(p => ({
              id: p.id,
              title: p.name,
              sub: p.productProfile?.name,
              search: [p.summary, p.productProfile?.summary].join(' '),
              status: p.status,
              icon: <IconBriefcase />,
              href: href({
                view: 'matches',
                planId: p.id,
                planFilter: get('filter'),
                planPage: get('page'),
                planQuery: get('q'),
                filter: '',
                page: '',
                q: '',
              }),
            }))}
          />
          <Row icon={<IconFolder />} title="Open planning" href={PROJECT_START_PLAN_HREF} />
        </>
      ) : matching ? (
        plan ? (
          <AdminMatches plan={plan} key={plan.id} />
        ) : (
          !plans.isLoading && <Missing />
        )
      ) : (
        <>
          <Row
            icon={<IconListCheck />}
            href={path + '?view=plans'}
            title="Match a team to a plan"
            sub="Compare recommendations and manage the shortlist"
          />
          <Records
            title="Team directory"
            filterLabel="Verification"
            searchable
            rows={(teams.data || []).map(t => ({
              id: t.id,
              title: t.name,
              sub: t.capabilitiesSummary || t.headline || t.description,
              meta: t.timezone || t.typicalProjectSize,
              status: t.verificationStatus,
              icon: <IconUsers />,
              href: href({ view: 'profile', team: t.id }),
            }))}
          />
          <Row icon={<IconWorld />} href="/expert-network" title="Open network" />
          <More title="How matching works">
            Matches are specific to a work plan. Compare the reasons, service experience, members
            and past workspace reviews. Shortlisting does not assign the team or grant access.
          </More>
        </>
      )}
    </Load>
  );
}
