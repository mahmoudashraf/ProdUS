import { Link, Stack, Typography } from '@mui/material';
import NextLink from 'next/link';

import { appliedFindings, last, pathFor, title, type Entry, type Journey } from './journey';

export function availableEvidence(j: Journey) {
  const goal = last(j, 'goal')?.version ?? 0;
  const used = new Set(appliedFindings(j));
  const identities = new Set([...used].map(s => s.identity).filter(Boolean));
  return j.entries.filter(e =>
    e.kind === 'finding'
      ? e.version > goal && !used.has(e.data) && !identities.has(e.data.identity)
      : e.version > goal &&
        ['fact', 'result', 'costs', 'proof', 'trial', 'followup'].includes(e.kind)
  );
}

export function evidenceSummary({ kind, data: d }: Entry) {
  switch (kind) {
    case 'trial':
      return 'Customer task: ' + d.task + ' (' + d.unaided + ' of ' + d.attempts + ' without help)';
    case 'followup':
      return 'Pilot observation: ' + d.notes;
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
