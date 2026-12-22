import ArrowForward from '@mui/icons-material/ArrowForward';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';

import { Details } from './Controls';
import { decisionResult } from './decisionSummary';
import { last, names, title, today, type Context } from './journey';
import { inScope, OutcomeRows } from './Outcomes';
export function Overview({ j, go, save, busy, page }: Context) {
  const recent = j.entries.at(-1);
  const outstanding = j.outstanding?.length || 0;
  const test = last(j, 'start');
  const currentTest = test && test.version > (last(j, 'goal')?.version ?? 0);
  const currentDecision = (last(j, 'decision')?.version ?? 0) > (last(j, 'goal')?.version ?? 0);
  const returned = inScope(j, 'followup');
  const issues =
    returned && currentDecision && returned.version > last(j, 'decision')!.version
      ? ((returned.data.signals as string[] | undefined) ?? [])
      : [];
  const destinations: Record<string, string> = {
    incident: 'fact:incident',
    workflow: 'trial',
    capacity: 'costs',
    cost: 'costs',
    retention: 'guide',
    scope: 'decision',
    review: 'decision',
    evidence: 'followup',
  };
  const reason: Record<string, string> = {
    incident: 'Customer incident',
    workflow: 'Task failed',
    capacity: 'Hours exceeded',
    cost: 'Cost pressure',
    retention: 'Repeat use dropped',
    scope: 'Customer limit exceeded',
  };
  if (j.closed)
    return (
      <>
        <Typography>{j.next}</Typography>
        <Button onClick={() => go('summary')}>Decision summary</Button>
        <Button onClick={() => go('history')}>Decision history</Button>
        {!!j.briefs?.length && <Button onClick={() => go('responses')}>Replies and quotes</Button>}
        <Button variant="contained" onClick={() => go('goal')}>
          Set a new goal
        </Button>
      </>
    );
  const reply = j.flags.help && j.briefs?.some(b => ['quoted', 'replied'].includes(b.state));
  const primary =
    (j.reminder && j.reminder <= today() ? 'followup' : undefined) ||
    (recent?.kind === 'followup' && destinations[String(recent.data.next)]) ||
    (reply ? 'responses' : undefined) ||
    (
      {
        approve: 'approve',
        preview: 'preview',
        finding: j.flags.assistance && !j.optedOut ? 'assist' : 'plan',
        ...(j.flags.help ? { brief: 'brief', send: 'responses' } : {}),
        experiment: 'start',
        apply: outstanding ? 'proof' : 'apply',
        costs: 'calculated',
        trial:
          Number(recent?.data.failed) > 0 || Number(recent?.data.assisted) > 0
            ? 'plan'
            : inScope(j, 'costs')
              ? 'decision'
              : 'costs',
        result:
          recent?.data.status === 'limited-trial'
            ? 'trial'
            : recent?.data.status === 'incomplete'
              ? 'result'
              : 'guide',
        reminder: 'summary',
        ...(recent?.kind === 'fact' && recent.data.topic === 'recovery'
          ? { fact: 'decision' }
          : {}),
        assistance: j.flags.assistance && !j.optedOut ? 'suggestion' : 'fact',
        decision: ['limited-pilot', 'proceed'].includes(String(recent?.data.outcome))
          ? 'followup'
          : 'summary',
      } as Record<string, string>
    )[recent?.kind || ''] ||
    (issues.length && returned ? destinations[String(returned.data.next)] : undefined) ||
    (outstanding
      ? 'proof'
      : currentTest && (last(j, 'result')?.version ?? 0) < test.version
        ? 'result'
        : j.flags.assistance && !j.optedOut
          ? 'assist'
          : recent?.kind === 'fact'
            ? 'experiment'
            : 'fact');
  const choices = [
    'goal',
    'fact',
    'guide',
    'experiment',
    ...(currentTest ? ['result'] : []),
    'trial',
    'costs',
    'plan',
    ...(last(j, 'apply') ? ['proof', 'apply'] : []),
    'decision',
    ...(currentDecision ? ['followup'] : []),
    ...(currentDecision && j.safeSummary ? ['summary'] : []),
    ...(!j.product ? ['product'] : []),
    ...(j.flags.help && j.briefs?.length ? ['responses'] : []),
    'history',
  ];
  if (page === 'steps')
    return (
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1 }}>
        {Object.entries({
          'Learn about customers': ['goal', 'fact', 'guide', 'experiment', 'result'],
          'Check the product': ['trial', 'costs', 'product'],
          'Do the work': ['plan', 'apply', 'proof', 'responses'],
          'Decide on launch': ['decision', 'followup', 'summary', 'history'],
        }).map(([label, group]) => (
          <Stack key={label} sx={{ p: 1.5 }}>
            <Typography variant="subtitle1" fontWeight={600}>
              {label}
            </Typography>
            {group
              .filter(x => choices.includes(x))
              .map(x => (
                <Button
                  key={x}
                  sx={{ justifyContent: 'space-between', minHeight: 44 }}
                  endIcon={<ArrowForward />}
                  onClick={() => go(x)}
                >
                  {names[x]}
                </Button>
              ))}
          </Stack>
        ))}
      </Box>
    );
  return (
    <>
      <Typography variant="body1" sx={{ fontSize: '1.1rem', lineHeight: 1.5 }}>
        {!issues.length && recent?.kind === 'trial'
          ? primary === 'plan'
            ? 'Investigate where customers needed help or could not finish.'
            : 'Compare the task results with the time you can spend.'
          : j.next}
      </Typography>
      {recent && (
        <Typography>
          Last saved: {names[recent.kind] || title(recent.kind)} ·{' '}
          {new Date(recent.time).toLocaleDateString()}
        </Typography>
      )}
      {currentDecision && j.safeSummary && (
        <Button sx={{ alignSelf: 'flex-start' }} onClick={() => go('summary')}>
          Decision: {title(j.safeSummary.outcome)} ·{' '}
          {new Date(j.safeSummary.asOf).toLocaleDateString()}
        </Button>
      )}
      {!!issues.length && (
        <Stack spacing={1}>
          <Typography fontWeight={600}>Needs review</Typography>
          <Stack direction="row" gap={1} flexWrap="wrap">
            {issues.map(key => (
              <Button key={key} onClick={() => go(destinations[key] || 'decision')}>
                {reason[key] || title(key)}
              </Button>
            ))}
            <Button onClick={() => go('decision')}>Revisit decision</Button>
          </Stack>
        </Stack>
      )}
      {j.reminder && (
        <Alert
          severity="info"
          action={
            <Button disabled={busy} onClick={() => save('reminder', { enabled: false })}>
              Dismiss
            </Button>
          }
        >
          {j.reminder <= today() ? 'Pilot review due' : 'Reminder set for ' + j.reminder}
        </Alert>
      )}
      {j.activity?.[0] && ['pending', 'stale', 'unconfirmed'].includes(j.activity[0].status) && (
        <Alert severity="info">
          Last AI request: {j.activity[0].status}. Your manual work is available.
        </Alert>
      )}
      <Button
        sx={{ alignSelf: 'flex-start' }}
        variant="contained"
        endIcon={<ArrowForward />}
        onClick={() => go(primary)}
      >
        {primary === 'fact:incident' ? 'Record incident details' : names[primary]}
      </Button>
      <Button sx={{ alignSelf: 'flex-start' }} onClick={() => go('steps')}>
        Choose another step
      </Button>
      <OutcomeRows j={j} go={go} />
      {j.flags.assistance && (
        <Stack direction="row" flexWrap="wrap">
          {!j.optedOut && primary !== 'assist' && (
            <Button onClick={() => go('assist')}>Ask LoomAI</Button>
          )}
          <Button disabled={busy} onClick={() => save('preference', { optedOut: !j.optedOut })}>
            {j.optedOut ? 'Allow AI help' : 'Continue without AI'}
          </Button>
        </Stack>
      )}
    </>
  );
}
export function History({ j, page, source, go }: Context) {
  if (page === 'entry' && source)
    return (
      <>
        {decisionResult(source) && <Typography variant="h5">{decisionResult(source)}</Typography>}
        {source.kind === 'assistance' && source.version !== j.version && (
          <Alert severity="info">Saved for reference. This suggestion is no longer current.</Alert>
        )}
        {source.kind === 'followup' && source === inScope(j, 'followup') && !j.closed && (
          <Button onClick={() => go('costs')}>Review costs and adjust scope</Button>
        )}
        <Details data={source.data} />
        {source.kind === 'result' &&
          source === inScope(j, 'result') &&
          source.version > (last(j, 'start')?.version ?? 0) &&
          !j.closed && (
            <Stack direction="row" gap={1} flexWrap="wrap">
              <Button onClick={() => go('trial')}>Check a customer task</Button>
              <Button onClick={() => go('result')}>Record updated results</Button>
            </Stack>
          )}
        {['experiment', 'guide', 'goal'].includes(source.kind) && (
          <Button onClick={() => go(source.kind + ':' + source.version)}>
            Edit a copy of this version
          </Button>
        )}
      </>
    );
  return (
    <>
      {[...j.entries].reverse().map(e => (
        <Button
          key={e.version}
          sx={{ justifyContent: 'space-between', textAlign: 'left' }}
          endIcon={<ArrowForward />}
          onClick={() => go('entry:' + e.version)}
        >
          <Stack alignItems="flex-start" sx={{ overflowWrap: 'anywhere' }}>
            <span>
              {e.version}. {names[e.kind] || title(e.kind)} ·{' '}
              {new Date(e.time).toLocaleDateString()}
            </span>
            {decisionResult(e) && (
              <Typography component="span" color="text.primary">
                {decisionResult(e)}
              </Typography>
            )}
          </Stack>
        </Button>
      ))}
    </>
  );
}
