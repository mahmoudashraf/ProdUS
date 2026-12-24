import { Alert, Box, Stack, Typography } from '@mui/material';

import type { RelatedFindings, ReviewReport } from './reviewModel';
import SecurityFixHandoff from './SecurityFixHandoff';

export default function EvidencePriorities({
  review,
  names,
  related,
}: {
  review: ReviewReport;
  names: Map<string, string>;
  related?: RelatedFindings | undefined;
}) {
  const { prioritizedCount, detailCount, evidenceUpdates = [] } = review;
  const latest = evidenceUpdates.at(-1);
  const stopped =
    !!review.outcome || ['failed', 'expired', 'cancelled', 'completed'].includes(review.jobState);
  const reasons: Record<string, string> = {
    SEVERITY: 'Selected for severity',
    CONFIDENCE: 'Selected for confidence',
    LIMITED_CONTEXT: 'More context needed',
  };
  return (
    <Stack spacing={1} aria-live="polite">
      <Typography variant="h5" fontWeight={600}>
        What to check first
      </Typography>
      {prioritizedCount != null && detailCount != null && (
        <Typography color="text.secondary">
          {prioritizedCount} {prioritizedCount === 1 ? 'item' : 'items'} prioritized, {detailCount}{' '}
          examined in detail
        </Typography>
      )}
      {stopped && !!prioritizedCount && detailCount === 0 && (
        <Alert severity="warning">
          Only the initial priorities were saved. The detailed check is missing.
        </Alert>
      )}
      {latest ? (
        <>
          <Typography fontWeight={600}>
            {names.get(review.evidence[latest.focus] ?? '') ?? 'Selected finding'}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {latest.step === 1 ? 'First look' : 'Detailed check'} · {reasons[latest.reason]}
          </Typography>
          <Typography>
            <strong>Next step:</strong> {latest.check}
          </Typography>
          {latest.advice ? (
            <Stack spacing={0.75} sx={{ overflowWrap: 'anywhere' }}>
              <Typography variant="h4" component="h2" pt={1}>Suggested fix</Typography>
              <Typography>{latest.advice.fix}</Typography>
              <Typography>
                <strong>How to check:</strong> {latest.advice.verification}
              </Typography>
              <Typography color="text.secondary" variant="body2">
                {latest.advice.limitation} Codex reviewed saved details only. No changes were made.
              </Typography>
              {latest.step === 2 && (
                <SecurityFixHandoff
                  key={review.ref + ':' + latest.focus}
                  review={review}
                  focus={latest.focus}
                  related={related}
                />
              )}
            </Stack>
          ) : (
            <Typography color="text.secondary" variant="body2">
              Based on saved findings only. This does not confirm the issue is still present.
            </Typography>
          )}
          {evidenceUpdates.length > 1 && (
            <Box component="details">
              <Typography component="summary" sx={{ cursor: 'pointer' }}>
                Earlier priorities
              </Typography>
              {evidenceUpdates.slice(0, -1).map(update => (
                <Typography key={update.step} mt={1}>
                  {names.get(review.evidence[update.focus] ?? '') ?? 'Selected finding'} (
                  {reasons[update.reason]}): {update.check}
                </Typography>
              ))}
            </Box>
          )}
        </>
      ) : (
        <Typography>
          {stopped ? 'No priorities were returned.' : 'Waiting for the first result.'}
        </Typography>
      )}
    </Stack>
  );
}
