import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline';
import RadioButtonUnchecked from '@mui/icons-material/RadioButtonUnchecked';
import { Box, CircularProgress, Stack, Typography } from '@mui/material';

import { defaultAreas, reviewAreaLabels, type ReviewReport } from './reviewModel';

export default function ReviewSequence({ review, active }: { review: ReviewReport; active: boolean }) {
  const labels = { OVERVIEW: 'Overview', ...reviewAreaLabels };
  const plan = ['OVERVIEW' as const, ...(review.reviewAreas ?? defaultAreas)];
  const received = new Set(review.sourceUpdates?.map(item => item.topic));
  const count = plan.filter(topic => received.has(topic)).length;
  const stopped = !!review.outcome || ['failed', 'cancelled', 'expired'].includes(review.jobState);
  return (
    <Stack spacing={1} aria-label="Review sequence" role="group">
      <Typography variant="body2" fontWeight={600} aria-live="polite">
        {count} of {plan.length} checks received
      </Typography>
      <Stack component="ol" direction={{ xs: 'column', sm: 'row' }} sx={{ p: 0, m: 0 }} gap={1}>
        {plan.map(topic => {
          const done = received.has(topic);
          const running = active && !stopped && !done && review.currentCheck === topic;
          return (
            <Stack key={topic} component="li" direction="row" alignItems="center"
              gap={1} sx={{ flex: 1, minWidth: 0, borderTop: 1, borderColor: 'divider', pt: 1 }}>
              {done ? <CheckCircleOutline color="success" fontSize="small" /> :
                running ? <CircularProgress size={18} aria-label={labels[topic] + ' in progress'} /> :
                  <RadioButtonUnchecked color="disabled" fontSize="small" />}
              <Box>
                <Typography variant="body2" fontWeight={600}>{labels[topic]}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {done ? 'Received' : running ? 'In progress' : stopped ? 'Not received' : 'Pending'}
                </Typography>
              </Box>
            </Stack>
          );
        })}
      </Stack>
    </Stack>
  );
}
