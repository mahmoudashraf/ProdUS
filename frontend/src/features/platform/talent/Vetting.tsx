import {
  Button,
  MenuItem,
  Divider,
  LinearProgress,
  Chip,
  FormControlLabel,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { useState } from 'react';

import { KnowledgeReview } from './Exchange';
import { Caption, Trouble } from './Fields';
import {
  type Candidate,
  type Me,
  type Panel,
  displayDate,
  status,
  useTalent,
  useSave,
} from './model';
import { Heading, Identity, Sheet, Tags, Availability } from './Network';
import { PeerReports } from './PeerProfile';

function Review({ app, me }: { app: Candidate; me: Me }) {
  const save = useSave();
  const [note, message] = useState('');
  const act = (action: string, label: string, primary = false) => {
    const pool = ['ADD', 'REMOVE'].includes(action);
    return (
      <Button
        variant={primary ? 'contained' : 'outlined'}
        disabled={save.isPending || (!pool && !note.trim())}
        onClick={() =>
          save.mutate({
            path: 'admin/' + app.id,
            data: { action, note: note.trim() || null, revision: app.revision },
          })
        }
      >
        {label}
      </Button>
    );
  };
  return (
    <Stack spacing={1.5} sx={{ pt: 2, borderTop: 1, borderColor: 'divider' }}>
      <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
        <Identity person={app} verified={app.state === 'VERIFIED'} />
        {app.state !== 'VERIFIED' && <Chip label={status(app.state)} size="small" />}
        {app.curated && <Chip color="primary" size="small" label="Launch pool" />}
      </Stack>
      <Caption>
        LinkedIn sign-in confirmed · {app.optedIn ? 'Opted in' : 'Private'} · Capacity:{' '}
        {app.capacity}
      </Caption>
      <Typography variant="h4">Experience & expertise</Typography>
      <Typography>{app.experience}</Typography>
      <Tags skills={app.skills} />
      <Typography>
        {me.services
          .filter(s => app.services.includes(s.id))
          .map(s => s.name)
          .join(', ')}
      </Typography>
      <Availability person={app} />
      <Caption>Offer valid through {displayDate(app.until)}</Caption>
      <Button
        sx={{ alignSelf: 'start' }}
        href={app.portfolio}
        target="_blank"
        rel="noopener noreferrer"
      >
        Open portfolio
      </Button>
      {app.note && <Typography>{app.note}</Typography>}
      <TextField
        size="small"
        label="Decision note for applicant"
        multiline
        value={note}
        onChange={e => message(e.target.value)}
        inputProps={{ maxLength: 500 }}
      />
      <Trouble error={save.error} />
      <Stack direction="row" flexWrap="wrap" gap={1}>
        {app.state === 'SUBMITTED' && act('VERIFY', 'Verify', true)}
        {app.state === 'VERIFIED' &&
          (app.curated ? act('REMOVE', 'Remove from pool') : act('ADD', 'Add to pool', true))}
        {['VERIFIED', 'SUBMITTED'].includes(app.state) && act('CHANGES', 'Request changes')}
        {app.state === 'VERIFIED' && act('PAUSE', 'Pause')}
        {app.state === 'PAUSED' && act('RESUME', 'Resume')}
        {app.state === 'REVOKED' ? act('REOPEN', 'Allow new application') : act('REVOKE', 'Revoke')}
      </Stack>
    </Stack>
  );
}

export function Vetting({ me }: { me: Me }) {
  const panel = useTalent<Panel>('admin');
  const save = useSave();
  const settings = panel.data?.settings;
  const [email, input] = useState('');
  const [filter, set] = useState('all');
  const [selected, inspect] = useState('');
  const [query, search] = useState('');
  const all = panel.data?.applications ?? [];
  const rows =
    panel.data?.applications.filter(
      a =>
        (a.name + ' ' + a.leadName + ' ' + a.skills)
          .toLowerCase()
          .includes(query.trim().toLowerCase()) &&
        (filter === 'all' ||
          (filter === 'pool'
            ? a.curated
            : filter === 'held'
              ? ['PAUSED', 'REVOKED'].includes(a.state)
              : a.state === 'SUBMITTED'))
    ) ?? [];
  const current = rows.find(a => a.id === selected) ?? rows[0];
  return (
    <Stack gap={2.5}>
      <PeerReports />
      <KnowledgeReview me={me} />
      <Heading
        title="Provider review"
        sub={
          settings
            ? all.filter(a => a.state === 'SUBMITTED').length +
              ' awaiting review · ' +
              all.filter(a => a.curated).length +
              ' in the launch pool'
            : undefined
        }
      />
      {panel.isLoading && <LinearProgress />}
      <Trouble error={panel.error} />
      {settings && (
        <Sheet
          aside={
            <>
              <Typography variant="h4">Recommendation policy</Typography>
              <FormControlLabel
                control={
                  <Switch
                    checked={settings.curatedOnly}
                    disabled={save.isPending}
                    onChange={(_, enabled) =>
                      save.mutate({
                        path: 'admin/pool',
                        data: { enabled, revision: settings.revision },
                      })
                    }
                  />
                }
                label="Launch pool only"
              />
              <Caption>
                {settings.curatedOnly
                  ? 'Only available, verified providers in the pool can appear.'
                  : 'All available, verified providers who opted in can appear.'}
              </Caption>
              <Trouble error={save.error} />
              <Divider />
              <Typography variant="h4">Invite launch partner</Typography>
              <Stack
                spacing={1.5}
                component="form"
                onSubmit={e => {
                  e.preventDefault();
                  save.mutate(
                    { path: 'admin/invite', data: { email } },
                    { onSuccess: () => input('') }
                  );
                }}
              >
                <TextField
                  label="ProdUS account email"
                  value={email}
                  type="email"
                  required
                  onChange={e => input(e.target.value)}
                />
                <Button variant="outlined" type="submit" disabled={save.isPending}>
                  Send in-app invitation
                </Button>
                {save.isSuccess && save.variables.path === 'admin/invite' && (
                  <Caption>Invitation sent to the applicant.</Caption>
                )}
              </Stack>
              <details>
                <summary>Decision history</summary>
                {panel.data?.recent.map(r => (
                  <Typography key={r.at + ':' + r.subject + ':' + r.action} variant="body2" my={1}>
                    {r.at.slice(0, 16)} · {r.action} ·{' '}
                    {panel.data?.applications.find(c => c.id === r.subject)?.name ?? 'Network'}{' '}
                    {r.note}
                  </Typography>
                ))}
              </details>
            </>
          }
        >
          <Stack direction="row" flexWrap="wrap" gap={1}>
            {Object.entries({
              all: 'All applications',
              pending: 'Awaiting review',
              pool: 'In pool',
              held: 'On hold',
            }).map(([key, label]) => (
              <Button
                key={key}
                variant={filter === key ? 'contained' : 'text'}
                size="small"
                onClick={() => {
                  set(key);
                  inspect('');
                }}
              >
                {label}
              </Button>
            ))}
          </Stack>
          <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.25}>
            <TextField
              size="small"
              fullWidth
              label="Name, lead or skill"
              value={query}
              onChange={e => search(e.target.value)}
            />
            {current && (
              <TextField
                fullWidth
                size="small"
                select
                label={'Application · ' + rows.length}
                value={current.id}
                onChange={e => inspect(e.target.value)}
              >
                {rows.map(a => (
                  <MenuItem key={a.id} value={a.id}>
                    {a.name} · {status(a.state)}
                  </MenuItem>
                ))}
              </TextField>
            )}
          </Stack>
          {current ? (
            <Review key={current.id + ':' + current.revision} app={current} me={me} />
          ) : (
            <Typography>No matching applications.</Typography>
          )}
        </Sheet>
      )}
    </Stack>
  );
}
