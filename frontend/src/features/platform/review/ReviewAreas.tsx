import ArrowDownward from '@mui/icons-material/ArrowDownward';
import ArrowUpward from '@mui/icons-material/ArrowUpward';
import {
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  IconButton,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';

import { reviewAreaLabels, type ReviewArea } from './reviewModel';

const explanations: Record<ReviewArea, string> = {
  PERFORMANCE: 'Slow responses and unnecessary work',
  RELIABILITY: 'Failures, retries and incomplete updates',
  MAINTAINABILITY: 'Naming, clarity and how easy the code is to follow',
  DEVOPS: 'Build, delivery and rollback steps in the repository',
  ARCHITECTURE: 'Component responsibilities and dependencies',
  CONTROLS:
    'Inventory of documented claims, observed defensive checks, CI attestations and tests. Effectiveness unverified.',
};

type SelectionProps = {
  areas: ReviewArea[];
  disabled: boolean;
  onChange: (areas: ReviewArea[]) => void;
};

export default function ReviewAreas({
  areas,
  availableAreas,
  max,
  disabled,
  onChange,
}: SelectionProps & {
  availableAreas: ReviewArea[];
  max: number;
}) {
  const limited = availableAreas.length > max;
  const unavailable = !availableAreas.length || !max;

  return (
    <Box component="fieldset" sx={{ border: 0, minWidth: 0, p: 0, m: 0 }}>
      <Typography component="legend" fontWeight={600}>
        Engineering skills
      </Typography>
      <Stack
        direction="row"
        flexWrap="wrap"
        alignItems="center"
        justifyContent="space-between"
        gap={1}
      >
        <Typography variant="body2" color="text.secondary" aria-live="polite">
          {areas.length} of {availableAreas.length} selected · Owner limit: {max} per review
        </Typography>
        <Button
          size="small"
          disabled={disabled || unavailable || limited || areas.length === availableAreas.length}
          onClick={() => onChange(availableAreas)}
        >
          Select all available
        </Button>
      </Stack>
      {unavailable ? (
        <Typography variant="body2" color="text.secondary">
          No engineering skills are available for this review.
        </Typography>
      ) : (
        limited && (
          <Typography variant="body2" color="text.secondary">
            {areas.length === max
              ? 'Limit reached. Deselect a skill to choose another.'
              : 'Your allowance does not cover all available skills in one review.'}
          </Typography>
        )
      )}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
          gap: 1,
          my: 1,
        }}
      >
        {availableAreas.map(area => {
          const checked = areas.includes(area);
          return (
            <FormControlLabel
              key={area}
              sx={{
                minWidth: 0,
                m: 0,
                pr: 1,
                py: 1,
                borderRadius: 1,
                bgcolor: checked ? 'action.selected' : 'background.paper',
                border: 1,
                borderColor: checked ? 'primary.main' : 'divider',
              }}
              control={
                <Checkbox
                  checked={checked}
                  disabled={disabled || (!checked && areas.length >= max)}
                  onChange={() =>
                    onChange(checked ? areas.filter(value => value !== area) : [...areas, area])
                  }
                />
              }
              label={
                <>
                  <Typography component="span" display="block" fontWeight={600}>
                    {reviewAreaLabels[area]}
                  </Typography>
                  <Typography component="span" variant="body2" color="text.secondary">
                    {explanations[area]}
                  </Typography>
                </>
              }
            />
          );
        })}
      </Box>
      {!unavailable && <ReviewOrder areas={areas} disabled={disabled} onChange={onChange} />}
    </Box>
  );
}

function ReviewOrder({ areas, disabled, onChange }: SelectionProps) {
  const move = (area: ReviewArea, to: number) => {
    const next = areas.filter(value => value !== area);
    next.splice(to, 0, area);
    onChange(next);
  };
  if (!areas.length) {
    return (
      <Typography variant="body2" role="status">
        Select at least one skill.
      </Typography>
    );
  }
  return (
    <Box aria-live="polite">
      <Typography variant="body2" fontWeight={600}>
        Review order · {areas.length + 1} checks
      </Typography>
      <Box component="ol" aria-label="Review order" sx={{ my: 0.5, pl: 3, typography: 'body2' }}>
        <Box component="li" sx={{ py: 0.75 }}>
          Overview
        </Box>
        {areas.map((area, index) => (
          <Box component="li" key={area} sx={{ borderTop: 1, borderColor: 'divider' }}>
            <Stack direction="row" alignItems="center" gap={0.5} minHeight={36}>
              <Box component="span" flex={1}>
                {reviewAreaLabels[area]}
              </Box>
              {areas.length > 1 &&
                [-1, 1].map(delta => {
                  const to = index + delta;
                  const label = `Move ${reviewAreaLabels[area]} ${delta < 0 ? 'up' : 'down'}`;
                  return (
                    <Tooltip title={label} key={delta} describeChild>
                      <span>
                        <IconButton
                          aria-label={label}
                          disabled={disabled || to < 0 || to >= areas.length}
                          onClick={() => move(area, to)}
                        >
                          {delta < 0 ? (
                            <ArrowUpward fontSize="small" />
                          ) : (
                            <ArrowDownward fontSize="small" />
                          )}
                        </IconButton>
                      </span>
                    </Tooltip>
                  );
                })}
            </Stack>
          </Box>
        ))}
      </Box>
    </Box>
  );
}
