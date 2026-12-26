import { Alert, Button, Stack, Typography } from '@mui/material';
import { IconArrowRight, IconBook2, IconPlus, IconSparkles } from '@tabler/icons-react';

import { last, title, type Context, type Fields } from './journey';

export default function BusinessAssessment({ j, page, go, busy }: Context) {
  const goal = last(j, 'goal');
  const notes = j.entries
    .filter(e => e.kind === 'fact' && e.data.topic === page && e.version > (goal?.version ?? 0))
    .reverse();
  const latest = notes[0];
  const demand = page === 'demand';
  const support = notes.some(e => e.data.direction === 'supports');
  const against = notes.some(e => e.data.direction === 'contradicts');
  const verdict = !latest
    ? demand
      ? 'We don’t know who would pay yet.'
      : 'We don’t know why customers would switch yet.'
    : support && against
      ? 'The evidence is mixed.'
      : against
        ? 'Your notes challenge this idea.'
        : support
          ? 'Your notes support the idea, but don’t prove demand.'
          : demand
            ? 'Willingness to pay is still unclear.'
            : 'A reason to switch is still unclear.';
  const question = demand
    ? 'Who feels this problem often enough to pay for a solution?'
    : 'What do customers use today, and what would make them switch?';
  const ai = j.flags.assistance && !j.optedOut;
  const suggestion = ai && last(j, 'assistance');
  const current =
    suggestion &&
    !suggestion.data.needsReview &&
    suggestion.version === j.version &&
    (suggestion.data.task === 'journey-next' ||
      (suggestion.data.task === 'journey-assess' && suggestion.data.topic === page))
      ? suggestion.data
      : undefined;
  const output = current?.output as Fields | undefined;
  const refs = output?.evidenceRefs;
  const cited = notes.filter(n => Array.isArray(refs) && refs.includes('e' + n.version));
  return (
    <>
      <Stack spacing={1}>
        <Typography variant="h3" component="h2" sx={{ fontSize: 22, lineHeight: 1.3 }}>
          {verdict}
        </Typography>
        <Typography color="text.secondary">{String(goal?.data.goal || '')}</Typography>
      </Stack>
      {latest && (
        <Stack spacing={1} sx={{ borderBlock: 1, borderColor: 'divider', py: 2 }}>
          <Typography variant="h5" component="h3">
            What you recorded
          </Typography>
          <Typography>{String(latest.data.text || '')}</Typography>
          <Typography color="text.secondary" variant="body2">
            {[title(String(latest.data.kind || 'Owner note')), latest.data.source, latest.data.date]
              .filter(Boolean)
              .join(' · ')}
          </Typography>
          <Stack alignItems="flex-start">
            <Button
              startIcon={<IconBook2 size={18} />}
              onClick={() => go('entry:' + latest.version)}
            >
              View source
            </Button>
            {notes.length > 1 && (
              <details>
                <summary style={{ cursor: 'pointer' }}>
                  Earlier sources ({notes.length - 1})
                </summary>
                {notes.slice(1).map(n => (
                  <Button
                    key={n.version}
                    sx={{ display: 'block', textAlign: 'left' }}
                    onClick={() => go('entry:' + n.version)}
                  >
                    {String(n.data.source || 'Source')} · {String(n.data.date || n.version)}
                  </Button>
                ))}
              </details>
            )}
          </Stack>
        </Stack>
      )}
      {last(j, 'keep')?.version === j.version && last(j, 'keep')?.data.topic === page && (
        <Alert severity="info">Your next step: {String(last(j, 'keep')?.data.nextStep)}</Alert>
      )}
      {current && current.status !== 'draft' && (
        <Alert severity="warning">
          {current.status === 'input-required'
            ? String(current.question)
            : 'No new LoomAI assessment was confirmed. Your notes are unchanged.'}
        </Alert>
      )}
      {current?.status === 'draft' && output?.suggestedOutcome && cited.length > 0 ? (
        <Stack gap={1} alignItems="flex-start">
          <Typography variant="h5">LoomAI suggestion</Typography>
          <Typography>{String(output.suggestedOutcome)}</Typography>
          <Typography color="text.secondary">
            Based on: {cited.map(n => String(n.data.source || 'Your note')).join(', ')}
          </Typography>
          <Button onClick={() => go('suggestion')}>Review suggestion</Button>
        </Stack>
      ) : null}
      <Stack spacing={1} sx={{ bgcolor: 'action.hover', p: 2, borderRadius: 1 }}>
        <Typography component="h3" variant="h5">
          {latest ? 'Still unclear' : 'Start with this question'}
        </Typography>
        <Typography>{String(latest?.data.limits || question)}</Typography>
      </Stack>
      <Stack direction="row" flexWrap="wrap" gap={1}>
        {ai && (latest || !j.flags.assessment) && (
          <Button
            variant="contained"
            disabled={busy}
            startIcon={<IconSparkles size={18} />}
            endIcon={<IconArrowRight size={17} />}
            onClick={() => go('assist')}
          >
            Ask LoomAI
          </Button>
        )}
        <Button
          disabled={busy}
          variant={ai && (latest || !j.flags.assessment) ? 'outlined' : 'contained'}
          startIcon={<IconPlus size={18} />}
          onClick={() => go('fact:' + page)}
        >
          {latest ? 'Add another source' : 'Add evidence'}
        </Button>
      </Stack>
    </>
  );
}
