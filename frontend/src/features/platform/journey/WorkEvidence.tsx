import { Link, Stack, Typography } from '@mui/material';
import NextLink from 'next/link';

import { last, pathFor, title, type Entry, type Journey } from './journey';

export function availableEvidence(j: Journey) {
  const goal = last(j, 'goal')?.version ?? 0;
  // A direct observation and a journal finding can refer to the same committed work.
  const used = new Set<string>();
  const identities = new Set<unknown>();
  for (const entry of j.entries) {
    if (entry.kind !== 'apply') continue;
    const steps = entry.data.steps as { evidenceRefs?: string[]; observation?: { identity?: string } }[];
    for (const step of steps) {
      if (step.observation?.identity) identities.add(step.observation.identity);
      step.evidenceRefs?.forEach(ref => used.add(ref));
    }
  }
  for (const e of j.entries) {
    if (e.kind === 'finding' && e.data.identity && used.has('e' + e.version))
      identities.add(e.data.identity);
  }
  return j.entries.filter(e =>
    e.kind === 'finding'
      ? e.version > goal && !used.has('e' + e.version) && !identities.has(e.data.identity)
      : ['fact', 'result', 'costs', 'proof'].includes(e.kind)
  );
}

export function evidenceSummary({ kind, data: d }: Entry) {
  switch (kind) {
    case 'finding':
      return 'Accepted finding: ' + d.text;
    case 'fact':
      return 'Observation: ' + d.text;
    case 'result':
      return 'Test result: ' + d.converted + ' of ' + d.reached + ' met the target. ' + d.notes;
    case 'costs':
      return 'Costs: ' + d.period + ' (' + d.basis + ')';
    case 'proof':
      return 'Verification: ' + title(String(d.status)) + '. ' + d.coverage;
    default:
      return null;
  }
}

export function WorkEvidence({ j, refs }: { j: Journey; refs: string[] }) {
  if (!refs.length) return null;
  return (
    <Stack spacing={0.5} alignItems="flex-start">
      {refs.map(ref => {
        const entry = j.entries.find(e => 'e' + e.version === ref);
        const summary = entry && evidenceSummary(entry);
        return entry && summary ? (
          <Link
            key={ref}
            component={NextLink}
            href={pathFor(j.product) + '?step=entry:' + entry.version}
            variant="body2"
            underline="hover"
            sx={{ overflowWrap: 'anywhere' }}
          >
            {summary}
          </Link>
        ) : (
          <Typography key={ref} variant="body2" color="text.secondary">
            Linked evidence unavailable
          </Typography>
        );
      })}
    </Stack>
  );
}
