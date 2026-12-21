import { Link, Stack, Typography } from '@mui/material';
import NextLink from 'next/link';

import { reviewAreaLabels, type ReviewReport } from '../review/reviewModel';
import { citationLabel } from '../review/sourceFindings';

import { appliedFindings, last, pathFor, savedFindings, title, type Entry, type Fields, type Journey } from './journey';

export function availableEvidence(j: Journey, review?: ReviewReport) {
  const goal = last(j, 'goal');
  const used = new Set(appliedFindings(j));
  const identities = new Set([...used].map(s => s.identity).filter(Boolean));
  const eligible = new Set(savedFindings(j, review).filter(item => !item.planned).map(item => item.note));
  return j.entries.filter(e => {
    if (e.version <= (goal?.version ?? 0)) return false;
    if (e.kind !== 'finding') return ['fact', 'result', 'costs', 'proof', 'trial', 'followup'].includes(e.kind);
    const { data } = e;
    if (data.planningEligible === false || used.has(data) || identities.has(data.identity)) return false;
    if (data.basis === 'owner') {
      // A saved owner note has no report position. Only the journal can revalidate its pin.
      if (
        !j.product || data.planningEligible !== true || !data.identity || !data.review ||
        !data.repository || !data.revision || data.revision !== goal?.data.revision ||
        typeof data.topic !== 'string' || data.topic === 'CONTROLS' ||
        !Object.hasOwn(reviewAreaLabels, data.topic)
      ) return false;
      if (review && data.review === review.ref && (
        j.product !== review.productId || data.repository !== review.source?.repository ||
        data.revision !== review.source?.revision || !review.reviewAreas?.some(t => t === data.topic)
      )) return false;
    } else if (review && data.review === review.ref && !eligible.has(e)) return false;
    if (data.identity) identities.add(data.identity);
    return true;
  });
}

// A note can support several tasks. It cannot be paired with another alias of the same work.
export function conflictingReviewLinks(
  j: Journey,
  review: ReviewReport | undefined,
  steps: { observation?: Fields; evidenceRefs?: string[] }[]
) {
  const refs = new Set(steps.flatMap(step => step.evidenceRefs ?? []));
  const notes = j.entries.filter(e => e.kind === 'finding' && refs.has('e' + e.version));
  const eligible = availableEvidence(j, review);
  if (notes.some(note => !eligible.includes(note))) return true;
  if (steps.some(step => step.observation?.basis === 'owner')) return true;
  const findings = savedFindings(j, review);
  const seen = new Set<unknown>();
  for (const data of [...notes.map(note => note.data), ...steps.flatMap(s => s.observation ? [s.observation] : [])]) {
    let key = data.identity;
    if (review && data.review === review.ref && data.basis !== 'owner') {
      const item = findings.find(f => f.matches(data));
      if (!item || item.planned) return true;
      key = item;
    }
    if (!key) continue;
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}

export function evidenceSummary({ kind, data: d }: Entry) {
  switch (kind) {
    case 'trial':
      return 'Customer task: ' + d.task + ' (' + d.unaided + ' of ' + d.attempts + ' without help)';
    case 'followup':
      return 'Pilot observation: ' + d.notes;
    case 'finding':
      return (d.basis === 'owner' ? 'Owner note: ' : 'Accepted finding: ') + d.text +
        (Array.isArray(d.citations) && d.citations.length ? ' · ' + citationLabel(d.citations) : '');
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
