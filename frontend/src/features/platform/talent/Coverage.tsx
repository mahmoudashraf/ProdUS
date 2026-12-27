import { Box, Button, Chip, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { IconCalendar, IconUsers } from '@tabler/icons-react';
import { useState } from 'react';

import { Caption, Trouble } from './Fields';
import {
  type Match,
  type Me,
  type Place,
  type Part,
  type Credit,
  status,
  useTalent,
  useSave,
  displayDate,
} from './model';
import { Person, Sheet, Tick } from './Network';

type Preference = {
  enabled: boolean;
  consent: string | null;
  teamRevision: number;
  profileRevision: number;
  services: string[];
};
type Job = {
  request: string;
  service: string;
  label: string;
  team: string;
  terms: string;
  due: string;
  validUntil: string;
  state: string;
  agreed: boolean;
  eligible: boolean;
  evidence: string | null;
  revision: number;
};

export function OfferCoverage({ team, me }: { team: string; me: Me }) {
  const path = 'coverage/teams/' + team;
  const prefs = useTalent<Preference[]>(path);
  const save = useSave();
  const pref = prefs.data?.[0];
  if (prefs.error) return <Trouble error={prefs.error} />;
  if (!pref?.services.length) return null;
  return (
    <Stack gap={1.25} sx={{ borderBlock: 1, borderColor: 'divider', py: 2 }}>
      <Stack direction="row" alignItems="center" gap={1}>
        <IconUsers size={18} />
        <Typography variant="h4">Paid team roles</Typography>
      </Stack>
      <Typography>
        {me.services
          .filter(s => pref.services.includes(s.id))
          .map(s => s.name)
          .join(', ')}
      </Typography>
      <Caption>
        Show my name for these services on this team’s matches. I review each role before a quote
        goes out. My solo listing stays separate.
      </Caption>
      {pref.enabled && <Tick>Open to team offers</Tick>}
      <Button
        variant={pref.enabled ? 'outlined' : 'contained'}
        disabled={save.isPending}
        onClick={() => {
          const { consent, teamRevision, profileRevision } = pref;
          save.mutate({
            path,
            data: { enabled: !pref.enabled, consent, teamRevision, profileRevision },
          });
        }}
      >
        {pref.enabled ? 'Stop offering coverage' : 'Offer my services with this team'}
      </Button>
      <Trouble error={save.error} />
    </Stack>
  );
}

export function CoverageMap({ match }: { match: Match }) {
  if (!match.team || !match.coverage?.length) return null;
  return (
    <Stack gap={1}>
      <Typography variant="h4">Who could cover the work</Typography>
      {match.coverage.map(row => (
        <Stack direction="row" gap={1.5} key={row.service} alignItems="center">
          <Person person={{ name: row.person }} size={36} />
          <Box sx={{ overflowWrap: 'anywhere' }}>
            <Typography fontWeight={600}>{row.service}</Typography>
            <Caption>
              {row.person} · {row.lead ? 'Team lead' : 'Available teammate'}
            </Caption>
          </Box>
        </Stack>
      ))}
      <Caption>The quote confirms the people and their roles.</Caption>
    </Stack>
  );
}

export function RolePicker({
  places,
  parts,
  change,
}: {
  places: Place[];
  parts: Part[];
  change: (parts: Part[]) => void;
}) {
  if (!places.some(p => p.members.length || !p.lead)) return null;
  return (
    <Stack gap={2}>
      <Typography variant="h4">Who will do the work?</Typography>
      {places.map(p => {
        const selected = parts.find(f => f.service === p.service);
        const others = parts.filter(f => f.service !== p.service);
        return (
          <Stack key={p.service} gap={1.25}>
            <TextField
              select
              label={p.label}
              value={selected?.consent ?? (p.lead ? 'lead' : '')}
              onChange={e =>
                change(
                  e.target.value === 'lead'
                    ? others
                    : [...others, { service: p.service, consent: e.target.value, terms: '' }]
                )
              }
            >
              {p.lead && <MenuItem value="lead">I’ll cover this</MenuItem>}
              {p.members.map(m => (
                <MenuItem key={m.consent} value={m.consent}>
                  {m.name}
                </MenuItem>
              ))}
            </TextField>
            {selected && (
              <TextField
                required
                label="Role, proof and pay terms"
                multiline
                minRows={3}
                value={selected.terms}
                inputProps={{ maxLength: 500 }}
                helperText="Shared with this teammate and the owner. Keep client details private."
                onChange={e => change([...others, { ...selected, terms: e.target.value }])}
              />
            )}
          </Stack>
        );
      })}
      {!!parts.length && (
        <Caption>
          Each teammate must agree. Their work is included in your total. The original brief stays
          private.
        </Caption>
      )}
    </Stack>
  );
}

export function CoverageGaps({ team }: { team: string }) {
  const gaps = useTalent<string[]>('coverage/teams/' + team + '/gaps');
  if (gaps.error) return <Trouble error={gaps.error} />;
  if (!gaps.data?.length) return null;
  return (
    <Box sx={{ borderLeft: 3, borderColor: 'warning.main', pl: 1.5 }}>
      <Typography fontWeight={650}>Needs coverage</Typography>
      <Typography>{gaps.data.join(' · ')}</Typography>
      <Caption>Open a role below or ask an eligible teammate to opt in.</Caption>
    </Box>
  );
}

export function AgreedRoles({
  roles,
  lead,
  services,
}: {
  roles: Credit[];
  lead?: string | null;
  services: string[];
}) {
  if (!roles.length && !lead) return null;
  const coveredByLead = services.filter(s => !roles.some(r => r.label === s));
  return (
    <Stack gap={1.5} sx={{ borderTop: 1, borderColor: 'divider', pt: 2 }}>
      <Typography variant="h4">Named team roles</Typography>
      {lead && (
        <Stack direction="row" alignItems="center" gap={1}>
          <Person person={{ name: lead }} size={32} />
          <Box>
            <Typography fontWeight={650}>{lead} · Team lead</Typography>
            <Caption>{[...coveredByLead, 'Final delivery'].join(' · ')}</Caption>
          </Box>
        </Stack>
      )}
      {roles.map(row => (
        <Stack gap={1} key={row.label} sx={{ overflowWrap: 'anywhere' }}>
          <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
            <Person person={row} size={32} />
            <Typography fontWeight={650}>
              {row.name} · {row.label}
            </Typography>
            <Chip
              size="small"
              label={row.agreed ? 'Agreed' : 'Pending'}
              color={row.agreed ? 'success' : 'default'}
            />
          </Stack>
          <Typography>{row.terms}</Typography>
          {row.evidence && (
            <Box sx={{ borderLeft: 3, borderColor: 'success.main', pl: 1.5 }}>
              <Caption>Contributor proof</Caption>
              <Typography>{row.evidence}</Typography>
            </Box>
          )}
        </Stack>
      ))}
    </Stack>
  );
}

function MyRole({ job }: { job: Job }) {
  const save = useSave();
  const [proof, setProof] = useState('');
  const quote = ['TEAM_REVIEW', 'QUOTED'].includes(job.state);
  const send = (action: string) =>
    save.mutate({
      path: 'coverage/' + job.request + '/' + job.service,
      data: { action, revision: job.revision, evidence: action === 'PROOF' ? proof : null },
    });
  return (
    <Sheet
      aside={
        <>
          <Stack direction="row" gap={1} alignItems="center">
            <IconCalendar size={18} />
            <Typography fontWeight={650}>Due {displayDate(job.due)}</Typography>
          </Stack>
          {quote && (
            <>
              <Caption>
                Quote valid through {displayDate(job.validUntil)}. No payment or product access on
                ProdUS.
              </Caption>
              {!job.eligible ? (
                <Typography>Team or role no longer available.</Typography>
              ) : job.agreed ? (
                <Tick>Agreed · awaiting assignment</Tick>
              ) : (
                <>
                  <Caption>
                    Share your name, role and terms with the owner. One opening is used only after
                    assignment.
                  </Caption>
                  <Button
                    variant="contained"
                    disabled={save.isPending}
                    onClick={() => send('AGREE')}
                  >
                    Agree to my role
                  </Button>
                </>
              )}
              <Button disabled={save.isPending} onClick={() => send('DECLINE')}>
                {job.agreed ? 'Withdraw agreement' : 'Decline role'}
              </Button>
            </>
          )}
          {job.state === 'ASSIGNED' && !job.evidence && (
            <>
              <TextField
                label="My evidence"
                multiline
                minRows={3}
                value={proof}
                inputProps={{ maxLength: 1000 }}
                helperText="Visible to the lead and product owner. No private data."
                onChange={e => setProof(e.target.value)}
              />
              <Button
                variant="contained"
                disabled={save.isPending || !proof.trim()}
                onClick={() => send('PROOF')}
              >
                Submit my proof
              </Button>
            </>
          )}
          {job.evidence && <Tick>Proof submitted</Tick>}
          <Trouble error={save.error} />
        </>
      }
    >
      <Stack direction="row" alignItems="center" gap={1.5} flexWrap="wrap">
        <Person person={{ team: true, name: job.team }} size={42} />
        <Box flex="1 1 140px" sx={{ overflowWrap: 'anywhere' }}>
          <Typography variant="h3">{job.label}</Typography>
          <Caption>{job.team}</Caption>
        </Box>
        <Chip size="small" label={status(job.state)} />
      </Stack>
      <Stack
        gap={0.75}
        sx={{ borderLeft: 3, borderColor: 'success.main', pl: 2, overflowWrap: 'anywhere' }}
      >
        <Typography fontWeight={650}>My contribution & terms</Typography>
        <Typography>{job.terms}</Typography>
      </Stack>
      {job.evidence && <Typography sx={{ overflowWrap: 'anywhere' }}>{job.evidence}</Typography>}
    </Sheet>
  );
}

export function TeamJobs() {
  const mine = useTalent<Job[]>('coverage/mine');
  if (mine.error) return <Trouble error={mine.error} />;
  if (!mine.data?.length) return null;
  const closed = mine.data.filter(j => j.state === 'ACCEPTED');
  const role = (j: Job) => <MyRole job={j} key={j.request + j.service + j.revision} />;
  return (
    <>
      <Typography variant="h3">Team contributions</Typography>
      {mine.data.filter(j => j.state !== 'ACCEPTED').map(role)}
      {!!closed.length && (
        <details>
          <summary>Accepted team work ({closed.length})</summary>
          {closed.map(role)}
        </details>
      )}
    </>
  );
}
