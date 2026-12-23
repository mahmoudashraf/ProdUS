import Download from '@mui/icons-material/Download';
import { Button, Stack, Typography } from '@mui/material';

import { last, title, type Context, type Entry, type Fields, type Journey } from './journey';

export function inScope(j: Journey, kind: string) {
  const e = last(j, kind);
  return e && e.version > (last(j, 'goal')?.version ?? 0) ? e : undefined;
}

export function capacity(entry?: Entry) {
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
          Review operating costs and risks
        </Button>
      )}
    </>
  );
}
