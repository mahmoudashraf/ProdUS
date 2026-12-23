import { Button, TextField, Typography, MenuItem, Alert, Stack } from '@mui/material';
import { IconUsers, IconMessage, IconAlertCircle, IconBriefcase } from '@tabler/icons-react';
import Link from 'next/link';
import { useState } from 'react';

import { formatLabel } from '../PlatformComponents';
import { ReviewPage, Next, Split, Row } from '../technical/ReviewLayout';
import { participantRoles } from '../workspaceCommandTeamTypes';
import WorkspaceRisksPanel from '../WorkspaceRisksPanel';

import { Blocked } from './Controls';
import { supportTeams, person } from './model';
import { Section, PersonRow, TeamRow, RiskRow, ScopeRow } from './Rows';
import Support from './Support';
import type { Props } from './useDelivery';

export default function People({ w }: Props) {
  const { params, links: l, data: d, teamView, workspace, ui, actions: a } = w;
  const people = d.participantList;
  const teams = supportTeams(d.supportList);
  const team = teams.find(t => t.id === params.get('team'));
  const member = people.find(p => p.id === params.get('member'));
  const roles = people.filter(p => p.active);
  if (params.has('team'))
    return (
      <ReviewPage title={team?.name || 'Team unavailable'} parent={l.people} back="People">
        {team && (
          <Split
            aside={
              <>
                <Typography>
                  {[formatLabel(team.verificationStatus), team.timezone, team.typicalProjectSize]
                    .filter(Boolean)
                    .join(' · ')}
                </Typography>
                <Button component={Link} href={'/teams/' + team.id} target="_blank" rel="noopener">
                  Full team profile (new tab)
                </Button>
                {w.manage && (
                  <Button
                    component={Link}
                    href={l.team('support') + '&mode=request'}
                    onClick={() => ui.supportForm.setValue('teamId', team.id)}
                  >
                    Ask this team
                  </Button>
                )}
              </>
            }
          >
            <Typography>{team.headline || team.description || team.bio}</Typography>
            {team.capabilitiesSummary && <Typography>{team.capabilitiesSummary}</Typography>}
            {team.manager && <Typography>Team lead: {person(team.manager)}</Typography>}
            <Section title="Requests for this workspace">
              {d.supportList
                .filter(r => r.team?.id === team.id)
                .map(r => (
                  <Row
                    key={r.id}
                    icon={<IconMessage />}
                    href={l.team('support') + '&request=' + encodeURIComponent(r.id)}
                    title={r.title}
                    hint={formatLabel(r.status)}
                  />
                ))}
            </Section>
          </Split>
        )}
      </ReviewPage>
    );
  if (params.has('member'))
    return (
      <ReviewPage
        title={member ? person(member.user) : 'Person unavailable'}
        parent={l.people}
        back="People"
        sub={member && formatLabel(member.role) + (member.active ? '' : ' · Inactive')}
      >
        {member && (
          <>
            <Section title="Services" href={l.services}>
              {d.packageModuleList
                .filter(m => m.owner?.id === member.user.id)
                .map(item => (
                  <ScopeRow key={item.id} item={item} w={w} />
                ))}
              {!d.packageModuleList.some(m => m.owner?.id === member.user.id) &&
                !w.unavailable('services') && <Typography>No services assigned.</Typography>}
            </Section>
            <Section title="Findings" href={l.findings}>
              {w.risks
                .filter(r => r.owner?.id === member.user.id)
                .map(r => (
                  <RiskRow key={r.id} risk={r} href={l.finding(r.id)} />
                ))}
              {!w.risks.some(r => r.owner?.id === member.user.id) && !w.unavailable('findings') && (
                <Typography>No direct assignments.</Typography>
              )}
            </Section>
            <Button component={Link} href={l.chat}>
              Workspace discussion
            </Button>
          </>
        )}
      </ReviewPage>
    );
  if (teamView === 'participants') return <Participants w={w} />;
  if (teamView === 'support') return <Support w={w} />;
  if (teamView === 'risks')
    return (
      <ReviewPage parent={l.people} back="People" title="Resolve a concern" sub={workspace.name}>
        {w.unavailable('disputes') ? (
          <Blocked w={w} />
        ) : (
          <WorkspaceRisksPanel
            canCoordinate={w.manage}
            teams={d.teams.data || []}
            disputeList={d.disputeList}
            disputeForm={ui.disputeForm}
            isCreatingDispute={a.createDispute.isPending}
            isUpdatingDispute={a.updateDispute.isPending}
            disputeStatusById={ui.disputeStatusById}
            disputeResolutionById={ui.disputeResolutionById}
            onCreateDispute={() => a.createDispute.mutate()}
            onUpdateDispute={(id, payload) => a.updateDispute.mutate({ id, payload })}
            onDisputeStatusChange={(id, v) => ui.setDisputeStatusById(s => ({ ...s, [id]: v }))}
            onDisputeResolutionChange={(id, v) =>
              ui.setDisputeResolutionById(s => ({ ...s, [id]: v }))
            }
            evidencePanel={d.evidencePanel}
          />
        )}
      </ReviewPage>
    );
  return (
    <ReviewPage
      title="People"
      parent={l.home}
      back={workspace.name}
      action={w.manage && <Next href={l.team('participants')}>Add a person</Next>}
    >
      <Split
        aside={
          <>
            <Row
              icon={<IconMessage />}
              href={l.team('support')}
              title={w.manage ? 'Ask a team' : 'Support requests'}
              hint={
                w.unavailable('support')
                  ? 'Requests unavailable'
                  : w.requests.length +
                    (w.requests.length === 1 ? ' open request' : ' open requests')
              }
            />
            <Row
              icon={<IconAlertCircle />}
              href={l.team('risks')}
              title="Delivery concerns"
              hint={
                w.unavailable('disputes')
                  ? 'Concerns unavailable'
                  : w.disputes.length + ' open concerns'
              }
            />
            <Row
              icon={<IconBriefcase />}
              href={l.services}
              title="Services"
              hint="Who is responsible for each service"
            />
            <Row
              icon={<IconUsers />}
              href={l.team('participants')}
              title="All participants"
              hint="Active and inactive roles"
            />
          </>
        }
      >
        <Section title="Support teams">
          {teams.map(t => (
            <TeamRow key={t.id} team={t} w={w} />
          ))}
          {!teams.length && !w.unavailable('support') && (
            <Typography>No team requests yet.</Typography>
          )}
        </Section>
        <Section title="Active participants">
          {roles.map(m => (
            <PersonRow key={m.id} member={m} w={w} />
          ))}
          {!roles.length && !w.unavailable('people') && (
            <Typography>No active participants.</Typography>
          )}
        </Section>
      </Split>
    </ReviewPage>
  );
}
function Participants({ w }: Props) {
  const {
    links: l,
    ui: { participantForm: f },
    actions: { addParticipant: a },
  } = w;
  const [confirm, set] = useState(false);
  const current = w.data.participantList.find(
    p => p.user.email.toLowerCase() === f.values.email.trim().toLowerCase()
  );
  return (
    <ReviewPage
      parent={l.people}
      back="People"
      title="Workspace participants"
      sub={w.workspace.name}
    >
      <Split
        aside={
          <Section title="All participants">
            {w.data.participantList.map(m => (
              <PersonRow key={m.id} member={m} w={w} />
            ))}
          </Section>
        }
      >
        {w.manage && (
          <Stack
            component="form"
            spacing={2}
            onSubmit={f.handleSubmit(() => {
              if (!confirm) {
                set(true);
                return;
              }
              a.mutate(undefined, { onSuccess: () => set(false) });
            })}
          >
            <Typography variant="h4">
              {confirm ? 'Confirm access' : 'Add an existing ProdUS user'}
            </Typography>
            {confirm ? (
              <Alert severity="info">
                {current ? 'Update access for ' : 'Give access to '}
                {f.values.email} as {formatLabel(f.values.role)}. This does not assign a service or
                finding.
              </Alert>
            ) : (
              <>
                <TextField
                  type="email"
                  required
                  label="Email"
                  value={f.values.email}
                  onChange={e => f.setValue('email', e.target.value)}
                />
                <TextField
                  select
                  label="Role"
                  value={f.values.role}
                  onChange={e => f.setValue('role', e.target.value as typeof f.values.role)}
                >
                  {participantRoles.map(r => (
                    <MenuItem key={r} value={r}>
                      {formatLabel(r)}
                    </MenuItem>
                  ))}
                </TextField>
              </>
            )}
            <Button
              variant="contained"
              type="submit"
              disabled={a.isPending || !f.values.email.trim()}
            >
              {confirm ? 'Confirm access' : 'Review access'}
            </Button>
            {confirm && (
              <Button type="button" onClick={() => set(false)}>
                Edit
              </Button>
            )}
            {a.isSuccess && !confirm && <Alert severity="success">Participant saved.</Alert>}
          </Stack>
        )}
      </Split>
    </ReviewPage>
  );
}
