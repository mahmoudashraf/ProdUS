import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline';
import RadioButtonUnchecked from '@mui/icons-material/RadioButtonUnchecked';
import { Box, CircularProgress, Stack, Typography } from '@mui/material';

import { areaLabel, type reviewChecks, type ReviewReport } from './reviewModel';

export default function ReviewSequence({
  review,
  active,
  checks,
  readOnly,
}: {
  review: ReviewReport;
  active: boolean;
  checks: ReturnType<typeof reviewChecks>;
  readOnly: boolean;
}) {
  const { plan, topics, received } = checks;
  const stopped = !!review.outcome || ['failed', 'cancelled', 'expired'].includes(review.jobState);
  if (readOnly && !received) {
    return (
      <Typography variant="body2">
        Approved checks: {plan.map(topic => areaLabel(topic, review.skills)).join(' / ')}
      </Typography>
    );
  }
  return (
    <Stack spacing={1} aria-label="Review sequence" role="group">
      <Typography variant="body2" fontWeight={600} aria-live="polite">
        {received} of {plan.length} {checks.safeguardsOnly ? 'inventory steps' : 'checks'}{' '}
        {readOnly ? 'retained' : 'received'}
      </Typography>
      <Box
        component="ol"
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 175px), 1fr))',
          p: 0,
          m: 0,
          gap: 1,
        }}
      >
        {plan.map(topic => {
          const done = topics.has(topic);
          const running = active && !stopped && !done && review.currentCheck === topic;
          return (
            <Stack
              key={topic}
              component="li"
              direction="row"
              alignItems="center"
              gap={1}
              sx={{ flex: 1, minWidth: 0, borderTop: 1, borderColor: 'divider', pt: 1 }}
            >
              {done ? (
                <CheckCircleOutline color="success" fontSize="small" />
              ) : running ? (
                <CircularProgress
                  size={18}
                  aria-label={areaLabel(topic, review.skills) + ' in progress'}
                />
              ) : (
                <RadioButtonUnchecked color="disabled" fontSize="small" />
              )}
              <Box>
                <Typography variant="body2" fontWeight={600}>
                  {areaLabel(topic, review.skills)}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {done
                    ? 'Received'
                    : readOnly
                      ? 'Not retained'
                      : running
                        ? 'In progress'
                        : stopped
                          ? 'Not received'
                          : 'Pending'}
                </Typography>
              </Box>
            </Stack>
          );
        })}
      </Box>
    </Stack>
  );
}
