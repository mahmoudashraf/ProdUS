import { Alert, Box, Button, Chip, MenuItem, Stack, TextField, Typography } from '@mui/material';
import {
  IconArrowRight,
  IconCheck,
  IconArrowsExchange,
  IconMessage,
  IconArrowDownRight,
} from '@tabler/icons-react';
import { useState } from 'react';

import { Caption, Trouble } from './Fields';
import { displayDate, useTalent, useSave } from './model';
import { Person } from './Network';

type Activity = {
  revision: number;
  role: 'OWNER' | 'LEAD' | 'REVIEWER';
  action: string;
  note: string | null;
  recorded: string;
};
export type Handoff = {
  id: string;
  revision: number;
  role: Activity['role'];
  state: string;
  goal: string;
  leadTask: string | null;
  reviewTask: string | null;
  lead: string | null;
  reviewer: string | null;
  leadAccepted: boolean;
  reviewAccepted: boolean;
  canDeliver: boolean;
  events: Activity[];
};
type Task = { id: string; expert: string; task: string; state: string };
const labels: Record<string, string> = {
  PROPOSED: 'Awaiting agreement',
  WORKING: 'With lead',
  REVIEW: 'With reviewer',
  READY: 'Ready to combine',
  DELIVERED: 'With owner',
  ACCEPTED: 'Delivery accepted',
  CLOSED: 'Closed',
};
const activity: Record<string, string> = {
  PASS: 'Handoff',
  CHECK: 'Review complete',
  REVISE: 'Changes requested',
  DELIVER: 'Joint delivery',
  MESSAGE: 'Note',
  ACCEPT: 'Delivery accepted',
  CHANGES: 'Evidence returned privately',
  WITHDRAWN: 'Withdrew',
  CLOSE: 'Closed',
  REMOVED: 'Contributor removed',
};
const roleNames = { OWNER: 'Owner', LEAD: 'Lead', REVIEWER: 'Reviewer' };

function Propose({ path, options, close }: { path: string; options: Task[]; close: () => void }) {
  const [id] = useState(() => crypto.randomUUID());
  const [lead, choose] = useState('');
  const [reviewer, select] = useState('');
  const [goal, setGoal] = useState('');
  const save = useSave();
  const eligible = (id: string) => options.some(t => t.id === id);
  const ready =
    eligible(lead) && eligible(reviewer) && lead !== reviewer && goal.trim() && !save.isPending;
  return (
    <Stack
      component="form"
      gap={1.5}
      onSubmit={event => {
        event.preventDefault();
        if (ready)
          save.mutate(
            { path, data: { id, lead, reviewer, goal: goal.trim() } },
            { onSuccess: close }
          );
      }}
      sx={{ py: 1 }}
    >
      <Typography variant="h4">Pair two contributions</Typography>
      <Caption>
        Both experts see the goal. Once both agree, they share names and handoff notes with each
        other and you. Evidence stays private.
      </Caption>
      <Stack gap={1.5} direction={{ xs: 'column', sm: 'row' }}>
        <TextField
          fullWidth
          select
          required
          label="Handoff lead"
          value={eligible(lead) ? lead : ''}
          onChange={e => {
            choose(e.target.value);
            if (e.target.value === reviewer) select('');
          }}
        >
          {options.map(t => (
            <MenuItem key={t.id} value={t.id}>
              {t.expert}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          fullWidth
          select
          required
          label="Peer reviewer"
          value={eligible(reviewer) ? reviewer : ''}
          onChange={e => select(e.target.value)}
        >
          {options
            .filter(t => t.id !== lead)
            .map(t => (
              <MenuItem key={t.id} value={t.id}>
                {t.expert}
              </MenuItem>
            ))}
        </TextField>
      </Stack>
      <TextField
        required
        value={goal}
        onChange={e => setGoal(e.target.value)}
        label="Shared goal"
        multiline
        minRows={2}
        inputProps={{ maxLength: 420 }}
        placeholder="What should the lead pass on and the reviewer check?"
      />
      <Trouble error={save.error} />
      <Stack direction="row" flexWrap="wrap" gap={1}>
        <Button type="submit" variant="contained" disabled={!ready}>
          Propose handoff
        </Button>
        <Button onClick={close} disabled={save.isPending}>
          Cancel
        </Button>
      </Stack>
    </Stack>
  );
}

function Partners({ pair: h }: { pair: Handoff }) {
  if (!h.lead || !h.reviewer)
    return <Typography variant="subtitle1">Your role: {roleNames[h.role]}</Typography>;
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0,1fr) auto minmax(0,1fr)',
        gap: 1,
        alignItems: 'center',
      }}
    >
      {(
        [
          ['LEAD', h.lead],
          ['REVIEWER', h.reviewer],
        ] as const
      ).map(([role, name]) => (
        <Box key={role} sx={{ display: 'contents' }}>
          {role === 'REVIEWER' && <IconArrowRight aria-hidden size={18} />}
          <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
            <Person person={{ name }} size={32} />
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="subtitle1">{name}</Typography>
              <Caption>
                {roleNames[role]}
                {role === h.role ? ' (you)' : ''}
              </Caption>
            </Box>
          </Stack>
        </Box>
      ))}
    </Box>
  );
}
function Note({ event: e, pair: h }: { event: Activity; pair: Handoff }) {
  const title = e.role === 'OWNER' ? 'Owner' : e.role === 'LEAD' ? h.lead : h.reviewer;
  return (
    <Box
      sx={{
        pl: 1.5,
        borderLeft: 3,
        borderColor:
          e.action === 'CHECK'
            ? 'success.main'
            : e.action === 'MESSAGE'
              ? 'divider'
              : 'primary.main',
      }}
    >
      <Caption>
        {title} · {activity[e.action]} · {displayDate(e.recorded)}
      </Caption>
      {e.note && <Typography sx={{ whiteSpace: 'pre-wrap' }}>{e.note}</Typography>}
    </Box>
  );
}

function Thread({ pair: h, open = true }: { pair: Handoff; open?: boolean }) {
  const save = useSave();
  const [note, setNote] = useState('');
  const owner = h.role === 'OWNER',
    lead = h.role === 'LEAD';
  const closed = ['ACCEPTED', 'CLOSED'].includes(h.state) || !open;
  const pending = h.state === 'PROPOSED';
  const joined = lead ? h.leadAccepted : h.reviewAccepted;
  const send = (action: string, withNote = false) =>
    save.mutate(
      {
        path: 'contributions/handoffs/' + h.id,
        data: { revision: h.revision, action, ...(withNote ? { note: note.trim() } : {}) },
      },
      { onSuccess: () => setNote('') }
    );
  const pass = lead && h.state === 'WORKING';
  const check = h.role === 'REVIEWER' && h.state === 'REVIEW';
  const deliver = lead && h.state === 'READY';
  const review = owner && h.state === 'DELIVERED';
  const history = h.events.filter(e => e.note || e.action === 'CHANGES');
  const locked = !note.trim() || save.isPending;
  const ready = pass || check || deliver;
  const lastDelivery = history.filter(e => e.action === 'DELIVER').at(-1);
  // Keep the actual delivery in view for the owner's decision even after later comments.
  const current = history.filter(
    e => e.revision > h.revision - 3 || (review && e === lastDelivery)
  );
  const past = history.filter(e => !current.includes(e));
  return (
    <Stack
      component="section"
      aria-label="Shared handoff"
      gap={1.5}
      sx={{ borderBlock: 1, borderColor: 'divider', py: 2, overflowWrap: 'anywhere', minWidth: 0 }}
    >
      <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center">
        <IconArrowsExchange size={22} />
        <Typography variant="h4" flex={1} minWidth={90}>
          Handoff
        </Typography>
        <Chip
          size="small"
          color={h.state === 'ACCEPTED' ? 'success' : closed ? 'default' : 'info'}
          label={labels[h.state]}
        />
      </Stack>
      <Typography fontWeight={500}>{h.goal}</Typography>
      <Partners pair={h} />
      {!pending && !closed && (
        <Stack direction="row" gap={0.75}>
          {['Pass', 'Check', 'Deliver', 'Accept'].map((title, i) => {
            const step = ['WORKING', 'REVIEW', 'READY', 'DELIVERED'].indexOf(h.state);
            return (
              <Box
                key={title}
                sx={{
                  flex: 1,
                  borderTop: 3,
                  pt: 0.5,
                  borderColor: i < step ? 'success.main' : i === step ? 'primary.main' : 'divider',
                }}
              >
                <Typography
                  variant="caption"
                  color={i === step ? 'primary.main' : 'text.secondary'}
                  fontWeight={i === step ? 700 : 400}
                >
                  {title}
                </Typography>
              </Box>
            );
          })}
        </Stack>
      )}
      {past.length > 0 && (
        <details>
          <summary>Earlier notes ({past.length})</summary>
          <Stack gap={1.25} mt={1}>
            {past.map(e => (
              <Note key={e.revision} pair={h} event={e} />
            ))}
          </Stack>
        </details>
      )}
      {current.map(e => (
        <Note key={e.revision} pair={h} event={e} />
      ))}
      {!closed && pending && (
        <>
          <Caption>
            {[h.leadAccepted, h.reviewAccepted].filter(Boolean).length} of 2 agreed. Names and
            shared notes become visible to both experts and the owner when both agree. Evidence
            stays private.
          </Caption>
          {!owner && !joined && (
            <Button
              variant="contained"
              sx={{ alignSelf: 'start' }}
              disabled={save.isPending}
              onClick={() => send('JOIN')}
            >
              Join handoff
            </Button>
          )}
        </>
      )}
      {!closed && !pending && (
        <>
          {h.state === 'READY' && !h.canDeliver && (
            <Alert severity="info">
              Both experts need to submit their own evidence before the lead can deliver.
            </Alert>
          )}
          {review && (
            <Button
              variant="contained"
              disabled={save.isPending || !h.canDeliver}
              startIcon={<IconCheck size={18} />}
              onClick={() => send('ACCEPT')}
            >
              Accept joint delivery
            </Button>
          )}
          <TextField
            label="Shared note"
            multiline
            minRows={2}
            inputProps={{ maxLength: 900 }}
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder={
              pass
                ? 'What is ready for review?'
                : check
                  ? 'What did you check?'
                  : deliver
                    ? 'Summarize the joint result'
                    : review
                      ? 'Any changes needed?'
                      : 'Add a question or update'
            }
            helperText="Visible to both experts and the owner."
          />
          <Stack direction="row" gap={1} flexWrap="wrap">
            {ready && (
              <Button
                variant="contained"
                disabled={locked || (deliver && !h.canDeliver)}
                onClick={() => send(pass ? 'PASS' : check ? 'CHECK' : 'DELIVER', true)}
              >
                {pass
                  ? 'Pass to reviewer'
                  : check
                    ? 'Complete peer review'
                    : 'Submit joint delivery'}
              </Button>
            )}
            {(check || review) && (
              <Button color="warning" disabled={locked} onClick={() => send('REVISE', true)}>
                Return to lead
              </Button>
            )}
            <Button
              startIcon={<IconMessage size={17} />}
              disabled={locked}
              onClick={() => send('MESSAGE', true)}
            >
              Post note
            </Button>
          </Stack>
        </>
      )}
      <Trouble error={save.error} />
      {!closed && (
        <details>
          <summary>
            {owner ? 'End handoff' : pending && !joined ? 'Decline handoff' : 'Leave handoff'}
          </summary>
          <Caption>
            This closes the shared thread for both experts. Individual tasks continue.
          </Caption>
          <Button color="error" disabled={save.isPending} onClick={() => send('CLOSE')}>
            Close shared thread
          </Button>
        </details>
      )}
    </Stack>
  );
}

export const ownerPath = (id: string) => 'contributions/milestones/' + id + '/handoffs';
export function JointDelivery({
  milestone,
  items,
  pairs,
  open,
}: {
  milestone: string;
  items: Task[];
  pairs: Handoff[];
  open: boolean;
}) {
  const [creating, setCreating] = useState(false);
  const active = pairs.filter(h => h.state !== 'CLOSED' && h.state !== 'ACCEPTED');
  const past = pairs.filter(h => !active.includes(h));
  const options = items.filter(
    t =>
      ['ACTIVE', 'CHANGES', 'SUBMITTED'].includes(t.state) &&
      !pairs.some(h => h.state !== 'CLOSED' && (h.leadTask === t.id || h.reviewTask === t.id))
  );
  return (
    <>
      {active.map(h => (
        <Thread key={h.id} pair={h} open={open} />
      ))}
      {open &&
        options.length >= 2 &&
        (creating ? (
          <Propose path={ownerPath(milestone)} options={options} close={() => setCreating(false)} />
        ) : (
          <Button
            startIcon={<IconArrowDownRight size={18} />}
            sx={{ alignSelf: 'start' }}
            onClick={() => setCreating(true)}
          >
            Set up handoff
          </Button>
        ))}
      {past.length > 0 && (
        <details>
          <summary>Past handoffs ({past.length})</summary>
          {past.map(h => (
            <Thread key={h.id} pair={h} open={false} />
          ))}
        </details>
      )}
    </>
  );
}
export function MyHandoff({ task }: { task: string }) {
  const pairs = useTalent<Handoff[]>('contributions/' + task + '/handoffs');
  if (pairs.error)
    return <Alert severity="warning">Shared notes unavailable. Refresh to check again.</Alert>;
  return pairs.data?.map(h => <Thread key={h.id} pair={h} />) ?? null;
}
