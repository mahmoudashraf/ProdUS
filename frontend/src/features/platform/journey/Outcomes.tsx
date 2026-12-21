import ArrowForward from '@mui/icons-material/ArrowForward';
import Download from '@mui/icons-material/Download';
import { Alert, Button, ButtonBase, Stack, Typography } from '@mui/material';
import { useState } from 'react';

import { Form } from './Controls';
import { last, title, today, type Context, type Entry, type Fields, type Journey } from './journey';

export function inScope(j: Journey, kind: string) {
  const e = last(j, kind);
  return e && e.version > (last(j, 'goal')?.version ?? 0) ? e : undefined;
}

export function trialSummary(data: Fields) {
  return (
    data.unaided +
    ' of ' +
    data.attempts +
    ' finished without help. ' +
    data.assisted +
    ' needed help, ' +
    data.failed +
    ' did not finish.'
  );
}

export function CustomerTrial({ j, save, busy, go }: Context) {
  const previous = inScope(j, 'trial');
  const goal = last(j, 'goal')!;
  const [error, setError] = useState('');
  return (
    <>
      <Typography>
        {String(goal.data.audience)} · {String(goal.data.revision)}
      </Typography>
      {previous && (
        <Stack spacing={0.5} sx={{ borderLeft: 3, borderColor: 'divider', pl: 2 }}>
          <Typography fontWeight={600}>
            {String(previous.data.task)} · {String(previous.data.date)}
          </Typography>
          <Typography>{trialSummary(previous.data)}</Typography>
          {previous.data.minutes != null && (
            <Typography>
              {String(previous.data.minutes)} min per task
              {previous.data.baselineMinutes != null &&
                ' vs ' + String(previous.data.baselineMinutes) + ' min before'}
            </Typography>
          )}
          <Button sx={{ alignSelf: 'flex-start' }} onClick={() => go('entry:' + previous.version)}>
            View observation
          </Button>
        </Stack>
      )}
      {error && <Alert severity="warning">{error}</Alert>}
      <Form
        fields={[
          ['task', 'What did customers try to do?', undefined, previous?.data.task],
          ['date', 'Observed on', 'date', today()],
          ['attempts', 'Attempts', 'number'],
          ['completed', 'Finished, with or without help', 'number'],
          ['assisted', 'Of those, how many needed help?', 'number'],
          ['baselineMinutes', 'Previous time per task (minutes, optional)', 'optional'],
          ['minutes', 'Current time per task (minutes, optional)', 'optional'],
          ['supportMinutes', 'Total support time (minutes, optional)', 'optional'],
          ['source', 'Where did you observe this?'],
          ['notes', 'What worked or got in the way?', 'notes'],
          ['defer', 'What can wait? (optional)', 'optional-text'],
        ]}
        submit={d => {
          if (
            !Number(d.attempts) ||
            Number(d.completed) > Number(d.attempts) ||
            Number(d.assisted) > Number(d.completed)
          ) {
            setError(
              'Record at least one attempt. Assisted completions must be part of the completed total, and completions cannot exceed attempts.'
            );
            return;
          }
          if (String(d.date) > today()) {
            setError('Choose today or an earlier observation date.');
            return;
          }
          const record: Fields = { ...d, scope: goal.version };
          if (!record.defer) delete record.defer;
          save('trial', record);
        }}
        action="Save task results"
        busy={busy}
      />
    </>
  );
}

function demand(j: Journey) {
  const test = inScope(j, 'start');
  const result = inScope(j, 'result');
  if (!test) return 'No offer tested yet';
  if (!result || result.version < test.version) return 'Test in progress · due ' + test.data.end;
  const d = result.data;
  if (d.status === 'outside-window') return 'Results outside the agreed dates';
  if (d.status === 'incomplete') return d.reached + ' of ' + d.target + ' reached · incomplete';
  return (
    d.converted +
    ' of ' +
    d.reached +
    ' met the target · ' +
    (d.status === 'limited-trial' ? 'limited trial only' : 'revisit the offer')
  );
}

function capacity(entry?: Entry) {
  if (!entry) return 'Time and cost not estimated';
  const base = entry.data.base as Fields | undefined;
  const stress = entry.data.stress as Fields | undefined;
  if (!base) return 'Missing cost or workload inputs';
  if (Number(base.overBudget) > 0) return 'Over the cash spending limit';
  if (Number(base.over) > 0) return base.over + ' min over capacity';
  if (Number(base.afterTime) < 0) return 'Negative after unpaid time';
  if (!stress) return 'Busy month not estimated';
  if (Number(stress.over) > 0 || Number(stress.afterTime) < 0 || Number(stress.overBudget) > 0)
    return 'At risk in a busy month';
  return 'Within the recorded time and cost limits';
}

export function OutcomeRows({ j, go }: Pick<Context, 'j' | 'go'>) {
  const test = inScope(j, 'start');
  const result = inScope(j, 'result');
  const trial = inScope(j, 'trial');
  const costs = inScope(j, 'costs');
  const rows = [
    {
      label: 'Will they buy?',
      status: demand(j),
      to: !test
        ? 'experiment'
        : result && result.version > test.version
          ? 'entry:' + result.version
          : 'result',
    },
    {
      label: 'Can they finish?',
      status: trial ? trialSummary(trial.data) : 'Customer task not measured',
      to: 'trial',
    },
    { label: 'Can we support them?', status: capacity(costs), to: costs ? 'calculated' : 'costs' },
  ];
  return (
    <Stack component="section" aria-label="Evidence for this decision">
      {rows.map(({ label, status, to }) => (
        <ButtonBase
          key={label}
          onClick={() => go(to)}
          sx={{
            display: 'flex',
            width: '100%',
            gap: 1.5,
            textAlign: 'left',
            py: 1.5,
            borderBottom: 1,
            borderColor: 'divider',
          }}
        >
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={{ xs: 0.4, sm: 2 }}
            sx={{ flex: 1, minWidth: 0 }}
          >
            <Typography fontWeight={600} sx={{ minWidth: 190 }}>
              {label}
            </Typography>
            <Typography color="text.secondary">{status}</Typography>
          </Stack>
          <ArrowForward color="primary" fontSize="small" />
        </ButtonBase>
      ))}
    </Stack>
  );
}

// Keep the downloaded report closed to free-form journal fields, even on an older API.
export function reportText(j: Journey) {
  const s = j.safeSummary;
  if (
    !s ||
    !Number.isFinite(s.asOf) ||
    !['hold', 'limited-pilot', 'proceed', 'narrow', 'stop', 'withdraw', 'revisit'].includes(
      s.outcome
    )
  )
    return '';
  return [
    'ProdUS decision summary',
    'Recorded: ' + new Date(s.asOf).toISOString().slice(0, 10),
    'Owner decision: ' + title(s.outcome),
    'This is not a verified release or an authorization to deploy.',
  ].join('\n');
}

export function DecisionSummary({ j, go, busy, save }: Context) {
  const report = reportText(j);
  const decision = inScope(j, 'decision');
  const canRemind =
    decision &&
    !j.closed &&
    !j.entries.some(e => e.kind === 'followup' && e.version > decision.version);
  if (!report || !decision)
    return <Button onClick={() => go('decision')}>Record a decision</Button>;
  return (
    <>
      <Typography sx={{ whiteSpace: 'pre-line' }}>{report}</Typography>
      <Stack direction="row" gap={1} flexWrap="wrap">
        <Button
          component="a"
          variant="outlined"
          startIcon={<Download />}
          download="decision-summary.txt"
          href={'data:text/plain;charset=utf-8,' + encodeURIComponent(report)}
        >
          Download summary
        </Button>
        <Button onClick={() => go('history')}>Private history</Button>
      </Stack>
      {canRemind && (
        <Stack spacing={1} alignItems="flex-start">
          <Typography>
            Review on {String(decision.data.next)} · In-app reminder {j.reminder ? 'on' : 'off'}
          </Typography>
          <Button
            disabled={busy}
            onClick={() => save('reminder', { enabled: !j.reminder }, 'summary')}
          >
            {j.reminder ? 'Turn off reminder' : 'Remind me when I return'}
          </Button>
        </Stack>
      )}
      {decision && !j.closed && (
        <Button variant="contained" onClick={() => go('followup')}>
          Review pilot results
        </Button>
      )}
    </>
  );
}
