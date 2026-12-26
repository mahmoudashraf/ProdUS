'use client';
import { Alert, Button, Stack, TextField, Typography } from '@mui/material';
import { IconClipboardCheck } from '@tabler/icons-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import useAuth from '@/hooks/useAuth';

import { getJson, putJson } from '../platform/api';
import { money } from '../platform/journey/journey';
import { formatLabel } from '../platform/PlatformComponents';
import type { Team, SupportRequest, QuoteProposal } from '../platform/types';

import { dueDate } from './networkModel';
import { Screen, Empty, Row, Note, State, root } from './NetworkUI';

export function TeamTask({
  team,
  id,
  kind,
  fromList,
}: {
  fromList: boolean;
  team: Team;
  id: string;
  kind: 'support' | 'proposal';
}) {
  const { user } = useAuth();
  const support = kind === 'support';
  const query = useQuery({
    queryKey: ['network', support ? 'support' : 'proposals', user?.id],
    queryFn: () =>
      getJson<(SupportRequest | QuoteProposal)[]>(
        support ? '/commerce/support-requests' : '/commerce/proposals'
      ),
    retry: false,
  });
  const home = root + '?team=' + team.id;
  const list = home + '&list=' + kind;
  const heading = support ? 'All support requests' : 'All proposals';
  const [filter, setFilter] = useState('');
  if (!id) {
    const rows =
      query.data?.filter(
        r =>
          r.team?.id === team.id &&
          [r.title, formatLabel(r.status)]
            .join(' ')
            .toLowerCase()
            .includes(filter.trim().toLowerCase())
      ) || [];
    return (
      <Screen title={heading} back={team.name} parent={home}>
        <State query={query} label={heading.toLowerCase()}>
          <TextField
            label="Search by title or status"
            type="search"
            value={filter}
            onChange={e => setFilter(e.target.value)}
          />
          <div>
            {rows.map(r => (
              <Row
                key={r.id}
                href={list + '&' + kind + '=' + encodeURIComponent(r.id)}
                title={r.title}
                icon={<IconClipboardCheck />}
                hint={[
                  formatLabel(r.status),
                  'priority' in r
                    ? r.workspace?.name
                    : money(r.fixedPriceCents + r.platformFeeCents, r.currency),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              />
            ))}
            {!rows.length && (
              <Empty>{filter ? 'No matching results.' : 'No items for this team.'}</Empty>
            )}
          </div>
        </State>
      </Screen>
    );
  }
  const item = query.isSuccess
    ? query.data.find(t => t.id === id && t.team?.id === team.id)
    : undefined;
  return (
    <Screen
      title={item?.title || (support ? 'Support request' : 'Proposal')}
      back={fromList ? heading : team.name}
      parent={fromList ? list : home}
    >
      <State query={query} label={support ? 'support request' : 'proposal'}>
        {!item ? (
          <Empty>This item is no longer available for this team.</Empty>
        ) : (
          <>
            {'priority' in item ? (
              <Support request={item} />
            ) : (
              <>
                <Note title={formatLabel(item.status)}>
                  {money(item.fixedPriceCents + item.platformFeeCents, item.currency)} including
                  fees · {item.timelineDays} days
                </Note>
                <Note title="Scope">{item.scope || 'No scope provided.'}</Note>
                {item.assumptions && <Note title="Assumptions">{item.assumptions}</Note>}
                <Note title="Platform fee">{money(item.platformFeeCents, item.currency)}</Note>
              </>
            )}
            {!fromList && <Row title={heading} icon={<IconClipboardCheck />} href={list} />}
          </>
        )}
      </State>
    </Screen>
  );
}
function Support({ request }: { request: SupportRequest }) {
  const [note, setNote] = useState('');
  const [editing, edit] = useState(false);
  const cache = useQueryClient();
  const update = useMutation({
    mutationFn: (status: SupportRequest['status']) =>
      putJson('/commerce/support-requests/' + request.id + '/status', {
        status,
        ...(status === 'RESOLVED' ? { resolution: note.trim() } : {}),
      }),
    retry: false,
    onSuccess: async () => {
      edit(false);
      setNote('');
      await cache.invalidateQueries({ queryKey: ['network', 'support'] });
      void cache.invalidateQueries({ queryKey: ['commerce-support-requests'] });
    },
  });
  return (
    <>
      <Note title={request.workspace?.name || 'Support request'}>
        {formatLabel(request.status)} · {formatLabel(request.priority)} priority
      </Note>
      {request.description && <Typography whiteSpace="pre-wrap">{request.description}</Typography>}
      {request.dueOn && (
        <Note title="Due">
          {dueDate(request.dueOn)} · {formatLabel(request.slaStatus)}
        </Note>
      )}
      {request.resolution && <Note title="Resolution">{request.resolution}</Note>}
      {!['CANCELLED', 'RESOLVED'].includes(request.status) && (
        <>
          {editing && (
            <TextField
              multiline
              minRows={3}
              label="What was resolved?"
              value={note}
              onChange={e => setNote(e.target.value)}
            />
          )}
          <Stack direction="row" flexWrap="wrap" gap={1}>
            {editing ? (
              <>
                <Button
                  variant="contained"
                  disabled={!note.trim() || update.isPending}
                  onClick={() => update.mutate('RESOLVED')}
                >
                  Confirm resolution
                </Button>
                <Button disabled={update.isPending} onClick={() => edit(false)}>
                  Cancel
                </Button>
              </>
            ) : (
              <>
                {request.status === 'OPEN' && (
                  <Button
                    variant="contained"
                    disabled={update.isPending}
                    onClick={() => update.mutate('ACKNOWLEDGED')}
                  >
                    Acknowledge
                  </Button>
                )}
                {request.status !== 'IN_PROGRESS' && request.status !== 'OPEN' && (
                  <Button
                    variant="contained"
                    disabled={update.isPending}
                    onClick={() => update.mutate('IN_PROGRESS')}
                  >
                    Start work
                  </Button>
                )}
                <Button variant="outlined" disabled={update.isPending} onClick={() => edit(true)}>
                  Resolve request
                </Button>
              </>
            )}
          </Stack>
          {update.isError && (
            <Alert severity="warning">
              Could not confirm this change. Check the latest request.
            </Alert>
          )}
        </>
      )}
    </>
  );
}
