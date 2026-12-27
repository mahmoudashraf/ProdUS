import { Alert, Button, Chip, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { IconButton, Tooltip, Box, LinearProgress } from '@mui/material';
import { IconRefresh } from '@tabler/icons-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { paths } from '../delivery/model';

import { AgreedRoles, RolePicker } from './Coverage';
import { Caption, Trouble } from './Fields';
import {
  type Product,
  type Part,
  type Activity,
  displayDate,
  type Work,
  date,
  price,
  status,
  useTalent,
  useSave,
  notePath,
} from './model';
import { Heading, Sheet } from './Network';
import { WorkRows } from './Workspace';

const events: Record<string, string> = {
  SEND: 'Brief sent',
  TEAM_REVIEW: 'Team reviewing roles',
  QUOTE: 'Quote offered',
  ASSIGN: 'Agreement & assignment',
  DELIVER: 'Evidence submitted',
  ACCEPT: 'Accepted by owner',
  REVISE: 'Changes requested',
  DECLINE: 'Provider declined',
  CANCEL: 'Cancelled by owner',
};
function History({ id }: { id: string }) {
  const log = useTalent<Activity[]>('requests/' + id + '/activity');
  if (log.isError) return <Trouble error={log.error} />;
  if (log.isLoading) return <LinearProgress />;
  if (!log.data?.length) return null;
  return (
    <Stack spacing={1.25}>
      <Typography variant="h4">Activity</Typography>
      {log.data.map(entry => (
        <Stack key={entry.revision} sx={{ borderLeft: 2, borderColor: 'divider', pl: 1.5 }}>
          <Stack direction="row" justifyContent="space-between" flexWrap="wrap" gap={1}>
            <Typography fontWeight={600}>{events[entry.action] ?? entry.action}</Typography>
            <Caption>{displayDate(entry.recorded)}</Caption>
          </Stack>
          {entry.detail && (
            <Box component="details">
              <summary>Details</summary>
              <Typography sx={{ whiteSpace: 'pre-line' }}>{entry.detail}</Typography>
            </Box>
          )}
        </Stack>
      ))}
    </Stack>
  );
}

function Request({ w, products }: { w: Work; products: Product[] }) {
  const [target, setTarget] = useState('');
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [total, setTotal] = useState('');
  const [validUntil, setValid] = useState(w.due);
  const save = useSave();
  const product = products.find(p => p.id === w.product);
  const [parts, setParts] = useState<Part[]>([]);
  const choices = w.choices ?? [];
  const needsPerson = choices.some(p => !p.lead && !parts.some(s => s.service === p.service));
  const roles = w.roles ?? [];
  const waiting = ['SENT', 'TEAM_REVIEW', 'QUOTED'].includes(w.state);
  const active = w.available && (!w.validUntil || w.validUntil >= date());
  const send = (action: string, fields: object = {}) =>
    save.mutate({ path: 'requests/' + w.id, data: { action, revision: w.revision, ...fields } });
  const money = Math.round(Number(total) * 100);
  return (
    <Stack spacing={2}>
      <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
        <Typography variant="h3">{w.mine ? w.name : w.services.join(', ')}</Typography>
        <Chip
          label={status(w.state)}
          color={w.state === 'ACCEPTED' ? 'success' : 'default'}
          size="small"
        />
      </Stack>
      <Sheet
        aside={
          <>
            <Trouble error={save.error} />
            {waiting && !active && (
              <Alert severity="warning">
                This offer is no longer available. Request a current quote.
              </Alert>
            )}
            {active && !w.mine && w.state === 'SENT' && (
              <>
                <Typography variant="h4">Your quote</Typography>
                <RolePicker places={choices} parts={parts} change={setParts} />
                <TextField
                  label="Scope and deliverables"
                  multiline
                  minRows={3}
                  value={message}
                  onChange={e => setMessage(e.target.value)}
                  inputProps={{ maxLength: 1000 }}
                />
                <TextField
                  label={'Total (' + w.currency + ')'}
                  value={total}
                  type="number"
                  onChange={e => setTotal(e.target.value)}
                  inputProps={{ min: '0.01', step: '0.01' }}
                />
                <TextField
                  label="Valid through"
                  type="date"
                  value={validUntil}
                  inputProps={{ min: date(), max: w.due }}
                  onChange={e => setValid(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                />
                <Button
                  disabled={
                    save.isPending ||
                    !message.trim() ||
                    needsPerson ||
                    parts.some(p => !p.terms.trim()) ||
                    !(money > 0) ||
                    money > (w.budget ?? 100000000) ||
                    validUntil < date() ||
                    validUntil > w.due
                  }
                  variant="contained"
                  onClick={() => send('QUOTE', { total: money, scope: message, validUntil, parts })}
                >
                  {parts.length ? 'Request team agreement' : 'Offer to deliver'}
                </Button>
              </>
            )}
            {w.state === 'TEAM_REVIEW' && active && (
              <Caption>The team is confirming roles. No work has been assigned.</Caption>
            )}
            {active && w.mine && w.state === 'QUOTED' && product && (
              <>
                <Typography variant="h4">Assign {w.name}</Typography>
                <TextField
                  label="Workspace"
                  select
                  value={target}
                  onChange={e => setTarget(e.target.value)}
                >
                  {product.workspaces.map(s => (
                    <MenuItem key={s.id} value={s.id}>
                      {s.name}
                    </MenuItem>
                  ))}
                  <MenuItem value="new">Create a workspace</MenuItem>
                </TextField>
                {target === 'new' && (
                  <TextField
                    label="Workspace name"
                    value={name}
                    inputProps={{ maxLength: 120 }}
                    onChange={e => setName(e.target.value)}
                  />
                )}
                <Caption>
                  {w.fixService &&
                    'This assigns one fix to ' + w.fixService + ' and adds a verification check. '}
                  The provider leads these services. No payment, repository or workspace access is
                  granted.
                </Caption>
                <Button
                  variant="contained"
                  disabled={save.isPending || !target || (target === 'new' && !name.trim())}
                  onClick={() =>
                    send(
                      'ASSIGN',
                      target === 'new' ? { newWorkspace: name } : { workspace: target }
                    )
                  }
                >
                  Agree and assign
                </Button>
              </>
            )}
            {waiting && (
              <Button disabled={save.isPending} onClick={() => send(w.mine ? 'CANCEL' : 'DECLINE')}>
                {w.mine ? 'Cancel request' : w.state === 'QUOTED' ? 'Withdraw quote' : 'Decline'}
              </Button>
            )}
            {w.state === 'ASSIGNED' && !w.mine && (
              <>
                {roles.some(r => !r.evidence) && (
                  <Caption>Waiting for contributor proof before final delivery.</Caption>
                )}
                <TextField
                  label="Evidence of delivery"
                  multiline
                  minRows={3}
                  value={message}
                  onChange={e => setMessage(e.target.value)}
                  inputProps={{ maxLength: 1600 }}
                />
                <Button
                  variant="contained"
                  disabled={save.isPending || !message.trim() || roles.some(r => !r.evidence)}
                  onClick={() => send('DELIVER', { delivery: message })}
                >
                  Submit evidence
                </Button>
              </>
            )}
            {w.state === 'DELIVERED' && w.mine && (
              <>
                <TextField
                  label="What did you check?"
                  multiline
                  minRows={3}
                  value={message}
                  onChange={e => setMessage(e.target.value)}
                  inputProps={{ maxLength: 500 }}
                />
                <Button
                  variant="contained"
                  disabled={save.isPending || !message.trim()}
                  onClick={() => send('ACCEPT', { response: message })}
                >
                  Accept delivery
                </Button>
                <Button
                  disabled={save.isPending || !message.trim()}
                  onClick={() => send('REVISE', { response: message })}
                >
                  Request changes
                </Button>
              </>
            )}
            {w.workspace && (
              <>
                <Button component={Link} href={paths(w.product, w.workspace).home}>
                  Open workspace
                </Button>
                <Button component={Link} href={paths(w.product, w.workspace).proof('steps')}>
                  Milestones & contributions
                </Button>
              </>
            )}
            {w.finding && (
              <Button component={Link} href={notePath(w.product, w.finding)}>
                Check original finding
              </Button>
            )}
            {w.state === 'ACCEPTED' && w.mine && w.finding && (
              <Caption>Delivery acceptance is separate from verification of the finding.</Caption>
            )}
            <History id={w.id} />
          </>
        }
      >
        <Caption>
          {w.mine ? [product?.name, ...w.services].filter(Boolean).join(' · ') : 'For ' + w.name} ·
          Due {displayDate(w.due)} ·{' '}
          {w.budget ? 'Limit ' + price(w.budget, w.currency) : 'Quote in ' + w.currency}
        </Caption>
        <Typography variant="h4">Brief sent {displayDate(w.created)}</Typography>
        <Typography>{w.outcome}</Typography>
        {w.stack && <Caption>{w.stack}</Caption>}
        <Typography variant="h4">How to verify</Typography>
        <Typography>{w.proof}</Typography>
        {w.scope && (
          <>
            <Typography variant="h4">
              {price(w.total, w.currency)} ·{' '}
              {waiting ? 'Valid through ' + displayDate(w.validUntil) : 'Quoted total'}
            </Typography>
            <Typography>{w.scope}</Typography>
          </>
        )}
        <AgreedRoles roles={roles} lead={w.quotedLead ?? null} services={w.services} />
        {w.delivery && (
          <>
            <Typography variant="h4">Evidence</Typography>
            <Typography>{w.delivery}</Typography>
          </>
        )}
        {w.response && <Typography>Owner review: {w.response}</Typography>}
      </Sheet>
    </Stack>
  );
}

export function Requests({ providerOnly = false }: { providerOnly?: boolean }) {
  const selected = useSearchParams()?.get('request');
  const work = useTalent<Work[]>('requests');
  const [filter, set] = useState('all');
  const items = work.data?.filter(
    w => (!providerOnly || !w.mine) && (!selected || w.id === selected)
  );
  const products = useTalent<{ products: Product[] }>('products', !!items?.some(w => w.mine));
  const filtered = items?.filter(
    w =>
      filter === 'all' ||
      (filter === 'brief'
        ? ['SENT', 'TEAM_REVIEW', 'QUOTED']
        : filter === 'work'
          ? ['ASSIGNED', 'DELIVERED']
          : ['ACCEPTED', 'DECLINED', 'CANCELLED']
      ).includes(w.state)
  );
  return (
    <>
      <Heading
        title={providerOnly ? 'Engagements' : 'Service requests'}
        action={
          <Tooltip title="Refresh requests">
            <span>
              <IconButton
                aria-label="Refresh requests"
                disabled={work.isFetching}
                onClick={() => work.refetch()}
              >
                <IconRefresh size={20} />
              </IconButton>
            </span>
          </Tooltip>
        }
      />
      <Trouble error={work.error ?? products.error} />
      {work.isLoading && <LinearProgress />}
      {selected && (
        <Button
          component={Link}
          href={providerOnly ? '/experts?view=engagements' : '/experts?view=requests'}
          sx={{ alignSelf: 'start' }}
        >
          All requests
        </Button>
      )}
      {items?.length === 0 && (
        <Typography>{selected ? 'This request is unavailable.' : 'No requests yet.'}</Typography>
      )}
      {!!items &&
        items.length === 1 &&
        items.map(w => (
          <Request key={w.id + ':' + w.revision} w={w} products={products.data?.products ?? []} />
        ))}
      {!!items && items.length > 1 && (
        <Sheet>
          <Stack direction="row" gap={0.5} flexWrap="wrap">
            {Object.entries({
              all: 'All',
              brief: 'Briefs & quotes',
              work: 'In delivery',
              closed: 'Closed',
            }).map(([id, label]) => (
              <Button
                key={id}
                variant={filter === id ? 'contained' : 'text'}
                onClick={() => set(id)}
              >
                {label}
              </Button>
            ))}
          </Stack>
          {filtered?.length ? (
            <WorkRows items={filtered} />
          ) : (
            <Caption>No requests in this view.</Caption>
          )}
        </Sheet>
      )}
    </>
  );
}
