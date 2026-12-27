import { Alert, Button, FormControlLabel, Stack, Switch, Typography } from '@mui/material';
import { IconEye, IconUsers } from '@tabler/icons-react';
import Link from 'next/link';

import { Caption, Trouble } from './Fields';
import { type Candidate, displayDate, useSave, useTalent } from './model';
import { Person, Tags } from './Network';

export type Profile = Pick<
  Candidate,
  'id' | 'name' | 'headline' | 'skills' | 'starts' | 'until' | 'revision'
>;
type Preference = {
  teaming: boolean;
  contact: boolean;
  teammateRequests: boolean;
  revision: number;
  profileRevision: number;
};
type Settings = { eligible: boolean; preview: Profile | null; preference: Preference | null };
export const usePeers = () => useTalent<Settings>('peers/me');

export function Peer({ person }: { person: Profile }) {
  return (
    <Stack spacing={1.25} minWidth={0}>
      <Stack direction="row" alignItems="center" gap={1.5}>
        <Person person={person} size={42} />
        <Stack minWidth={0}>
          <Typography fontWeight={650}>{person.name}</Typography>
          <Caption>{person.headline}</Caption>
        </Stack>
      </Stack>
      <Tags skills={person.skills} />
      <Caption>
        {displayDate(person.starts)} to {displayDate(person.until)}
      </Caption>
    </Stack>
  );
}

export function PeerPreview() {
  const { data, error } = usePeers();
  const save = useSave();
  if (error) return <Trouble error={error} />;
  if (!data?.preview || !data.preference) return null;
  const { teaming, contact } = data.preference;
  const update = (
    enabled: boolean,
    visible: boolean,
    teammateRequests = data.preference?.teammateRequests
  ) =>
    save.mutate({
      path: 'peers/me',
      data: {
        ...data.preference,
        teaming: enabled,
        contact: visible,
        teammateRequests: enabled && teammateRequests,
      },
    });
  return (
    <Stack spacing={1.25}>
      <details>
        <summary>
          <IconEye size={17} style={{ verticalAlign: 'middle' }} /> Preview for teammates
        </summary>
        <Stack mt={1.5}>
          <Peer person={data.preview} />
        </Stack>
      </details>
      {data.eligible ? (
        <>
          <Caption>Team roles are voluntary. Your solo service listing is separate.</Caption>
          {!teaming ? (
            <Button
              variant="outlined"
              startIcon={<IconUsers size={18} />}
              disabled={save.isPending}
              onClick={() => update(true, false)}
            >
              Join team space
            </Button>
          ) : (
            <>
              <FormControlLabel
                control={
                  <Switch
                    checked={contact}
                    disabled={save.isPending}
                    onChange={(_, on) => update(true, on)}
                  />
                }
                label="Let team leads invite me"
              />
              <Caption>
                {contact
                  ? 'Leads with open roles can see the preview.'
                  : 'Only roles you post or apply for show your preview to new peers.'}
              </Caption>
              <FormControlLabel
                control={
                  <Switch
                    checked={data.preference.teammateRequests}
                    disabled={save.isPending}
                    onChange={(_, on) => update(true, contact, on)}
                  />
                }
                label="Allow milestone invites from teammates"
              />
              <Caption>
                {data.preference.teammateRequests
                  ? 'Teammates can invite you when you have room.'
                  : 'Voluntary tasks from teammates are off.'}{' '}
                Paid listings stay separate.
              </Caption>
              <Button component={Link} variant="contained" href="/experts?view=teams&tab=roles">
                Find a team
              </Button>
              <details>
                <summary>Pause teaming</summary>
                <Caption>
                  Closes your openings and pending conversations. Memberships and active work stay
                  in place.
                </Caption>
                <Button
                  color="error"
                  disabled={save.isPending}
                  onClick={() => update(false, false)}
                >
                  Pause and close requests
                </Button>
              </details>
            </>
          )}
        </>
      ) : (
        <Caption>Team discovery is private until your profile is verified and current.</Caption>
      )}
      <Trouble error={save.error} />
    </Stack>
  );
}

type Report = {
  id: string;
  team: string;
  role: string;
  detail: string;
  message: string | null;
  againstLead: boolean;
};
export function PeerReports() {
  const reports = useTalent<Report[]>('peers/reports');
  const save = useSave();
  if (reports.error) return <Trouble error={reports.error} />;
  if (!reports.data?.length) return null;
  return (
    <Stack spacing={2}>
      <Typography variant="h3">Team reports</Typography>
      {reports.data.map(c => (
        <Alert key={c.id} severity="warning">
          <Typography fontWeight={600}>
            {c.team} · {c.role}
          </Typography>
          <Typography>{c.detail}</Typography>
          {c.message && <Caption>First message: {c.message}</Caption>}
          <Button
            disabled={save.isPending}
            onClick={() => save.mutate({ path: 'peers/reports/' + c.id + '/resolve', data: {} })}
          >
            Resolve report
          </Button>
          {c.againstLead && (
            <Button
              disabled={save.isPending}
              color="error"
              onClick={() => save.mutate({ path: 'peers/reports/' + c.id + '/close', data: {} })}
            >
              Close opening
            </Button>
          )}
        </Alert>
      ))}
      <Trouble error={save.error} />
    </Stack>
  );
}
