import { Alert, Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { IconMessage, IconUsers } from '@tabler/icons-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { formatLabel } from '../PlatformComponents';
import { ReviewPage, Row, Next } from '../technical/ReviewLayout';
import type { SupportRequest } from '../types';
import { supportPriorities, supportStatuses } from '../workspaceCommandTeamTypes';

import { Blocked } from './Controls';
import { outstanding } from './model';
import { Section } from './Rows';
import type { Props } from './useDelivery';

export default function Support({ w }: Props) {
  const { links: l, params, data: d, workspace, actions: a } = w;
  const list = l.team('support');
  const id = params.get('request');
  if (w.unavailable('support')) return <Blocked w={w} />;
  if (w.manage && params.get('mode') === 'request') return <Request w={w} />;
  if (id) {
    const r = d.supportList.find(item => item.id === id);
    return (
      <ReviewPage
        parent={list}
        back="Support requests"
        title={r?.title || 'Request unavailable'}
        sub={workspace.name}
      >
        {r && <Detail w={w} request={r} />}
      </ReviewPage>
    );
  }
  return (
    <ReviewPage
      title="Support requests"
      parent={l.people}
      back="People"
      sub={workspace.name}
      action={w.manage && <Next href={list + '&mode=request'}>Ask a team</Next>}
    >
      {a.createSupport.isSuccess && <Alert severity="success">Request sent.</Alert>}
      {!d.supportList.length && <Typography>No requests yet.</Typography>}
      {[true, false].map(active => {
        const rows = d.supportList.filter(r => outstanding(r) === active);
        return rows.length ? (
          <Section title={active ? 'Open requests' : 'Past requests'} key={String(active)}>
            {rows.map(r => (
              <Row
                icon={<IconMessage />}
                key={r.id}
                href={list + '&request=' + encodeURIComponent(r.id)}
                title={r.title}
                hint={[
                  r.team?.name,
                  formatLabel(r.status),
                  formatLabel(r.priority),
                  formatLabel(r.slaStatus),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              />
            ))}
          </Section>
        ) : null;
      })}
    </ReviewPage>
  );
}
function Detail({ w, request: r }: Props & { request: SupportRequest }) {
  const [status, set] = useState(r.status),
    [note, edit] = useState(r.resolution || '');
  const action = w.actions.updateSupport;
  return (
    <Stack spacing={2} maxWidth={640}>
      {r.team && (
        <Row
          title={r.team.name}
          icon={<IconUsers />}
          href={w.links.page('team', { team: r.team.id })}
          hint="Team details"
        />
      )}
      <Typography>
        {formatLabel(r.status)} · {formatLabel(r.priority)} priority · {formatLabel(r.slaStatus)}{' '}
        {r.dueOn && ' · Due ' + r.dueOn}
      </Typography>
      <Typography whiteSpace="pre-wrap">{r.description}</Typography>
      {r.resolution && <Typography>{r.resolution}</Typography>}
      {w.manage && (
        <>
          <TextField
            select
            label="Status"
            value={status}
            onChange={e => set(e.target.value as SupportRequest['status'])}
          >
            {supportStatuses.map(s => (
              <MenuItem value={s} key={s}>
                {formatLabel(s)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label="Resolution note"
            multiline
            value={note}
            onChange={e => edit(e.target.value)}
          />
          <Button
            variant="outlined"
            disabled={action.isPending || (r.status === status && (r.resolution || '') === note)}
            onClick={() =>
              action.mutate({ id: r.id, payload: { status, resolution: note.trim() } })
            }
          >
            Update request
          </Button>
        </>
      )}
    </Stack>
  );
}
function Request({ w }: Props) {
  const {
    data: d,
    links: l,
    ui: { supportForm: f },
    actions: { createSupport: a },
  } = w;
  const [preview, set] = useState(false);
  const router = useRouter();
  const v = f.values;
  const list = l.team('support');
  const team = d.teams.data?.find(t => t.id === v.teamId);
  const valid = !!team && !!v.title.trim() && !!v.description?.trim();
  return (
    <ReviewPage
      parent={list}
      back="Support requests"
      title={preview ? 'Review request' : 'Ask a team'}
      sub={w.workspace.name}
    >
      {w.unavailable('teams') ? (
        <Blocked w={w} />
      ) : !d.teams.data?.length ? (
        <Typography>No teams available yet.</Typography>
      ) : (
        <Stack
          maxWidth={620}
          spacing={2}
          component="form"
          onSubmit={f.handleSubmit(() => {
            if (!valid || a.isPending) return;
            if (!preview) {
              set(true);
              return;
            }
            a.mutate(undefined, { onSuccess: () => router.replace(list) });
          })}
        >
          {preview ? (
            <>
              <Typography variant="h3">{v.title}</Typography>
              <Typography>
                To {team?.name} · {formatLabel(v.priority)} priority
              </Typography>
              <Typography whiteSpace="pre-wrap">{v.description}</Typography>
              <Typography>
                This sends your request. It does not accept a quote or assign a service.
              </Typography>
            </>
          ) : (
            <>
              <TextField
                select
                label="Team"
                value={team?.id || ''}
                onChange={e => f.setValue('teamId', e.target.value)}
              >
                {d.teams.data.map(t => (
                  <MenuItem key={t.id} value={t.id}>
                    {t.name}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                label="What do you need?"
                value={v.title}
                onChange={e => f.setValue('title', e.target.value)}
              />
              <TextField
                select
                label="Priority"
                value={v.priority}
                onChange={e => f.setValue('priority', e.target.value as SupportRequest['priority'])}
              >
                {supportPriorities.map(s => (
                  <MenuItem key={s} value={s}>
                    {formatLabel(s)}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                label="Helpful context"
                multiline
                minRows={3}
                value={v.description}
                onChange={e => f.setValue('description', e.target.value)}
              />
            </>
          )}
          <Button type="submit" variant="contained" disabled={!valid || a.isPending}>
            {preview ? 'Send request' : 'Review request'}
          </Button>
          {preview && (
            <Button type="button" disabled={a.isPending} onClick={() => set(false)}>
              Edit request
            </Button>
          )}
        </Stack>
      )}
    </ReviewPage>
  );
}
