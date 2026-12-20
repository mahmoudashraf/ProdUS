import SwapVertOutlined from '@mui/icons-material/SwapVertOutlined';
import { Box, Button, Checkbox, FormControlLabel, Stack, Typography } from '@mui/material';

import { defaultAreas, reviewAreaLabels, type ReviewArea } from './reviewModel';

const explanations = {
  PERFORMANCE: 'Slow responses and unnecessary work',
  RELIABILITY: 'Failures, retries and incomplete updates',
};

export default function ReviewAreas({ areas, max, disabled, onChange }: {
  areas: ReviewArea[];
  max: number;
  disabled: boolean;
  onChange: (areas: ReviewArea[]) => void;
}) {
  return (
    <Box component="fieldset" sx={{ border: 0, minWidth: 0, p: 0, m: 0 }}>
      <Typography component="legend" fontWeight={600}>What should we check?</Typography>
      <Stack direction={{ xs: 'column', md: 'row' }} gap={1} my={1}>
        {defaultAreas.map(area => {
          const checked = areas.includes(area);
          return (
            <FormControlLabel
              key={area}
              sx={{ flex: 1, minWidth: 0, m: 0, pr: 1, py: 1, borderRadius: 1,
                bgcolor: checked ? 'action.selected' : 'background.paper', border: 1,
                borderColor: checked ? 'primary.main' : 'divider' }}
              control={<Checkbox checked={checked} disabled={disabled} onChange={() =>
                onChange(checked ? areas.filter(value => value !== area) :
                  max === 1 ? [area] : [...areas, area])} />}
              label={<>
                <Typography fontWeight={600}>{reviewAreaLabels[area]}</Typography>
                <Typography variant="body2" color="text.secondary">{explanations[area]}</Typography>
              </>}
            />
          );
        })}
      </Stack>
      <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1} aria-live="polite">
        <Typography variant="body2" fontWeight={600}>
          {areas.length ? [`${areas.length + 1} checks: Overview`, ...areas.map(area => reviewAreaLabels[area])].join(' then ')
            : 'Select at least one area.'}
        </Typography>
        {areas.length === 2 && (
          <Button size="small" disabled={disabled} startIcon={<SwapVertOutlined />}
            onClick={() => onChange([...areas].reverse())}>Switch order</Button>
        )}
      </Stack>
    </Box>
  );
}
