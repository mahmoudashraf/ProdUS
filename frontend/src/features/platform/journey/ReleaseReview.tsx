import { Alert, Button, Stack, Typography } from '@mui/material';
import { useState } from 'react';

import { Form, type Input } from './Controls';
import { type Context, type Entry, type Fields, last, money, title, today } from './journey';
import { inScope } from './Outcomes';

const actions: Record<string, [string, string]> = {
  incident: ['Check customer impact', 'fact:incident'],
  workflow: ['Repeat the failed task', 'trial'],
  capacity: ['Review support capacity', 'costs'],
  cost: ['Review costs and revenue', 'costs'],
  retention: ['Investigate lost customers', 'guide'],
  scope: ['Review the customer limit', 'decision'],
};
const measures: Input[] = [
  ['incidents', 'Customer incidents', 'optional'],
  ['attempts', 'Customer task attempts', 'optional'],
  ['failed', 'Failed attempts', 'optional'],
  ['eligible', 'Customers eligible to return', 'optional'],
  ['repeated', 'Customers who came back', 'optional'],
  ['churned', 'Customers lost', 'optional'],
  ['minutes', 'Support time in minutes', 'optional'],
  ['capacity', 'Available minutes for this period', 'optional'],
  ['customers', 'Customers served', 'optional'],
];

export function FollowUp({ j, go, busy, save, decision }: Context & { decision: Entry }) {
  const [error, setError] = useState('');
  const d = decision.data;
  const currency = typeof d.costLimit === 'number' ? String(d.currency) : '';
  const currencyField: Input[] = currency ? [] : [['currency', 'Currency', ['USD', 'EUR', 'GBP']]];
  const compare = (data: Fields) => {
    const date = String(data.date);
    if (date > today() || date < new Date(decision.time).toISOString().slice(0, 10))
      return setError('Use a date from the decision through today.');
    if (
      data.repeated != null &&
      (data.eligible == null || Number(data.repeated) > Number(data.eligible))
    )
      return setError(
        'Enter how many customers had another opportunity, including everyone who returned.'
      );
    if (data.failed != null && data.attempts != null && Number(data.failed) > Number(data.attempts))
      return setError('Failed attempts cannot exceed total attempts.');
    save('followup', {
      ...data,
      decision: decision.version,
      target: d.target,
      currency: data.cost != null || data.revenue != null ? currency || data.currency : undefined,
    });
  };
  return (
    <>
      <Stack spacing={0.5} alignItems="flex-start">
        <Typography fontWeight={600}>
          {title(String(d.outcome))} · {String(d.audience)} · {String(d.target)}
        </Typography>
        {d.limits != null && <Typography>Agreed limits: {String(d.limits)}</Typography>}
        <Typography>
          {typeof d.volume === 'number'
            ? 'Up to ' + d.volume + ' customers'
            : 'No numeric customer cap'}
          {' · '}
          {currency
            ? money(d.costLimit, currency) + ' monthly budget'
            : 'No monthly budget recorded'}
        </Typography>
        <Typography>
          {d.responder != null && 'Responder: ' + String(d.responder) + ' · '}Review{' '}
          {String(d.next)}
        </Typography>
        <Button onClick={() => go('decision')}>Review decision</Button>
      </Stack>
      <Observations j={j} go={go} />
      <Alert severity="info">
        Manual observations only. No live monitoring or billing feed. Leave unmeasured values blank.
        Costs and revenue are totals for the month through the observation date.
      </Alert>
      <Form
        fields={[
          ['date', 'Observed on', 'date', today()],
          ['source', 'Where did these numbers come from?'],
          ...measures,
          ...currencyField,
          ['cost', 'Actual cost' + (currency ? ' (' + currency + ')' : ''), 'amount'],
          ['revenue', 'Actual revenue' + (currency ? ' (' + currency + ')' : ''), 'amount'],
          ['notes', 'What changed?', 'notes'],
        ]}
        memoryKey={'sample:' + decision.version}
        action="Compare with my decision"
        busy={busy}
        submit={compare}
      >
        {error && <Alert severity="error">{error}</Alert>}
      </Form>
    </>
  );
}

export function Observations({ j, go }: Pick<Context, 'j' | 'go'>) {
  const decision = inScope(j, 'decision');
  const latest = last(j, 'followup');
  if (!decision || !latest || latest.data.decision !== decision.version) return null;
  const d = latest.data;
  const signals = Array.isArray(d.signals) ? d.signals : [d.next];
  const links = signals.map(s => actions[String(s)]).filter(link => link !== undefined);
  const values = measures.filter(([key]) => typeof d[key] === 'number');
  const currency = String(d.currency);
  return (
    <Stack spacing={1}>
      <Typography fontWeight={600}>
        Last observation · {String(d.date)} · {String(d.source)}
      </Typography>
      {!!values.length && (
        <Typography>
          {values.map(([key, label]) => label + ': ' + String(d[key])).join(' · ')}
        </Typography>
      )}
      {typeof d.currency === 'string' && (
        <Typography>
          Cost: {money(d.cost, currency)} · Revenue: {money(d.revenue, currency)} · Cash left:{' '}
          {money(d.cash, currency)}
          {Number(d.overBudget) > 0 && ' · ' + money(d.overBudget, currency) + ' over budget'}
        </Typography>
      )}
      {Array.isArray(d.missing) && d.missing.length > 0 && (
        <Typography color="text.secondary">
          Not measured:{' '}
          {d.missing
            .map(key => measures.find(([field]) => field === key)?.[1].toLowerCase() ?? String(key))
            .join(', ')}
          .
        </Typography>
      )}
      {!!links.length && (
        <Alert severity="warning">
          Concerns since this decision
          <Stack direction="row" flexWrap="wrap">
            {links.map(([label, page]) => (
              <Button key={label} onClick={() => go(page)}>
                {label}
              </Button>
            ))}
          </Stack>
        </Alert>
      )}
    </Stack>
  );
}
