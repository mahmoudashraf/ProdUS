import { Alert, Box, Button, Stack, Typography } from '@mui/material';

import { costFields, currentCosts, extras } from './CostEditor';
import { type Context, type Entry, type Fields, last, money, title } from './journey';

export { CostsForm, costFields } from './CostEditor';

export function duration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!hours) return remainder + ' min';
  return hours + ' h' + (remainder ? ' ' + remainder + ' min' : '');
}

function hours(minutes: number) {
  return minutes % 60 === 0
    ? minutes / 60 + (minutes === 60 ? ' hour' : ' hours')
    : duration(minutes);
}

function scenario(c: Fields, name: 'base' | 'stress') {
  return (c[name] ?? c[name + 'Partial']) as Fields | undefined;
}

function Month({ data, name, review }: { data: Fields; name: 'base' | 'stress'; review: boolean }) {
  const result = scenario(data, name);
  if (!result || !Object.keys(result).length) return null;
  const actual = name === 'base' && data.basis === 'actual';
  const currency = String(data.currency);
  const amount = (v: unknown) => money(v, currency);
  const { cash, afterTime, minutes, over, overBudget, customers, timeLimit, budgetLimit } = result;
  return (
    <Stack spacing={0.5} minWidth={0}>
      <Typography variant="subtitle1" fontWeight={700}>
        {name === 'stress'
          ? data.basis === 'actual'
            ? 'Busy month forecast'
            : 'Busy month'
          : actual
            ? 'Actual month'
            : 'Expected month'}
        {typeof customers === 'number' && ' · ' + customers + ' customers'}
      </Typography>
      {!review && (
        <Typography>
          {typeof cash === 'number' ? amount(cash) + ' cash remaining' : 'Cash remaining unknown'}
        </Typography>
      )}
      <Typography color={Number(afterTime) < 0 ? 'error.main' : 'text.primary'}>
        {typeof afterTime === 'number'
          ? amount(afterTime) + ' after unpaid time'
          : 'Balance after unpaid time unknown'}
      </Typography>
      {typeof minutes === 'number' && (
        <Typography color={Number(over) > 0 ? 'error.main' : 'text.secondary'}>
          {duration(minutes)} {actual ? 'logged' : 'needed'} ·{' '}
          {typeof over !== 'number'
            ? 'Capacity unknown'
            : over > 0
              ? duration(over) + ' over capacity'
              : 'Within capacity'}
        </Typography>
      )}
      {typeof overBudget === 'number' && overBudget > 0 && (
        <Typography color="error.main">{amount(overBudget)} over spending limit</Typography>
      )}
      {typeof timeLimit === 'number' && (
        <Typography variant="body2" fontWeight={600}>
          Time limit: {timeLimit} customers
        </Typography>
      )}
      {typeof budgetLimit === 'number' && (
        <Typography variant="body2">Spending limit: {budgetLimit} customers</Typography>
      )}
      {!review && (
        <>
          {Number(result.overheadMinutes) > Number(data.capacity) ? (
            <Typography variant="body2" color="error.main">
              Overhead alone exceeds available time.
            </Typography>
          ) : (
            typeof result.maxMinutes === 'number' && (
              <Typography variant="body2">
                Support allowance: {result.maxMinutes} min per customer
              </Typography>
            )
          )}
          {typeof result.supportMinutes === 'number' && (
            <Typography variant="body2">Support: {duration(result.supportMinutes)}</Typography>
          )}
          {typeof result.overheadMinutes === 'number' && (
            <Typography variant="body2">Overhead: {duration(result.overheadMinutes)}</Typography>
          )}
          <Box component="details">
            <Typography
              component="summary"
              variant="body2"
              sx={{ cursor: 'pointer', display: 'list-item' }}
            >
              Cash and unpaid time
            </Typography>
            <Typography variant="body2">Revenue: {amount(result.revenue)}</Typography>
            <Typography variant="body2">Cash costs: {amount(result.cashCosts)}</Typography>
            {typeof result.perCustomer === 'number' && (
              <Typography variant="body2">
                Cash left per customer: {amount(result.perCustomer)}
              </Typography>
            )}
            {typeof result.unpaidMinutes === 'number' && (
              <Typography variant="body2">
                Unpaid: {duration(result.unpaidMinutes)} · {amount(result.labour)}
              </Typography>
            )}
          </Box>
        </>
      )}
    </Stack>
  );
}

const comparisonFields = [
  ['cashCosts', 'Cash costs'],
  ['cash', 'Cash left'],
  ['afterTime', 'After time'],
  ['supportMinutes', 'Support'],
  ['overheadMinutes', 'Overhead'],
  ['minutes', 'Total time'],
  ['timeLimit', 'Time limit'],
  ['budgetLimit', 'Spending limit'],
  ['over', 'Time over capacity'],
  ['overBudget', 'Over budget'],
] as const;

function Changes({ before, now, currency }: { before: Fields; now: Fields; currency: string }) {
  const changes = comparisonFields.flatMap(([key, label]) => {
    const a = before[key],
      b = now[key];
    if (a === b) return [];
    const display = (v: unknown) => {
      if (typeof v !== 'number') return 'not known';
      if (key.endsWith('Limit')) return v + ' customers';
      return key === 'over' || key.toLowerCase().endsWith('minutes')
        ? duration(v)
        : money(v, currency);
    };
    return [
      <Typography key={key} variant="body2">
        {label}: {display(a)} to {display(b)}
      </Typography>,
    ];
  });
  if (changes.length) return <>{changes}</>;
  const known = comparisonFields.some(([key]) => typeof before[key] === 'number');
  return (
    <Typography variant="body2">
      {known ? 'No change in recorded figures.' : 'No comparable figures yet.'}
    </Typography>
  );
}

function Comparison({
  entries,
  current,
  go,
}: {
  entries: Entry[];
  current: Entry;
  go: Context['go'];
}) {
  const c = current.data;
  const earlier = entries.filter(e => e.version < current.version);
  if (!earlier.length) return null;
  const comparable = earlier.filter(
    ({ data }) =>
      typeof c.customers === 'number' &&
      data.customers === c.customers &&
      data.currency === c.currency &&
      data.workflow === c.workflow &&
      data.exclusions === c.exclusions
  );
  const previous = comparable.findLast(e => e.data.basis === c.basis);
  const counterpart = comparable.findLast(
    e => e.data.basis !== c.basis && e.data.period === c.period
  );
  if (!previous && !counterpart)
    return (
      <Typography variant="body2">
        New baseline. No matching month for this workload, customer count, currency and exclusions.
      </Typography>
    );
  return (
    <Stack spacing={1}>
      {[counterpart, previous].map(entry => {
        if (!entry) return null;
        const stress = scenario(c, 'stress');
        const priorStress = scenario(entry.data, 'stress');
        return (
          <Stack key={entry.version} alignItems="flex-start">
            <Typography variant="subtitle2">
              Compared with {entry.version}. {String(entry.data.period)} ·{' '}
              {title(String(entry.data.basis))}
            </Typography>
            <Changes
              before={scenario(entry.data, 'base') ?? {}}
              now={scenario(c, 'base') ?? {}}
              currency={String(c.currency)}
            />
            {stress &&
              priorStress &&
              (c.stressCustomers ?? c.customers) ===
                (entry.data.stressCustomers ?? entry.data.customers) && (
                <Box component="details">
                  <Typography
                    component="summary"
                    variant="body2"
                    sx={{ cursor: 'pointer', display: 'list-item' }}
                  >
                    Compare busy months
                  </Typography>
                  <Changes before={priorStress} now={stress} currency={String(c.currency)} />
                </Box>
              )}
            <Button size="small" onClick={() => go('costs:' + entry.version)}>
              Edit a copy of version {entry.version}
            </Button>
          </Stack>
        );
      })}
    </Stack>
  );
}

export function Capacity({ j, go, page }: Pick<Context, 'j' | 'go' | 'page'>) {
  const entries = currentCosts(j);
  const saved = entries.at(-1);
  const review = page === 'decision';
  if (!saved)
    return (
      <Stack alignItems="flex-start">
        <Typography>Time and cost have not been checked for this version.</Typography>
        <Button onClick={() => go('costs')}>Estimate time and cost</Button>
      </Stack>
    );

  const c = saved.data;
  const goal = last(j, 'goal');
  const missing = costFields.filter(([key]) => (c.missing as string[]).includes(key));
  const included = extras.filter(([key]) => typeof c[key] === 'number');
  const normal = scenario(c, 'base');
  const busy = scenario(c, 'stress');
  const gap = normal?.over;
  const peak = busy?.over;
  return (
    <Stack spacing={1.5}>
      {!review && goal && (
        <Typography>
          {String(goal.data.goal)} · {String(goal.data.revision)}
        </Typography>
      )}
      <Typography variant="subtitle1">
        {String(c.period)} · {c.basis === 'actual' ? 'Actual costs' : 'Forecast'} ·{' '}
        {String(c.currency)}
        {typeof c.capacity === 'number' && ' · ' + duration(c.capacity) + ' available'}
        {typeof c.budget === 'number' &&
          ' · ' + money(c.budget, String(c.currency)) + ' spending limit'}
      </Typography>
      {typeof c.workflow === 'string' && <Typography variant="body2">{c.workflow}</Typography>}
      <Box
        sx={{
          display: 'grid',
          gap: 2,
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 225px), 1fr))',
        }}
      >
        <Month data={c} name="base" review={review} />
        <Month data={c} name="stress" review={review} />
      </Box>
      {!review && typeof gap === 'number' && typeof peak === 'number' && peak > gap && (
        <Alert severity="warning">
          {gap === 0 ? 'A busy month puts you ' : 'The shortfall grows from ' + hours(gap) + ' to '}
          {hours(peak)} over capacity. Reduce volume or arrange extra cover before expanding.
        </Alert>
      )}
      {missing.length > 0 && (
        <Alert severity="info">
          Still needed:{' '}
          {missing
            .map(([key, label]) =>
              key === 'minutes' && c.basis === 'actual' ? 'support time' : label.toLowerCase()
            )
            .join(', ')}
          .
        </Alert>
      )}
      {!review && (
        <>
          {included.length > 0 && (
            <Typography variant="body2">
              {included
                .map(
                  ([key, label, type]) =>
                    label.replace(' in minutes', '').replace(' minutes', '') +
                    ': ' +
                    (type === 'amount'
                      ? money(c[key], String(c.currency))
                      : duration(Number(c[key])))
                )
                .join(' · ')}
            </Typography>
          )}
          {typeof c.observations === 'string' && <Typography>{c.observations}</Typography>}
          <Comparison current={saved} entries={entries} go={go} />
          {typeof c.sources === 'string' && (
            <Typography variant="body2" color="text.secondary">
              Sources: {c.sources} · Excluded: {String(c.exclusions)}
            </Typography>
          )}
        </>
      )}
      <Stack direction="row" flexWrap="wrap" gap={1}>
        <Button onClick={() => go('costs')}>Change assumptions</Button>
        {!review && j.flags.assistance && j.flags.assessment && !j.optedOut && (
          <Button onClick={() => go('assist')}>Ask LoomAI about costs</Button>
        )}
        {!review &&
          last(j, 'keep')?.version === j.version &&
          last(j, 'keep')?.data.topic === 'costs' && (
            <Alert severity="info">Your next step: {String(last(j, 'keep')?.data.nextStep)}</Alert>
          )}
        {!review && (
          <Button variant="contained" onClick={() => go('decision')}>
            Review launch decision
          </Button>
        )}
      </Stack>
    </Stack>
  );
}
