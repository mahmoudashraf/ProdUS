import ArrowForward from '@mui/icons-material/ArrowForward';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';

import { Details } from './Controls';
import { decisionResult } from './decisionSummary';
import { last, names, title, today, type Context } from './journey';
import { inScope } from './Outcomes';
import BusinessTopics from './BusinessTopics';
export function Overview({ j, go, save, busy, page }: Context) {
  const recent = j.entries.at(-1);
  const outstanding = j.outstanding?.length || 0;
  const currentDecision = (last(j, 'decision')?.version ?? 0) > (last(j, 'goal')?.version ?? 0);
  const returned = inScope(j, 'followup');
  const issues =
    returned && currentDecision && returned.version > last(j, 'decision')!.version
      ? ((returned.data.signals as string[] | undefined) ?? [])
      : [];
  const destinations: Record<string, string> = {
    incident: 'fact:incident',
    workflow: 'fact:delivery',
    capacity: 'fact:operations',
    cost: 'fact:operations',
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
        <Typography>This decision is closed. Your notes and past work are saved.</Typography>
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
        apply: outstanding ? 'proof' : 'apply',
        reminder: 'summary',
        ...(recent?.kind === 'fact' && recent.data.topic === 'recovery'
          ? { fact: 'decision' }
          : {}),
        assistance:
          j.flags.assistance &&
          !j.optedOut &&
          recent?.data.topic !== 'costs' &&
          !['journey-experiment', 'journey-interpret'].includes(String(recent?.data.task)) &&
          (recent?.data.output as Record<string, unknown> | undefined)?.nextAction !==
            'prepare-test'
            ? 'suggestion'
            : 'fact',
        decision: ['limited-pilot', 'proceed'].includes(String(recent?.data.outcome))
          ? 'followup'
          : 'summary',
      } as Record<string, string>
    )[recent?.kind || ''] ||
    (issues.length && returned ? destinations[String(returned.data.next)] : undefined) ||
    (outstanding ? 'proof' : j.flags.assistance && !j.optedOut ? 'assist' : 'fact');
  const choices = [
    'goal',
    'fact',
    'guide',
    'demand',
    'alternative',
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
          'Notes and questions': ['goal', 'fact', 'guide', 'product'],
          ...(j.product ? { 'Business questions': ['demand', 'alternative'] } : {}),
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
      <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
        <Button
          variant="contained"
          endIcon={<ArrowForward />}
          sx={{ minHeight: 44 }}
          onClick={() => go(primary)}
        >
          {primary === 'fact:incident'
            ? 'Record incident details'
            : primary === 'fact:delivery'
              ? 'Review delivery issue'
              : primary === 'fact:operations'
                ? 'Add an operations note'
                : names[primary]}
        </Button>
        {j.flags.assistance && !j.optedOut && primary !== 'assist' && (
          <Button onClick={() => go('assist')}>Ask LoomAI</Button>
        )}
        <Button onClick={() => go('steps')}>More options</Button>
      </Stack>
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
          {j.reminder <= today() ? 'Follow-up due' : 'Reminder set for ' + j.reminder}
        </Alert>
      )}
      {j.activity?.[0] && ['pending', 'stale', 'unconfirmed'].includes(j.activity[0].status) && (
        <Alert severity="info">
          Last AI request: {j.activity[0].status}. Your manual work is available.
        </Alert>
      )}
      {!j.product && (
        <details>
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
            Customers and competitors
          </summary>
          <BusinessTopics j={j} go={go} />
        </details>
      )}
      <Stack direction="row" gap={1} flexWrap="wrap">
        {!j.product && (
          <Button variant="outlined" onClick={() => go('product')}>
            Connect my repository
          </Button>
        )}
        <Button onClick={() => go('services')}>
          {j.product ? 'Browse services' : 'Services for my idea'}
        </Button>
        <Button onClick={() => go('history')}>Decision history</Button>
        {j.flags.assistance && (
          <Button disabled={busy} onClick={() => save('preference', { optedOut: !j.optedOut })}>
            {j.optedOut ? 'Allow AI help' : 'Continue without AI'}
          </Button>
        )}
      </Stack>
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
        <Details data={source.data} />
        {source.kind === 'fact' &&
          !j.closed &&
          ['demand', 'alternative'].includes(String(source.data.topic)) && (
            <Button onClick={() => go('fact:' + source.data.topic)}>Add another source</Button>
          )}
        {['guide', 'goal'].includes(source.kind) && (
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
          sx={{
            justifyContent: 'space-between',
            textAlign: 'left',
            minWidth: 0,
            py: 1.5,
            height: 'auto',
            minHeight: 48,
            borderBottom: 1,
            borderColor: 'divider',
          }}
          endIcon={<ArrowForward />}
          onClick={() => go('entry:' + e.version)}
        >
          <Stack component="span" alignItems="flex-start" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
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
