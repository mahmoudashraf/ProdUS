import {
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  IconArrowRight,
  IconArrowLeft,
  IconBriefcase,
  IconCalendar,
  IconClock,
  IconMessageCircle,
  IconPlus,
  IconRefresh,
} from '@tabler/icons-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { Caption, Trouble } from './Fields';
import { type Me, date, displayDate, useSave, useTalent } from './model';
import { Person, Sheet, Tags } from './Network';
import { Peer, PeerPreview, type Profile, usePeers } from './PeerProfile';

type Opening = {
  team: string;
  title: string;
  outcome: string;
  required: string;
  helpful: string;
  overlap: string;
  demonstrate: string;
  closes: string;
};
type Interest = {
  id: string;
  revision: number;
  person: Profile;
  state: string;
  message: string;
  messages: { body: string; fromLead: boolean; sent: string }[];
  actionable: boolean;
  practice: 'PROPOSED' | 'ACTIVE' | 'ENDED' | 'COMPLETED' | null;
  proposedByLead: boolean;
  practiceUntil: string | null;
};
type Role = {
  id: string;
  mine: boolean;
  teamName: string;
  lead: Profile;
  opening: Opening;
  state: string;
  applications: Interest[];
  suggestions: Profile[];
};
const base = '/experts?view=teams';
const board = base + '&tab=roles';
const controls = { direction: 'row', flexWrap: 'wrap', gap: 1, alignItems: 'center' } as const;

export function NewTeam() {
  const router = useRouter();
  const save = useSave();
  return (
    <Sheet
      aside={
        <>
          <Person person={{ name: 'New team', team: true }} />
          <Typography variant="h4">Start privately</Typography>
          <Caption>
            Only your team sees its purpose. Publishing a role shares the team name and your peer
            profile, not your products or rates.
          </Caption>
          <Caption>Selling services as a team requires a separate application.</Caption>
        </>
      }
    >
      <Stack
        component="form"
        spacing={2}
        onSubmit={e => {
          e.preventDefault();
          save.mutate(
            { path: 'peers/teams', data: Object.fromEntries(new FormData(e.currentTarget)) },
            { onSuccess: id => router.push(base + '&team=' + id) }
          );
        }}
      >
        <Typography variant="h3">Start a team</Typography>
        <TextField required label="Team name" name="name" inputProps={{ maxLength: 100 }} />
        <TextField
          required
          label="What will you work on?"
          name="purpose"
          multiline
          minRows={2}
          inputProps={{ maxLength: 160 }}
          placeholder="Pair on faster reports and reliable exports"
        />
        <Trouble error={save.error} />
        <Stack {...controls}>
          <Button variant="contained" type="submit" disabled={save.isPending}>
            Create private team
          </Button>
          <Button component={Link} href={base}>
            Cancel
          </Button>
        </Stack>
      </Stack>
    </Sheet>
  );
}

function Publish({ me, profile }: { me: Me; profile: Profile }) {
  const save = useSave();
  const router = useRouter();
  const team = useSearchParams()?.get('team');
  const end = date(60) < profile.until ? date(60) : profile.until;
  const start = date() > profile.starts ? date() : profile.starts;
  const proposed = date(14) > start ? date(14) : start;
  return (
    <Sheet
      aside={
        <>
          <Typography variant="h4">Shared with vetted peers</Typography>
          <Peer person={profile} />
          <Caption>
            Only the team name, this preview and the opening are shared. Keep customer data and
            contact details out.
          </Caption>
          <Caption>
            One voluntary place. No paid delivery, workspace membership or repository access. Close
            and repost to change the terms.
          </Caption>
        </>
      }
    >
      <Stack
        component="form"
        spacing={2}
        onSubmit={e => {
          e.preventDefault();
          save.mutate(
            { path: 'peers/roles', data: Object.fromEntries(new FormData(e.currentTarget)) },
            { onSuccess: id => router.push(board + '&role=' + id) }
          );
        }}
      >
        <Typography variant="h3">Open a team role</Typography>
        <TextField
          label="Team"
          name="team"
          select
          required
          defaultValue={me.teams.find(t => t.id === team)?.id ?? me.teams[0]?.id ?? ''}
        >
          {me.teams.map(t => (
            <MenuItem key={t.id} value={t.id}>
              {t.name}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          required
          label="Role title"
          name="title"
          placeholder="Reports quality engineer"
          inputProps={{ maxLength: 90 }}
        />
        <TextField
          required
          label="What will this person contribute?"
          name="outcome"
          multiline
          minRows={2}
          inputProps={{ maxLength: 500 }}
        />
        <TextField
          required
          label="Required skills"
          name="required"
          placeholder="Regression testing, reporting"
          inputProps={{ maxLength: 180 }}
        />
        <TextField label="Useful skills" name="helpful" inputProps={{ maxLength: 180 }} />
        <TextField
          required
          label="Working hours and overlap"
          name="overlap"
          placeholder="Tuesday mornings, 2 hours UTC"
          inputProps={{ maxLength: 100 }}
        />
        <TextField
          required
          label="What would show a good fit?"
          name="demonstrate"
          placeholder="Describe a previous release check."
          inputProps={{ maxLength: 250 }}
        />
        <TextField
          required
          label="Applications close"
          name="closes"
          type="date"
          InputLabelProps={{ shrink: true }}
          inputProps={{ min: start, max: end }}
          defaultValue={end < proposed ? end : proposed}
        />
        <Trouble error={save.error} />
        <Stack {...controls}>
          <Button disabled={save.isPending || end < start} variant="contained" type="submit">
            Publish role
          </Button>
          <Button component={Link} href={board}>
            Cancel
          </Button>
        </Stack>
      </Stack>
    </Sheet>
  );
}

const terms = (s: string) =>
  Array.from(
    new Set(
      s
        .split(/[,;\n]/)
        .map(t => t.trim())
        .filter(Boolean)
    )
  );
function fit(person: Profile, opening: Opening) {
  const skills = terms(person.skills).map(s => s.toLowerCase());
  const matches = (s: string) => skills.includes(s.toLowerCase());
  const required = terms(opening.required);
  return {
    matches: required.filter(matches),
    missing: required.filter(s => !matches(s)),
    useful: terms(opening.helpful).filter(matches),
  };
}
function Fit({ person, opening }: { person: Profile; opening: Opening }) {
  const { matches, missing, useful } = fit(person, opening);
  return (
    <Stack gap={0.5}>
      {!!matches.length && (
        <Typography variant="body2" color="success.dark" fontWeight={600}>
          In profile: {matches.join(', ')}
        </Typography>
      )}
      {!!missing.length && <Caption>Ask about: {missing.join(', ')}</Caption>}
      {!!useful.length && <Caption>Also useful: {useful.join(', ')}</Caption>}
    </Stack>
  );
}

function Contact({ role, person }: { role: Role; person?: Profile }) {
  const save = useSave();
  const [body, set] = useState('');
  return (
    <Stack gap={1.5}>
      <TextField
        required
        value={body}
        onChange={e => set(e.target.value)}
        multiline
        minRows={2}
        label={person ? 'Why invite this person?' : 'How would you help?'}
        inputProps={{ maxLength: 600 }}
      />
      <Caption>
        {person
          ? 'Your invitation can be accepted directly.'
          : 'The lead sees your peer preview. If accepted, you join this team.'}{' '}
        No client access or paid agreement.
      </Caption>
      <Trouble error={save.error} />
      <Button
        variant="contained"
        disabled={save.isPending || !body.trim()}
        onClick={() =>
          save.mutate({
            path: 'peers/roles/' + role.id + '/respond',
            data: { profile: person?.id, revision: person?.revision, message: body },
          })
        }
      >
        {person ? 'Invite to role' : 'Apply to join'}
      </Button>
    </Stack>
  );
}

function Mute({ role, application }: { role: Role; application?: Interest }) {
  const [detail, set] = useState('');
  const save = useSave();
  return (
    <details>
      <summary>Mute or report</summary>
      <Stack mt={1.5} spacing={1.5}>
        <Caption>
          Closes pending role conversations with this person and hides future openings between you.
          Add a reason to notify a reviewer.
        </Caption>
        <TextField
          label="Report reason (optional)"
          value={detail}
          onChange={e => set(e.target.value)}
          inputProps={{ maxLength: 500 }}
        />
        <Button
          color="error"
          disabled={save.isPending}
          onClick={() =>
            save.mutate({
              path: 'peers/mute',
              data: { opening: role.id, application: application?.id, detail },
            })
          }
        >
          {detail.trim() ? 'Mute and report' : 'Mute role contact'}
        </Button>
        <Trouble error={save.error} />
      </Stack>
    </details>
  );
}

function Practice({
  item,
  lead,
  act,
  busy,
}: {
  item: Interest;
  lead: boolean;
  act: (action: string) => void;
  busy: boolean;
}) {
  const end = item.practiceUntil ? Date.parse(item.practiceUntil) : 0;
  const [now, tick] = useState(Date.now);
  const { refetch } = useTalent<Role[]>('peers/roles', false);
  useEffect(() => {
    if (item.practice !== 'ACTIVE') return;
    const remaining = end - Date.now();
    if (remaining <= 0) {
      void refetch();
      return;
    }
    const timer = setTimeout(() => tick(Date.now()), Math.min(1000, remaining + 100));
    return () => clearTimeout(timer);
  }, [item.practice, now, end, refetch]);
  const left = Math.max(0, Math.ceil((end - now) / 1000));
  const active = item.practice === 'ACTIVE';
  const offer = item.practice === 'PROPOSED';
  if (item.practice === 'COMPLETED' || item.practice === 'ENDED' || (active && !left))
    return (
      <Caption>
        {item.practice === 'COMPLETED' ? 'Practice finished' : 'Practice ended'} · No change to
        membership
      </Caption>
    );
  const prompt = (
    <>
      <Typography variant="h4">A report with one missing row</Typography>
      <Typography>
        Three sample orders total £16: £7 paid, £4 refunded and £5 paid. The export shows only two
        rows and £12. What should the report show? What check would you add?
      </Typography>
      <Caption>
        Optional, 15 minutes in this conversation. Fictional data only. No client work or
        assessment.
      </Caption>
    </>
  );
  if (!item.practice)
    return (
      <details>
        <summary>Try a practice exercise together</summary>
        <Stack gap={1} mt={1}>
          {prompt}
          <Button
            sx={{ alignSelf: 'start' }}
            variant="outlined"
            disabled={busy}
            onClick={() => act('OFFER_PRACTICE')}
          >
            Offer practice
          </Button>
        </Stack>
      </details>
    );
  return (
    <Stack gap={1} sx={{ borderLeft: 3, borderColor: 'success.main', pl: 1.5 }}>
      <Stack direction="row" alignItems="center" gap={1}>
        <IconClock size={18} />
        <Typography variant="subtitle1">
          {offer
            ? item.proposedByLead === lead
              ? 'Practice offered'
              : 'Practice invitation'
            : 'Practice · ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0')}
        </Typography>
      </Stack>
      {prompt}
      <Stack {...controls}>
        {offer && item.proposedByLead !== lead && (
          <Button variant="outlined" disabled={busy} onClick={() => act('START_PRACTICE')}>
            Start practice
          </Button>
        )}
        {active && (
          <Button variant="outlined" disabled={busy} onClick={() => act('FINISH_PRACTICE')}>
            Finish practice
          </Button>
        )}
        <Button disabled={busy} onClick={() => act('END_PRACTICE')}>
          {offer ? 'Skip exercise' : 'Leave practice'}
        </Button>
      </Stack>
    </Stack>
  );
}

function Conversation({ role, item }: { role: Role; item: Interest }) {
  const save = useSave();
  const [draft, set] = useState('');
  const incoming = role.mine === (item.state === 'APPLIED');
  const act = (action: string) =>
    save.mutate(
      {
        path: 'peers/applications/' + item.id,
        data: {
          revision: item.revision,
          action,
          message: action === 'MESSAGE' ? draft : undefined,
        },
      },
      {
        onSuccess: () => {
          if (action === 'MESSAGE') set('');
        },
      }
    );
  const person = role.mine ? item.person : role.lead;
  const pending = ['INVITED', 'APPLIED'].includes(item.state);
  return (
    <Stack gap={1.5} component="article" sx={{ borderTop: 1, borderColor: 'divider', pt: 2 }}>
      {role.mine && (
        <>
          <Peer person={item.person} />
          <Fit person={item.person} opening={role.opening} />
        </>
      )}
      {!pending ? (
        <Caption>{item.state === 'DECLINED' ? 'Declined' : 'Conversation closed'}</Caption>
      ) : (
        <>
          <Typography variant="h4">
            {incoming ? (role.mine ? 'Request to join' : 'Invitation to join') : 'Awaiting reply'}
          </Typography>
          {[
            { fromLead: item.state === 'INVITED', body: item.message, sent: 'initial' },
            ...item.messages,
          ].map(m => (
            <Box
              key={m.sent}
              sx={{
                p: 1.5,
                borderRadius: 2,
                maxWidth: '93%',
                alignSelf: m.fromLead === role.mine ? 'end' : 'start',
                bgcolor: m.fromLead === role.mine ? 'action.hover' : 'background.default',
              }}
            >
              <Caption>{m.fromLead === role.mine ? 'You' : person.name}</Caption>
              <Typography sx={{ whiteSpace: 'pre-line' }}>{m.body}</Typography>
            </Box>
          ))}
          {item.actionable && (item.practice || item.revision < 27) && (
            <Practice item={item} lead={role.mine} busy={save.isPending} act={act} />
          )}
          {item.actionable && item.revision < 31 && (
            <Stack gap={1}>
              <TextField
                label="Private reply"
                value={draft}
                onChange={e => set(e.target.value)}
                multiline
                inputProps={{ maxLength: 600 }}
              />
              <Button
                sx={{ alignSelf: 'start' }}
                startIcon={<IconMessageCircle size={17} />}
                onClick={() => act('MESSAGE')}
                disabled={!draft.trim() || save.isPending}
              >
                Send reply
              </Button>
            </Stack>
          )}
          {!item.actionable && <Caption>The role or person is no longer available.</Caption>}
          {incoming && item.actionable && item.practice !== 'ACTIVE' && (
            <Caption>
              Joining fills this voluntary role and closes other requests. No client access.
            </Caption>
          )}
          <Stack {...controls}>
            {incoming && item.actionable && item.practice !== 'ACTIVE' && (
              <Button disabled={save.isPending} variant="contained" onClick={() => act('ACCEPT')}>
                {role.mine ? 'Accept applicant' : 'Join team'}
              </Button>
            )}
            <Button
              disabled={save.isPending}
              onClick={() => act(incoming ? 'DECLINE' : 'WITHDRAW')}
            >
              {incoming ? 'Decline' : 'Withdraw'}
            </Button>
          </Stack>
          <Trouble error={save.error} />
          <Mute role={role} application={item} />
        </>
      )}
    </Stack>
  );
}

function Detail({ role, profile, reload }: { role: Role; profile: Profile; reload: () => void }) {
  const save = useSave();
  const o = role.opening;
  const open = role.state === 'OPEN';
  const applicants = role.applications;
  const suggestions = role.suggestions
    .slice()
    .sort((a, b) => fit(a, o).missing.length - fit(b, o).missing.length);
  return (
    <>
      <Stack {...controls} justifyContent="space-between">
        <Button
          component={Link}
          href={board}
          sx={{ alignSelf: 'start' }}
          startIcon={<IconArrowLeft size={18} />}
        >
          All roles
        </Button>
        <Tooltip title="Refresh conversation">
          <IconButton aria-label="Refresh conversation" onClick={reload}>
            <IconRefresh size={18} />
          </IconButton>
        </Tooltip>
      </Stack>
      <Sheet
        aside={
          <>
            <Typography variant="h4">{role.mine ? 'Your shared profile' : 'Team lead'}</Typography>
            <Peer person={role.lead} />
            {role.mine && open && (
              <details>
                <summary>Close opening</summary>
                <Caption>Ends all pending conversations for this role.</Caption>
                <Button
                  color="error"
                  disabled={save.isPending}
                  onClick={() =>
                    save.mutate({ path: 'peers/roles/' + role.id + '/close', data: {} })
                  }
                >
                  Close role
                </Button>
                <Trouble error={save.error} />
              </details>
            )}
            {role.mine && open && (
              <>
                <Typography variant="h4">Open to invitations</Typography>
                {suggestions.length === 0 && <Caption>No more available teammates.</Caption>}
                {suggestions.map(p => (
                  <details key={p.id}>
                    <summary>{p.name}</summary>
                    <Stack mt={1.5} gap={1.5}>
                      <Peer person={p} />
                      <Fit person={p} opening={o} />
                      <Contact role={role} person={p} />
                    </Stack>
                  </details>
                ))}
              </>
            )}
          </>
        }
      >
        <Stack {...controls}>
          <Person size={40} person={{ name: role.teamName, team: true }} />
          <Stack flex={1} minWidth={120}>
            <Typography variant="h4">{role.teamName}</Typography>
            <Caption>Led by {role.lead.name}</Caption>
          </Stack>
          <Chip
            size="small"
            label={open ? 'Voluntary role' : role.state === 'FILLED' ? 'Filled' : 'Closed'}
          />
        </Stack>
        <Typography variant="h2">{o.title}</Typography>
        <Typography>{o.outcome}</Typography>
        <Stack gap={1}>
          <Caption>Required skills</Caption>
          <Tags skills={o.required} />
          {o.helpful && <Caption>Useful: {o.helpful}</Caption>}
        </Stack>
        <Stack gap={0.5}>
          <Typography fontWeight={650}>Working together</Typography>
          <Typography>{o.overlap}</Typography>
          <Caption>Closes {displayDate(o.closes)}</Caption>
        </Stack>
        <Stack gap={0.5} borderLeft={3} borderColor="success.main" pl={1.5}>
          <Typography fontWeight={650}>What to share</Typography>
          <Typography>{o.demonstrate}</Typography>
        </Stack>
        {!role.mine && <Fit person={profile} opening={o} />}
        {open && !role.mine && !applicants.length && (
          <>
            <Contact role={role} />
            <Mute role={role} />
          </>
        )}
        {open && role.mine && !applicants.length && <Caption>No requests yet.</Caption>}
        {applicants.map(item => (
          <Conversation key={item.id} role={role} item={item} />
        ))}
        {role.mine && !open && (
          <Button variant="outlined" component={Link} href={base + '&team=' + o.team}>
            View team
          </Button>
        )}
      </Sheet>
    </>
  );
}

function RoleReceipt({ id }: { id: string }) {
  const receipt = useTalent<{ team: string; name: string; role: string }[]>(
    'peers/roles/' + encodeURIComponent(id) + '/membership'
  );
  if (receipt.error)
    return (
      <Alert severity="warning" action={<Button onClick={() => receipt.refetch()}>Retry</Button>}>
        Could not check your membership.
      </Alert>
    );
  if (!receipt.data) return <LinearProgress />;
  const team = receipt.data[0];
  if (!team)
    return (
      <Alert
        severity="info"
        action={
          <Button component={Link} href={base}>
            My teams
          </Button>
        }
      >
        This role is no longer open.
      </Alert>
    );
  return (
    <Stack gap={1.5} alignItems="start">
      <Chip label="Role confirmed" color="success" size="small" />
      <Typography variant="h3">Welcome to {team.name}</Typography>
      <Typography>{team.role} · Roster only</Typography>
      <Caption>Product work and client access are agreed separately.</Caption>
      <Button
        component={Link}
        href={base + '&team=' + team.team}
        variant="contained"
        endIcon={<IconArrowRight size={16} />}
      >
        Meet your team
      </Button>
    </Stack>
  );
}

function RoleBoard({ me, profile }: { me: Me; profile: Profile }) {
  const roles = useTalent<Role[]>('peers/roles');
  const params = useSearchParams();
  const selected = params?.get('role');
  const [query, search] = useState('');
  if (roles.error)
    return (
      <Alert severity="warning" action={<Button onClick={() => roles.refetch()}>Retry</Button>}>
        Could not load roles.
      </Alert>
    );
  if (!roles.data) return <LinearProgress />;
  if (selected) {
    const role = roles.data.find(r => r.id === selected);
    return role ? (
      <Detail profile={profile} role={role} reload={roles.refetch} />
    ) : (
      <RoleReceipt id={selected} />
    );
  }
  const rows = roles.data.filter(r =>
    [r.teamName, r.opening.title, r.opening.required, r.opening.helpful, r.opening.outcome]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  );
  const mine = rows.filter(r => r.mine || r.applications.length);
  const other = rows
    .filter(r => !r.mine && !r.applications.length)
    .sort(
      (a, b) => fit(profile, a.opening).missing.length - fit(profile, b.opening).missing.length
    );
  return (
    <>
      <Stack {...controls}>
        <TextField
          size="small"
          label="Search roles or skills"
          value={query}
          onChange={e => search(e.target.value)}
          sx={{ flex: 1, minWidth: 165 }}
        />
        <Tooltip title="Refresh roles">
          <IconButton aria-label="Refresh roles" onClick={() => roles.refetch()}>
            <IconRefresh size={18} />
          </IconButton>
        </Tooltip>
      </Stack>
      <Sheet
        aside={
          <>
            <Typography variant="h4">Your peer preview</Typography>
            <Peer person={profile} />
            <Button component={Link} href="/experts?view=apply">
              Manage visibility
            </Button>
            {me.teams.length > 0 && (
              <Button
                component={Link}
                variant="contained"
                href={board + '&new=role'}
                startIcon={<IconPlus size={17} />}
              >
                Open a role
              </Button>
            )}
          </>
        }
      >
        {!rows.length && (
          <>
            <Typography variant="h3">
              {query ? 'No matching roles' : 'No open roles yet'}
            </Typography>
            <Caption>
              {query
                ? 'Try a different skill or team.'
                : 'You can invite someone you know from My teams.'}
            </Caption>
          </>
        )}
        {[mine, other].map(
          (list, i) =>
            !!list.length && (
              <Stack key={i === 0 ? 'inbox' : 'browse'} gap={1}>
                <Typography variant="h3">
                  {i === 0 ? 'Your roles & replies' : 'Teams looking for help'}
                </Typography>
                {list.map(r => (
                  <Stack
                    component={Link}
                    href={board + '&role=' + r.id}
                    key={r.id}
                    sx={{
                      textDecoration: 'none',
                      color: 'text.primary',
                      py: 2,
                      borderBottom: 1,
                      borderColor: 'divider',
                      '&:hover h4': { color: 'primary.main' },
                    }}
                    gap={1}
                  >
                    <Stack {...controls}>
                      <Person size={42} person={r.lead} />
                      <Stack flex={1} minWidth={120}>
                        <Typography fontWeight={650}>{r.teamName}</Typography>
                        <Caption>
                          {r.lead.name} · {r.lead.headline}
                        </Caption>
                      </Stack>
                      <Chip
                        size="small"
                        color={r.applications.length ? 'primary' : 'default'}
                        label={
                          r.state !== 'OPEN'
                            ? r.state.toLowerCase()
                            : r.mine
                              ? r.applications.length + ' in touch'
                              : r.applications.length
                                ? r.applications[0]?.state.toLowerCase()
                                : 'Voluntary'
                        }
                      />
                    </Stack>
                    <Stack {...controls}>
                      <Typography flex={1} variant="h4" sx={{ fontSize: 20, lineHeight: 1.3 }}>
                        {r.opening.title}
                      </Typography>
                      <IconArrowRight size={19} />
                    </Stack>
                    <Typography>{r.opening.outcome}</Typography>
                    <Tags skills={r.opening.required} />
                    {!r.mine && <Fit person={profile} opening={r.opening} />}
                    <Stack direction="row" alignItems="center" gap={1}>
                      <IconCalendar size={16} style={{ flexShrink: 0 }} />
                      <Caption>
                        {r.opening.overlap} · Closes {displayDate(r.opening.closes)}
                      </Caption>
                    </Stack>
                  </Stack>
                ))}
              </Stack>
            )
        )}
      </Sheet>
    </>
  );
}

export function Roles({ me }: { me: Me }) {
  const peers = usePeers();
  const params = useSearchParams();
  if (peers.error) return <Trouble error={peers.error} />;
  if (!peers.data) return <LinearProgress />;
  const { preview, eligible, preference } = peers.data;
  if (!preview || !eligible || !preference?.teaming)
    return (
      <Sheet
        aside={
          preview ? (
            <PeerPreview />
          ) : (
            <Button component={Link} href="/experts?view=apply">
              My profile
            </Button>
          )
        }
      >
        <Stack {...controls}>
          <IconBriefcase size={22} />
          <Typography variant="h3">Find your next teammate</Typography>
        </Stack>
        <Typography>
          Find a second pair of eyes for a release, or offer yours. Roles are voluntary, separate
          from paid client work.
        </Typography>
        {!eligible && <Caption>A verified professional profile is required to join.</Caption>}
      </Sheet>
    );
  if (params?.get('new') === 'role' && me.teams.length)
    return <Publish me={me} profile={preview} />;
  return <RoleBoard me={me} profile={preview} />;
}
