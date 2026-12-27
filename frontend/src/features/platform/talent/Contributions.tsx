import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  IconButton,
  LinearProgress,
  Stack,
  TextField,
  type TextFieldProps,
  Tooltip,
  Typography,
} from '@mui/material';
import { IconCheck, IconRefresh, IconUserPlus } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';

import type { Milestone } from '../types';

import { Caption, Trouble } from './Fields';
import { JointDelivery, MyHandoff, ownerPath, type Handoff } from './Handoffs';
import { displayDate, useSave, useTalent } from './model';
import { Person } from './Network';
import { SavedChecks } from './SavedChecks';

type Expert = {
  id: string;
  revision: number;
  name: string;
  headline: string;
  skills: string;
  teammate: boolean;
};
type Event = { revision: number; action: string; recorded: string; note: string | null };
type Item = {
  id: string;
  revision: number;
  title: string;
  task: string;
  proof: string;
  expert: string;
  open: boolean;
  state: string;
  participants: number;
  verified: number;
  events: Event[];
};
type Board = { open: boolean; experts: Expert[]; items: Item[] };

const labels: Record<string, string> = {
  INVITED: 'Invited',
  ACTIVE: 'In progress',
  SUBMITTED: 'Ready for review',
  CHANGES: 'Changes requested',
  VERIFIED: 'Verified',
  DECLINED: 'Declined',
  REMOVED: 'Removed',
  WITHDRAWN: 'Withdrawn',
};
const finished = (state: string) => ['REMOVED', 'DECLINED', 'WITHDRAWN'].includes(state);
const route = 'contributions/';

function Invite({
  milestone,
  experts,
  close,
}: {
  milestone: Milestone;
  experts: Expert[];
  close: () => void;
}) {
  const [expert, select] = useState<Expert | null>(null);
  const [id] = useState(() => crypto.randomUUID());
  const [task, setTask] = useState('');
  const [proof, setProof] = useState('');
  const save = useSave();
  const current = experts.find(c => c.id === expert?.id && c.revision === expert.revision);
  return (
    <Stack
      component="form"
      spacing={1.5}
      onSubmit={e => {
        e.preventDefault();
        if (!current || !task.trim() || !proof.trim() || save.isPending) return;
        save.mutate(
          {
            path: route + 'milestones/' + milestone.id,
            data: {
              id,
              profile: current.id,
              profileRevision: current.revision,
              title: milestone.title,
              task,
              proof,
            },
          },
          { onSuccess: close }
        );
      }}
    >
      <Typography variant="h4">Invite an expert</Typography>
      <Caption>
        Only the milestone title, their task, proof requested and team progress are shared. No
        payment, workspace or repository access.
      </Caption>
      <Autocomplete
        options={experts}
        getOptionLabel={p => p.name}
        getOptionKey={p => p.id}
        groupBy={p => (p.teammate ? 'Your teammates' : 'Available providers')}
        value={current ?? null}
        onChange={(_, p) => select(p)}
        renderOption={({ key, ...props }, p) => (
          <li key={key} {...props}>
            <Stack>
              <Typography fontWeight={600}>{p.name}</Typography>
              <Caption>{p.headline}</Caption>
            </Stack>
          </li>
        )}
        renderInput={params => (
          <TextField
            {...(params as TextFieldProps)}
            size="medium"
            required
            label="Available expert"
          />
        )}
      />
      {current && (
        <Caption>
          {current.teammate ? 'Teammate · ' : ''}
          {current.skills}
        </Caption>
      )}
      <TextField
        required
        label="Their contribution"
        placeholder="Compare report load times"
        inputProps={{ maxLength: 180 }}
        value={task}
        onChange={e => setTask(e.target.value)}
      />
      <TextField
        required
        label="Proof needed"
        placeholder="Return timings from three runs on the same device."
        inputProps={{ maxLength: 500 }}
        multiline
        minRows={2}
        value={proof}
        onChange={e => setProof(e.target.value)}
      />
      <Trouble error={save.error} />
      <Stack direction="row" gap={1} flexWrap="wrap">
        <Button
          variant="contained"
          type="submit"
          disabled={!current || !task.trim() || !proof.trim() || save.isPending}
        >
          Send invitation
        </Button>
        <Button disabled={save.isPending} onClick={close}>
          Cancel
        </Button>
      </Stack>
    </Stack>
  );
}

function RecordLine({ event }: { event: Event }) {
  const title =
    event.action === 'SUBMIT'
      ? 'Submitted evidence'
      : event.action === 'VERIFY'
        ? 'Owner verification'
        : 'Requested changes';
  return (
    <Box
      sx={{
        borderLeft: 3,
        borderColor: event.action === 'VERIFY' ? 'success.main' : 'divider',
        pl: 1.5,
      }}
    >
      <Caption>
        {title} · {displayDate(event.recorded)}
      </Caption>
      <Typography sx={{ whiteSpace: 'pre-line' }}>{event.note}</Typography>
    </Box>
  );
}

function Contribution({
  item,
  owner = false,
  paired = false,
}: {
  item: Item;
  owner?: boolean;
  paired?: boolean;
}) {
  const save = useSave();
  const [note, setNote] = useState('');
  const { state } = item;
  const invited = state === 'INVITED';
  const review = owner && state === 'SUBMITTED';
  const submit = !owner && ['ACTIVE', 'CHANGES'].includes(state);
  const verified = state === 'VERIFIED';
  const send = (action: string) =>
    save.mutate({
      path: route + item.id,
      data: {
        action,
        revision: item.revision,
        ...(['SUBMIT', 'VERIFY', 'REVISE'].includes(action) ? { note: note.trim() } : {}),
      },
    });
  const notes = item.events.filter(e => e.note);
  const visible = verified || state === 'CHANGES' ? 2 : 1;
  const history = notes.slice(0, -visible);
  return (
    <Stack
      component="article"
      aria-label={item.task}
      gap={1.5}
      sx={{ py: 2.5, borderTop: 1, borderColor: 'divider', minWidth: 0 }}
    >
      <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
        {owner && <Person size={36} person={{ name: item.expert }} />}
        <Typography fontWeight={650} flex={1} minWidth={100}>
          {owner ? item.expert : item.title}
        </Typography>
        <Chip
          size="small"
          color={
            verified ? 'success' : review || invited || state === 'CHANGES' ? 'warning' : 'default'
          }
          label={labels[state]}
        />
      </Stack>
      <Box>
        <Typography variant="h4" mb={0.5}>
          {item.task}
        </Typography>
        <Typography>
          <strong>Proof needed: </strong>
          {item.proof}
        </Typography>
      </Box>
      {!owner && item.participants > 0 && (
        <Caption>
          Shared milestone · {item.verified} of {item.participants} contributions verified
        </Caption>
      )}
      {!owner && !invited && item.open && !verified && <MyHandoff task={item.id} />}
      {history.length > 0 && (
        <details>
          <summary>Earlier evidence and feedback ({history.length})</summary>
          <Stack gap={1.5} mt={1}>
            {history.map(e => (
              <RecordLine key={e.revision} event={e} />
            ))}
          </Stack>
        </details>
      )}
      {notes.slice(-visible).map(event => (
        <RecordLine key={event.revision} event={event} />
      ))}
      {!owner && invited && (
        <Caption>
          Voluntary contribution. Accepting reserves one opening. No paid agreement or workspace
          access.
        </Caption>
      )}
      {item.open && (review || submit) && (
        <TextField
          required
          label={review ? 'Review note' : 'Your evidence'}
          multiline
          minRows={2}
          placeholder={
            review
              ? 'What did you check or what needs changing?'
              : 'What did you test and what did you observe?'
          }
          inputProps={{ maxLength: 1600 }}
          value={note}
          onChange={e => setNote(e.target.value)}
        />
      )}
      <Trouble error={save.error} />
      {item.open && !verified && !finished(state) && (
        <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
          {invited && !owner && (
            <>
              <Button variant="contained" disabled={save.isPending} onClick={() => send('ACCEPT')}>
                Accept contribution
              </Button>
              <Button disabled={save.isPending} onClick={() => send('DECLINE')}>
                Decline
              </Button>
            </>
          )}
          {submit && (
            <Button
              variant="contained"
              disabled={!note.trim() || save.isPending}
              onClick={() => send('SUBMIT')}
            >
              {state === 'CHANGES' ? 'Resubmit evidence' : 'Submit evidence'}
            </Button>
          )}
          {review && (
            <>
              {paired ? (
                <Caption>Accept or close the handoff before individual verification.</Caption>
              ) : (
                <Button
                  variant="contained"
                  startIcon={<IconCheck size={17} />}
                  disabled={!note.trim() || save.isPending}
                  onClick={() => send('VERIFY')}
                >
                  Verify contribution
                </Button>
              )}
              <Button
                variant="outlined"
                disabled={!note.trim() || save.isPending}
                onClick={() => send('REVISE')}
              >
                Request changes
              </Button>
            </>
          )}
          {!owner && state === 'SUBMITTED' && <Caption>Waiting for owner review</Caption>}
          {owner && invited && (
            <Button disabled={save.isPending} onClick={() => send('REMOVE')}>
              Cancel invitation
            </Button>
          )}
          {!invited && (
            <details>
              <summary>{owner ? 'Remove expert' : 'Withdraw'}</summary>
              <Caption>This closes the contribution and keeps its history with the owner.</Caption>
              <Button
                color="error"
                disabled={save.isPending}
                onClick={() => send(owner ? 'REMOVE' : 'WITHDRAW')}
              >
                {owner ? 'Remove from milestone' : 'Withdraw contribution'}
              </Button>
            </details>
          )}
        </Stack>
      )}
    </Stack>
  );
}

function Refresh({ reload }: { reload: () => void }) {
  return (
    <Tooltip title="Refresh contributions">
      <IconButton aria-label="Refresh contributions" onClick={() => reload()}>
        <IconRefresh size={18} />
      </IconButton>
    </Tooltip>
  );
}

function List({ items, owner = false }: { items: Item[]; owner?: boolean }) {
  return items.map(item => (
    <Contribution key={item.id + ':' + item.revision} item={item} owner={owner} />
  ));
}

export function SharedMilestone({ milestone }: { milestone: Milestone }) {
  const board = useTalent<Board>(route + 'milestones/' + milestone.id);
  const pairs = useTalent<Handoff[]>(ownerPath(milestone.id), !!board.data?.items.length);
  const reload = () => {
    void board.refetch();
    if (board.data?.items.length) void pairs.refetch();
  };
  const [adding, setAdding] = useState(false);
  if (board.error)
    return (
      <Alert severity="warning" action={<Refresh reload={reload} />}>
        Contributions unavailable
      </Alert>
    );
  if (!board.data) return <LinearProgress />;
  const { items, experts, open } = board.data;
  const current = items.filter(i => !finished(i.state));
  const past = items.filter(i => finished(i.state));
  const verified = current.filter(i => i.state === 'VERIFIED').length;
  return (
    <Stack gap={1.25}>
      <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
        <Typography variant="h3" flex={1}>
          Expert contributions
        </Typography>
        <Refresh reload={reload} />
        {open && !adding && (
          <Button
            startIcon={<IconUserPlus size={17} />}
            variant="outlined"
            onClick={() => setAdding(true)}
          >
            Invite expert
          </Button>
        )}
      </Stack>
      <SavedChecks milestone={milestone.id} open={open} />
      {current.length > 0 ? (
        <>
          <LinearProgress
            aria-label="Contributions verified"
            variant="determinate"
            color="success"
            value={(100 * verified) / current.length}
            sx={{ height: 6, borderRadius: 1, bgcolor: 'action.hover' }}
          />
          <Caption>
            {verified} of {current.length} verified
            {current.some(i => i.state === 'INVITED') ? ' · Includes pending invitations' : ''}
          </Caption>
          {verified === current.length && (
            <Alert severity="success">
              All contributions verified. Milestone acceptance is separate.
            </Alert>
          )}
        </>
      ) : (
        open &&
        !adding && <Caption>Invite people to check different parts of this milestone.</Caption>
      )}
      {pairs.data
        ?.filter(
          p =>
            p.state === 'ACCEPTED' &&
            current.some(i => i.id === p.leadTask && i.state === 'VERIFIED') &&
            current.some(i => i.id === p.reviewTask && i.state === 'VERIFIED')
        )
        .map(h => (
          <Button
            key={h.id}
            component={Link}
            sx={{ alignSelf: 'start' }}
            href={'/experts?view=knowledge&section=mine&new=EXAMPLE&delivery=' + h.id}
          >
            Draft a team lesson{pairs.data.length > 1 ? ' · ' + h.lead + ' and ' + h.reviewer : ''}
          </Button>
        ))}
      {!open && <Caption>This milestone is closed to new contributions.</Caption>}
      {open &&
        adding &&
        (experts.length ? (
          <Invite milestone={milestone} experts={experts} close={() => setAdding(false)} />
        ) : (
          <Alert severity="info" action={<Button onClick={() => setAdding(false)}>Close</Button>}>
            No other verified experts are available right now.
          </Alert>
        ))}
      {pairs.error ? (
        <Alert severity="warning">Handoffs unavailable. Refresh to check again.</Alert>
      ) : (
        pairs.data && (
          <JointDelivery milestone={milestone.id} items={current} pairs={pairs.data} open={open} />
        )
      )}
      {current.map(item => (
        <Contribution
          key={item.id + ':' + item.revision}
          item={item}
          owner
          paired={
            !pairs.data ||
            !!pairs.error ||
            pairs.data.some(
              h =>
                !['ACCEPTED', 'CLOSED'].includes(h.state) &&
                (h.leadTask === item.id || h.reviewTask === item.id)
            )
          }
        />
      ))}
      {past.length > 0 && (
        <details>
          <summary>Past invitations and withdrawals ({past.length})</summary>
          <List items={past} owner />
        </details>
      )}
    </Stack>
  );
}

export function MyContributions() {
  const client = useQueryClient();
  const selected = useSearchParams()?.get('contribution');
  const mine = useTalent<Item[]>(route + 'mine');
  if (mine.error)
    return (
      <Alert severity="warning" action={<Refresh reload={mine.refetch} />}>
        Contributions unavailable
      </Alert>
    );
  if (!mine.data) return <LinearProgress />;
  const items = mine.data.filter(i => !selected || i.id === selected);
  if (!items.length && !selected) return null;
  const active = items.filter(i => i.state !== 'VERIFIED');
  const verified = items.filter(i => i.state === 'VERIFIED');
  return (
    <Stack
      sx={{
        bgcolor: 'background.paper',
        px: { xs: 2, sm: 3 },
        py: 2,
        borderBlock: 1,
        borderColor: 'divider',
      }}
    >
      <Stack direction="row" alignItems="center" mb={1} gap={1} flexWrap="wrap">
        <Typography variant="h3" flex={1}>
          Milestone contributions
        </Typography>
        {selected && (
          <Button component={Link} href="/experts?view=workspace">
            All work
          </Button>
        )}
        <Refresh
          reload={() => {
            void client.invalidateQueries({ queryKey: ['talent'] });
          }}
        />
      </Stack>
      {!items.length && <Caption>This invitation or contribution is no longer available.</Caption>}
      <List items={active} />
      {verified.length > 0 &&
        (selected ? (
          <List items={verified} />
        ) : (
          <details>
            <summary>Verified contributions ({verified.length})</summary>
            <List items={verified} />
          </details>
        ))}
    </Stack>
  );
}
