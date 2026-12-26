'use client';
import { Alert, Button, MenuItem, Stack, TextField } from '@mui/material';
import { IconCalendar } from '@tabler/icons-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';

import useAuth from '@/hooks/useAuth';

import { formatLabel } from '../platform/PlatformComponents';

import { networkApi } from './api';
import { ownTrial, dueDate } from './networkModel';
import { trialActionsForStatus, displayName, type TrialAction } from './networkPresentation';
import { Screen, State, Note, Empty, Row, root } from './NetworkUI';
import { chooser, NoTeam } from './TeamHome';
import type { TrialPayload, TrialCollaboration } from './types';
import { useTeams } from './useNetwork';
const path = root + '/trials';
function dates(t: TrialCollaboration) {
  return [t.proposedStartDate, t.proposedEndDate].filter(Boolean).map(dueDate).join(' to ');
}
export function NetworkTrialsPage() {
  const params = useSearchParams();
  const id = params?.get('team');
  const trial = params?.get('trial');
  const creating = params?.get('new') === 'yes';
  const base = path + (id ? '?team=' + encodeURIComponent(id) : '');
  const to = (key: string) => base + (id ? '&' : '?') + key;
  const { user } = useAuth();
  const client = useQueryClient();
  const router = useRouter();
  const teams = useTeams();
  const team = teams.data?.find(t => t.id === id);
  const list = useQuery({
    queryKey: ['network', 'trials', user?.id],
    queryFn: networkApi.trials,
    retry: false,
  });
  const items =
    list.data?.filter(
      t =>
        (!id || t.team?.id === id) &&
        (ownTrial(t, user?.id, user?.role) || teams.data?.some(x => x.id === t.team?.id))
    ) || [];
  const row = items.find(t => t.id === trial);
  const create = useMutation({
    mutationFn: (d: TrialPayload) => networkApi.createTrial(d),
    onSuccess: async t => {
      await client.invalidateQueries({ queryKey: ['network', 'trials'] });
      router.replace(to('trial=' + t.id));
    },
  });
  const change = useMutation({
    mutationFn: (action: TrialAction) => networkApi.updateTrial(row!.id, action),
    onSuccess: () => client.invalidateQueries({ queryKey: ['network', 'trials'] }),
  });
  const [cancel, setCancel] = useState('');
  return (
    <Screen
      title={creating ? 'Propose a trial' : row?.title || 'Trial collaborations'}
      parent={creating || trial ? base : team ? root + '?team=' + id : chooser}
      back={creating || trial ? 'Trials' : team?.name || 'My teams'}
      action={
        !creating &&
        !trial &&
        (!id || team) && (
          <Button variant="contained" component={Link} href={to('new=yes')}>
            Propose a trial
          </Button>
        )
      }
    >
      <State query={teams} label="your teams">
        {id && !team ? (
          <NoTeam />
        ) : creating ? (
          <Stack
            component="form"
            gap={2}
            onSubmit={e => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              const value = (k: string) => String(data.get(k) || '').trim();
              const teamId = team?.id || value('team');
              if (value('title') && (!teamId || teams.data?.some(t => t.id === teamId)))
                create.mutate({
                  title: value('title'),
                  teamId: teamId || undefined,
                  scope: value('scope'),
                  proposedStartDate: value('start') || undefined,
                  proposedEndDate: value('end') || undefined,
                });
            }}
          >
            {team ? (
              <Note title="Team">{team.name}</Note>
            ) : (
              <TextField select label="Team" name="team" defaultValue="">
                <MenuItem value="">No team</MenuItem>
                {teams.data?.map(t => (
                  <MenuItem key={t.id} value={t.id}>
                    {t.name}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <TextField label="Title" name="title" required />
            <TextField multiline minRows={3} label="Scope" name="scope" />
            <TextField
              label="Start date"
              name="start"
              type="date"
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <TextField
              label="End date"
              name="end"
              type="date"
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <Button variant="contained" disabled={create.isPending} type="submit">
              Create trial
            </Button>
          </Stack>
        ) : (
          <State query={list} label="trials">
            {trial ? (
              row ? (
                <>
                  <Note title={formatLabel(row.status)}>
                    {[row.team?.name, displayName(row.initiatedBy?.email), dates(row)]
                      .filter(Boolean)
                      .join(' · ')}
                  </Note>
                  <Note title="Scope">{row.scope || 'No scope recorded.'}</Note>
                  <Empty>Completing this trial does not create a team.</Empty>
                  {ownTrial(row, user?.id, user?.role) && (
                    <Stack direction="row" flexWrap="wrap" gap={1}>
                      {trialActionsForStatus(row.status).map(a => (
                        <Button
                          key={a.label}
                          color={a.color}
                          variant={a.variant}
                          disabled={change.isPending || !!a.disabled}
                          onClick={() => {
                            if (a.action === 'cancel' && cancel !== row.id) setCancel(row.id);
                            else if (a.action) {
                              setCancel('');
                              change.mutate(a.action);
                            }
                          }}
                        >
                          {a.action === 'cancel'
                            ? cancel === row.id
                              ? 'Confirm cancellation'
                              : 'Cancel trial'
                            : a.action === 'activate'
                              ? 'Start trial'
                              : a.label}
                        </Button>
                      ))}
                      {cancel === row.id && (
                        <Button onClick={() => setCancel('')}>Keep trial</Button>
                      )}
                    </Stack>
                  )}
                </>
              ) : (
                <Empty>This trial is unavailable.</Empty>
              )
            ) : (
              <div>
                {items.map(t => (
                  <Row
                    key={t.id}
                    title={t.title}
                    icon={<IconCalendar />}
                    href={to('trial=' + t.id)}
                    hint={[formatLabel(t.status), t.team?.name, dates(t)]
                      .filter(Boolean)
                      .join(' · ')}
                  />
                ))}
                {!items.length && <Empty>No trials yet.</Empty>}
              </div>
            )}
          </State>
        )}
      </State>
      {(create.isError || change.isError) && (
        <Alert severity="warning">The trial could not be updated.</Alert>
      )}
    </Screen>
  );
}
