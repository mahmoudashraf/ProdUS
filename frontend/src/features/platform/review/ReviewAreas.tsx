import ArrowDownward from '@mui/icons-material/ArrowDownward';
import ArrowUpward from '@mui/icons-material/ArrowUpward';
import CodeOutlined from '@mui/icons-material/CodeOutlined';
import DownloadOutlined from '@mui/icons-material/DownloadOutlined';
import RemoveCircleOutline from '@mui/icons-material/RemoveCircleOutline';
import RocketLaunchOutlined from '@mui/icons-material/RocketLaunchOutlined';
import SpeedOutlined from '@mui/icons-material/SpeedOutlined';
import StorageOutlined from '@mui/icons-material/StorageOutlined';
import {
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  IconButton,
  Stack,
  Tab,
  Tabs,
  Tooltip,
  Typography,
} from '@mui/material';
import { useState } from 'react';

import {
  productSkillLabels,
  areaLabel,
  type SkillCard,
  type ReviewArea,
  type ReviewPackage,
} from './reviewModel';
import ReviewPackages from './ReviewPackages';

const icons = {
  SQL_QUERIES: StorageOutlined,
  REQUEST_LATENCY: SpeedOutlined,
  CODE_SIZE: CodeOutlined,
  FRONTEND_WEIGHT: DownloadOutlined,
  DELIVERY_PIPELINE: RocketLaunchOutlined,
};
const focused = (area: ReviewArea): area is keyof typeof icons => Object.hasOwn(icons, area);

const explanations: Partial<Record<ReviewArea, string>> = {
  LIVE_FUNCTIONS: 'Check for mock data or success messages that hide unfinished work.',
  FEATURE_GAPS: 'Find visible actions that stop before doing what they promise.',
  API_CONTRACTS: 'Compare what screens send and expect with what the server accepts and returns.',
  CRITICAL_FLOW: 'Follow a first-time customer from entry to the promised result in code.',
  DATA_INTEGRITY: 'Check whether repeated or interrupted work could leave conflicting records.',
  BUSINESS_RULES: 'Compare specific product promises with calculations, limits and dates.',
  TEST_GAPS: 'Find regressions the current tests would miss.',
  AI_CODE_CLEANUP:
    'Look for conflicting implementations of the same feature, regardless of who wrote them.',
  ERROR_RECOVERY: 'Check whether people can recover without losing work or repeating a request.',
  OBSERVABILITY: 'Check whether a failed action would leave a useful signal for the team.',
  ENV_CONFIG: 'Compare build, startup and configuration requirements.',
  INTEGRATIONS: 'Trace delayed or repeated replies from other services.',
  AI_QUALITY: 'Trace selected facts, response handling and failures behind AI features.',
  PAYMENTS: 'Check checkout, payment status and order fulfilment.',
  RESOURCE_COST: 'Find repeated paid work, storage or processing that could be avoided.',
  PERFORMANCE: 'Slow responses and unnecessary work',
  RELIABILITY: 'Failures, retries and incomplete updates',
  MAINTAINABILITY: 'Naming, clarity and how easy the code is to follow',
  DEVOPS: 'Build, delivery and rollback steps in the repository',
  ARCHITECTURE: 'Component responsibilities and dependencies',
  SQL_QUERIES: 'Find repeated database calls and queries that fetch too much data.',
  REQUEST_LATENCY: 'Spot slow steps that make customers wait for a response.',
  CODE_SIZE: 'Find repeated logic that could be simplified without changing behaviour.',
  FRONTEND_WEIGHT: 'Spot heavy scripts and assets that could load later.',
  DELIVERY_PIPELINE: 'Check for missing build, test and release steps in the code.',
  CONTROLS:
    'Lists existing safeguards, test definitions and recorded results. Does not scan for vulnerabilities or test whether safeguards work.',
};

type SelectionProps = {
  areas: ReviewArea[];
  disabled: boolean;
  onChange: (areas: ReviewArea[]) => void;
};

export default function ReviewAreas({
  areas,
  availableAreas,
  packages = [],
  skills = [],
  max,
  disabled,
  onPreview,
  onChange,
}: SelectionProps & {
  onPreview: () => void;
  availableAreas: ReviewArea[];
  packages?: ReviewPackage[];
  skills?: SkillCard[];
  max: number;
}) {
  const limited = availableAreas.length > max;
  const unavailable = !availableAreas.length || !max;
  const [general, setGeneral] = useState(false);
  const improvements = availableAreas.filter(focused);
  const broader = availableAreas.filter(area => !focused(area));
  const split = improvements.length > 0 && broader.length > 0;
  const showFocus = improvements.length > 0 && !(split && general);
  const focusCount = areas.filter(focused).length;
  const otherSelections = areas.filter(area => focused(area) !== showFocus);
  const toggle = (area: ReviewArea) =>
    onChange(areas.includes(area) ? areas.filter(value => value !== area) : [...areas, area]);

  if (skills.length || availableAreas.some(area => Object.hasOwn(productSkillLabels, area))) {
    return (
      <Stack spacing={1.5} sx={{ minWidth: 0 }}>
        <ReviewPackages
          available={availableAreas}
          selected={areas}
          disabled={disabled}
          max={max}
          packages={packages}
          skills={skills}
          explanations={explanations}
          onPreview={onPreview}
          onChange={onChange}
        />
        <ReviewOrder
          areas={areas}
          skills={skills}
          disabled={disabled}
          onChange={onChange}
          removable
        />
      </Stack>
    );
  }

  return (
    <Box component="fieldset" sx={{ border: 0, minWidth: 0, p: 0, m: 0 }}>
      <Typography component="legend" variant={split ? 'h4' : 'body1'} fontWeight={600}>
        {improvements.length ? 'What do you want to improve?' : 'Engineering skills'}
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
        {improvements.length > 0 && limited ? (
          <Button size="small" disabled={disabled || !areas.length} onClick={() => onChange([])}>
            Clear selection
          </Button>
        ) : (
          <Button
            size="small"
            disabled={disabled || unavailable || limited || areas.length === availableAreas.length}
            onClick={() => onChange(availableAreas)}
          >
            Select all available
          </Button>
        )}
      </Stack>
      {unavailable ? (
        <Typography variant="body2" color="text.secondary">
          No engineering skills are available for this review.
        </Typography>
      ) : (
        limited &&
        (areas.length === max || max < 6) && (
          <Typography variant="body2" color="text.secondary">
            {areas.length === max
              ? 'Limit reached. Deselect a skill to choose another.'
              : 'Your allowance does not cover all available skills in one review.'}
          </Typography>
        )
      )}
      {split && otherSelections.length > 0 && (
        <Typography variant="body2" color="text.primary">
          Also selected: {otherSelections.map(area => areaLabel(area, skills)).join(' · ')}
        </Typography>
      )}
      {split && (
        <Tabs
          aria-label="Review skills"
          value={general ? 'general' : 'focused'}
          onChange={(_, tab) => setGeneral(tab === 'general')}
          variant="fullWidth"
        >
          <Tab value="focused" label={'Focused (' + focusCount + ')'} />
          <Tab value="general" label={'General (' + (areas.length - focusCount) + ')'} />
        </Tabs>
      )}
      {showFocus ? (
        <Stack divider={<Box sx={{ borderBottom: 1, borderColor: 'divider' }} />} sx={{ mb: 1 }}>
          {improvements.map(area => {
            const checked = areas.includes(area);
            const Icon = icons[area];
            return (
              <Stack
                direction="row"
                key={area}
                alignItems="center"
                sx={{ py: 1, pr: 0.5, bgcolor: checked ? 'action.selected' : undefined }}
              >
                <FormControlLabel
                  sx={{ minWidth: 0, m: 0, flex: 1 }}
                  control={
                    <Checkbox
                      checked={checked}
                      onChange={() => toggle(area)}
                      disabled={disabled || (!checked && areas.length >= max)}
                    />
                  }
                  label={
                    <Stack component="span" direction="row" spacing={1.5} alignItems="center">
                      <Icon
                        color={checked ? 'primary' : 'action'}
                        sx={{ display: { xs: 'none', sm: 'block' } }}
                      />
                      <Box component="span">
                        <Typography component="span" display="block" fontWeight={600}>
                          {areaLabel(area, skills)}
                        </Typography>
                        <Typography component="span" variant="body2" color="text.secondary">
                          {explanations[area]}
                        </Typography>
                      </Box>
                    </Stack>
                  }
                />
                <Button
                  size="small"
                  aria-label={'Select only ' + areaLabel(area, skills)}
                  disabled={disabled || unavailable || (checked && areas.length === 1)}
                  onClick={() => onChange([area])}
                  sx={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                >
                  Only this
                </Button>
              </Stack>
            );
          })}
        </Stack>
      ) : (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
            gap: 1,
            my: 1,
          }}
        >
          {broader.map(area => {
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
                    onChange={() => toggle(area)}
                  />
                }
                label={
                  <>
                    <Typography component="span" display="block" fontWeight={600}>
                      {areaLabel(area, skills)}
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
      )}
      {!unavailable && <ReviewOrder areas={areas} disabled={disabled} onChange={onChange} />}
    </Box>
  );
}

function ReviewOrder({
  areas,
  disabled,
  onChange,
  removable,
  skills,
}: SelectionProps & { removable?: boolean; skills?: SkillCard[] }) {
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
                {areaLabel(area, skills)}
              </Box>
              {areas.length > 1 &&
                [-1, 1].map(delta => {
                  const to = index + delta;
                  const label = `Move ${areaLabel(area, skills)} ${delta < 0 ? 'up' : 'down'}`;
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
              {removable && (
                <Tooltip title={'Remove ' + areaLabel(area, skills)} describeChild>
                  <span>
                    <IconButton
                      disabled={disabled}
                      aria-label={'Remove ' + areaLabel(area, skills)}
                      onClick={() => onChange(areas.filter(value => value !== area))}
                    >
                      <RemoveCircleOutline fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
              )}
            </Stack>
          </Box>
        ))}
      </Box>
    </Box>
  );
}
