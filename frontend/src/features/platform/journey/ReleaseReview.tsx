import { Alert, Button, Stack, Typography } from '@mui/material';
import { useState } from 'react';

import { Form, type Input } from './Controls';
import { type Context, type Entry, type Fields, last, money, title, today } from './journey';
import { inScope } from './Outcomes';

const actions: Record<string, [string, string]> = {
  incident: ['Check customer impact', 'fact:incident'],
  workflow: ['Review the delivery issue', 'fact:delivery'],
  capacity: ['Review support capacity', 'fact:operations'],
  cost: ['Review budget concern', 'decision'],
  retention: ['Investigate lost customers', 'guide'],
  scope: ['Review the customer limit', 'decision'],
};
const measures: Input[] = [
  ['incidents', 'Customer incidents', 'optional'],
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
  const compare = (data: Fields) => {
    const date = String(data.date);
    if (date > today() || date < new Date(decision.time).toISOString().slice(0, 10))
      return setError('Use a date from the decision through today.');
    save('followup', {
      ...data,
      decision: decision.version,
      target: d.target,
    });
  };
  return (
    <>
      <Stack spacing={0.5} alignItems="flex-start">
        <Typography fontWeight={600}>
          {title(String(d.outcome))} · {String(d.audience)} · {String(d.target)}
        </Typography>
        {d.limits != null && <Typography>Agreed limits: {String(d.limits)}</Typography>}
        {typeof d.volume === 'number' && <Typography>Up to {d.volume} customers</Typography>}
        {currency && <Typography>{money(d.costLimit, currency)} monthly budget</Typography>}
        <Typography>
          {d.responder != null && 'Responder: ' + String(d.responder) + ' · '}Review{' '}
          {String(d.next)}
        </Typography>
        <Button onClick={() => go('decision')}>Review decision</Button>
      </Stack>
      <Observations j={j} go={go} />
      <Form
        fields={[
          ['date', 'Observed on', 'date', today()],
          ['notes', 'What changed?', 'notes'],
          ['source', 'Where did you notice this?'],
          ['incidents', 'Customer incidents', 'optional'],
          ['customers', 'Customers served', 'optional'],
        ]}
        memoryKey={'sample:' + decision.version}
        action="Save follow-up"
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
