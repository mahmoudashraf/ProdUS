import {
  Alert,
  Button,
  Checkbox,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useState } from 'react';

import { Capacity, duration } from './Capacity';
import { Form, type Input } from './Controls';
import { type Context, type Entry, type Fields, last, title, today } from './journey';
import { inScope } from './Outcomes';
import { FollowUp, Observations } from './ReleaseReview';

const releases = ['limited-pilot', 'proceed'];

export function Release(ctx: Context) {
  const { j, go, page } = ctx;
  const scope = last(j, 'goal');
  const current = inScope(j, 'decision');
  if (j.closed || ['stop', 'withdraw'].includes(String(current?.data.outcome))) {
    return (
      <Stack alignItems="flex-start">
        <Typography>This decision is closed. The original record is in your history.</Typography>
        <Button onClick={() => go('goal')}>Set a new goal</Button>
      </Stack>
    );
  }
  if (page === 'followup') {
    if (!scope || !current || current.data.target !== scope.data.revision)
      return <Button onClick={() => go('decision')}>Record the new baseline</Button>;
    return <FollowUp key={current.version} {...ctx} decision={current} />;
  }
  return <Decision key={j.version} {...ctx} previous={current} />;
}

function Decision({ j, go, save, busy, previous }: Context & { previous: Entry | undefined }) {
  const [outcome, choose] = useState('hold');
  const [remind, setRemind] = useState(false);
  const [error, setError] = useState('');
  const scope = last(j, 'goal');
  const since = scope?.version ?? 0;
  const latest = j.entries.find(
    e =>
      e.version === j.recovery?.version &&
      e.version > since &&
      e.kind === 'fact' &&
      e.data.topic === 'recovery'
  );
  const recovery = scope && j.recovery?.confirmed ? latest : undefined;
  const costs = inScope(j, 'costs');
  const base = costs?.data.base as Fields | undefined;
  const over = Number(base?.over);
  const release = releases.includes(outcome);
  const blockers = j.releaseScope?.blockers ?? 0;
  const close = outcome === 'stop' || outcome === 'withdraw';
  const options = ['hold', 'narrow', 'stop'];
  if (recovery) {
    options.push('limited-pilot');
    if (j.outstanding?.length === 0 && !j.releaseScope?.blockers) options.push('proceed');
  }
  if (releases.includes(String(previous?.data.outcome))) options.push('withdraw');

  const fields: Input[] = [['reason', 'Why now?', 'notes']];
  if (!close) {
    fields.push(
      [
        'limits',
        'Limits for customers and support',
        outcome === 'hold' ? 'optional-text' : undefined,
      ],
      ['responder', 'Who responds to a problem?', release ? undefined : 'optional-text']
    );
    if (release) {
      fields.push(
        ['backup', 'Backup responder', 'optional-text'],
        ['rollback', 'How to pause or roll back', 'optional-text'],
        ['volume', 'Maximum customers', 'optional'],
        ['currency', 'Budget currency', ['USD', 'EUR', 'GBP'], inScope(j, 'costs')?.data.currency],
        ['costLimit', 'Monthly cost limit', 'amount']
      );
    }
    fields.push(
      ['exceptions', 'Unresolved risks you accept, or none', release ? undefined : 'optional-text'],
      ['next', 'Review again on', 'date']
    );
  }
  const record = (data: Fields) => {
    if (!scope || !options.includes(outcome)) return;
    if (!close && String(data.next) < today())
      return setError('Choose today or a later review date.');
    if (release && data.volume === 0)
      return setError('Set a positive customer limit or leave it blank.');
    const details = Object.fromEntries(
      Object.entries(data).filter(([, v]) => v !== '' && v != null)
    );
    if (details.costLimit == null) delete details.currency;
    save('decision', {
      ...details,
      scope: scope.version,
      scopeVersion: j.releaseScope?.version,
      target: scope.data.revision,
      outcome,
      ...(outcome === 'withdraw' && { decision: previous?.version }),
      ...(release && { recovery: recovery?.version }),
      confirm: true,
      reminder: !close && remind,
    });
  };
  return (
    <>
      <Alert
        severity={
          blockers || j.scopeChanged || !recovery || over > 0 || Number(base?.overBudget) > 0
            ? 'warning'
            : 'info'
        }
      >
        {j.scopeChanged && <Typography fontWeight={600}>{j.next}</Typography>}
        {blockers > 0 ? (
          <Stack alignItems="flex-start" spacing={0.5}>
            <Typography fontWeight={600}>
              {blockers === 1
                ? 'One launch blocker is still open.'
                : blockers + ' launch blockers are still open.'}
            </Typography>
            <Typography>
              {recovery
                ? 'Resolve before launch, or record the risk for a limited pilot.'
                : 'Resolve before launch. A pilot also needs a recovery check.'}
            </Typography>
            <Button href={'/products/' + j.product + '?tab=findings&view=risks'} sx={{ ml: -1 }}>
              Review findings
            </Button>
          </Stack>
        ) : !recovery ? (
          'Hold for now. There is no confirmed recovery check for this version.'
        ) : over > 0 ? (
          'Narrow the pilot. The expected workload is ' + duration(over) + ' above capacity.'
        ) : Number(base?.overBudget) > 0 ? (
          'Narrow the pilot. Expected costs exceed the budget.'
        ) : j.outstanding?.length ? (
          'Check outstanding tasks before expanding beyond a limited pilot.'
        ) : (
          'Review the evidence and set customer limits before committing to a pilot.'
        )}
      </Alert>
      <Stack spacing={1}>
        {previous && (
          <Typography fontWeight={600}>
            Last decision: {title(String(previous.data.outcome))}
            {previous.data.limits != null && ' · ' + String(previous.data.limits)}
          </Typography>
        )}
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          gap={1}
          flexWrap="wrap"
        >
          {scope && (
            <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
              {String(scope.data.audience)} · {String(scope.data.revision)}
              {!!j.releaseScope?.revisions.length &&
                ' · Connected code: ' +
                  j.releaseScope.revisions.map(rev => rev.slice(0, 8)).join(', ')}
            </Typography>
          )}
          <Button onClick={() => go('goal')}>Change scope</Button>
        </Stack>
      </Stack>
      <TextField
        select
        label={previous ? 'Decision for this review' : 'Decision'}
        helperText="This records your decision. It does not release the product."
        name="outcome"
        value={outcome}
        onChange={e => {
          choose(e.target.value);
          setError('');
          setRemind(false);
        }}
      >
        {options.map(option => (
          <MenuItem key={option} value={option}>
            {option === 'withdraw' ? 'Withdraw decision' : title(option)}
          </MenuItem>
        ))}
      </TextField>
      {close ? (
        <Alert severity="warning">
          This closes the decision and ends reminders. It does not undo work or roll back software.
        </Alert>
      ) : (
        <>
          <Evidence j={j} go={go} />
          <Stack alignItems="flex-start" spacing={0.5}>
            {latest && (
              <Typography>
                Latest recovery check ({String(latest.data.date)}): {String(latest.data.text)}
              </Typography>
            )}
            {!recovery && (
              <>
                <Typography>
                  Add a successful recovery observation for this version before choosing a pilot or
                  launch.
                </Typography>
                <Button onClick={() => go('fact:recovery')}>Record a recovery check</Button>
              </>
            )}
            {!!j.outstanding?.length && (
              <>
                <Typography>
                  {j.outstanding.length === 1
                    ? 'One task still needs proof.'
                    : j.outstanding.length + ' tasks still need proof.'}{' '}
                  Proceed is unavailable.
                </Typography>
                <Button onClick={() => go('proof')}>Check the work</Button>
              </>
            )}
          </Stack>
        </>
      )}
      <Form
        fields={fields}
        memoryKey={'choice:' + since + ':' + (previous?.version ?? 0)}
        action={
          close
            ? outcome === 'stop'
              ? 'Confirm stop'
              : 'Confirm withdrawal'
            : 'Confirm and record decision'
        }
        busy={busy || !scope}
        submit={record}
      >
        {release && (
          <Alert severity="info">
            {title(outcome)} for {String(scope?.data.revision)} only. Unchecked items stay open.
            Monitoring is manual. No live alerts are connected.
          </Alert>
        )}
        {!close && (
          <FormControlLabel
            control={<Checkbox checked={remind} onChange={(_, checked) => setRemind(checked)} />}
            label="Show a reminder here on my review date"
          />
        )}
        {error && <Alert severity="error">{error}</Alert>}
      </Form>
    </>
  );
}

function Evidence({ j, go }: Pick<Context, 'j' | 'go'>) {
  return (
    <>
      <Observations j={j} go={go} />
      <Capacity j={j} go={go} page="decision" />
    </>
  );
}
