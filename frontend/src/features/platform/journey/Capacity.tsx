import { Alert, Box, Button, Stack, Typography } from '@mui/material';

import type { Input } from './Controls';
import { type Context, type Fields, last, money } from './journey';

export const costFields: Input[] = [
  ['currency', 'Currency', ['USD', 'EUR', 'GBP']],
  ['period', 'Month'],
  ['basis', 'Basis', ['forecast', 'actual']],
  ['customers', 'Paying customers', 'optional'],
  ['price', 'Price per customer', 'amount'],
  ['fixed', 'Fixed costs', 'amount'],
  ['variable', 'Usage cost per customer', 'amount'],
  ['shared', 'Shared minutes', 'optional'],
  ['minutes', 'Support minutes per customer', 'optional'],
  ['capacity', 'Available minutes', 'optional'],
  ['hourly', 'Value of unpaid hour', 'amount'],
  ['stressVariable', 'High usage cost per customer', 'amount'],
  ['stressMinutes', 'High support minutes per customer', 'optional'],
  ['sources', 'Which inputs are estimates?', 'notes'],
  ['exclusions', 'Excluded costs and time'],
];

function duration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!hours) return remainder + ' min';
  return hours + ' h' + (remainder ? ' ' + remainder + ' min' : '');
}

export function Capacity({ j, go, page }: Pick<Context, 'j' | 'go' | 'page'>) {
  const saved = last(j, 'costs');
  const review = page === 'decision';
  if (!saved || saved.version <= (last(j, 'goal')?.version ?? 0))
    return (
      <Stack alignItems="flex-start">
        <Typography>Time and cost have not been checked for this version.</Typography>
        <Button onClick={() => go('costs')}>Estimate time and cost</Button>
      </Stack>
    );

  const c = saved.data;
  const missing = costFields.filter(([key]) => (c.missing as string[]).includes(key));
  return (
    <Stack spacing={1.5} alignItems="flex-start">
      <Typography variant="subtitle1">
        {String(c.period)} · {c.basis === 'actual' ? 'Actual costs' : 'Forecast'}
        {typeof c.capacity === 'number' && ' · ' + duration(c.capacity) + ' available'}
      </Typography>
      <Box
        sx={{
          display: 'grid',
          width: '100%',
          gap: 2,
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0,1fr))' },
        }}
      >
        {['base', 'stress'].map(key => {
          const result = c[key] as Fields | undefined;
          if (!result) return null;
          const over = Number(result.over);
          return (
            <Stack key={key} spacing={0.5}>
              <Typography variant="subtitle1" fontWeight={700}>
                {key === 'base' ? 'Expected month' : 'Busy month'}
              </Typography>
              {!review && (
                <Typography>{money(result.cash, String(c.currency))} cash remaining</Typography>
              )}
              <Typography color={Number(result.afterTime) < 0 ? 'error.main' : 'text.primary'}>
                {money(result.afterTime, String(c.currency))} after unpaid time
              </Typography>
              <Typography color={over > 0 ? 'error.main' : 'text.secondary'}>
                {duration(Number(result.minutes))} needed ·{' '}
                {over > 0 ? duration(over) + ' over capacity' : 'Within capacity'}
              </Typography>
            </Stack>
          );
        })}
      </Box>
      {missing.length > 0 && (
        <Alert severity="info">
          Still needed: {missing.map(([, label]) => label.toLowerCase()).join(', ')}.
        </Alert>
      )}
      <Button onClick={() => go('costs')}>Change assumptions</Button>
      {!review && (
        <Button variant="contained" onClick={() => go('decision')}>
          Review launch decision
        </Button>
      )}
    </Stack>
  );
}
