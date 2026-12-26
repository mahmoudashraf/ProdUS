import AutoAwesomeOutlined from '@mui/icons-material/AutoAwesomeOutlined';
import CodeOutlined from '@mui/icons-material/CodeOutlined';
import CreditCardOutlined from '@mui/icons-material/CreditCardOutlined';
import DevicesOutlined from '@mui/icons-material/DevicesOutlined';
import FactCheckOutlined from '@mui/icons-material/FactCheckOutlined';
import GroupOutlined from '@mui/icons-material/GroupOutlined';
import KeyboardArrowDown from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowUp from '@mui/icons-material/KeyboardArrowUp';
import RocketLaunchOutlined from '@mui/icons-material/RocketLaunchOutlined';
import SavingsOutlined from '@mui/icons-material/SavingsOutlined';
import SearchOutlined from '@mui/icons-material/SearchOutlined';
import SourceOutlined from '@mui/icons-material/SourceOutlined';
import SpeedOutlined from '@mui/icons-material/SpeedOutlined';
import StorageOutlined from '@mui/icons-material/StorageOutlined';
import {
  Box,
  Button,
  ButtonBase,
  Checkbox,
  FormControlLabel,
  InputAdornment,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { useState } from 'react';

import { areaLabel, type SkillCard, type ReviewArea, type ReviewPackage } from './reviewModel';

const icons: Record<string, typeof SourceOutlined> = {
  product: FactCheckOutlined,
  customers: GroupOutlined,
  speed: SpeedOutlined,
  experience: DevicesOutlined,
  reliability: StorageOutlined,
  cleanup: CodeOutlined,
  production: RocketLaunchOutlined,
  cost: SavingsOutlined,
  ai: AutoAwesomeOutlined,
  payments: CreditCardOutlined,
};

type Props = {
  selected: ReviewArea[];
  available: ReviewArea[];
  packages: ReviewPackage[];
  explanations: Partial<Record<ReviewArea, string>>;
  skills: SkillCard[];
  disabled: boolean;
  max: number;
  onPreview: () => void;
  onChange: (selection: ReviewArea[]) => void;
};

export default function ReviewPackages({
  selected,
  available,
  packages,
  explanations,
  skills,
  disabled,
  max,
  onPreview,
  onChange,
}: Props) {
  // Never silently substitute a partial package if a client or worker is behind.
  const choices = packages.filter(
    item =>
      item.areas.length > 0 &&
      item.areas.length <= 6 &&
      new Set(item.areas).size === item.areas.length &&
      item.areas.every(area => available.includes(area))
  );
  const [custom, setCustom] = useState(false);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [previewId, setPreviewId] = useState('');
  const showSkills = custom || choices.length === 0;
  const match = choices.find(
    item =>
      item.areas.length === selected.length && item.areas.every((area, i) => selected[i] === area)
  );
  const preview = choices.find(item => item.id === previewId) ?? match;
  const query = search.trim().toLowerCase();
  const detail = (area: ReviewArea) => skills.find(skill => skill.area === area);
  const visible = available.filter(area =>
    [
      areaLabel(area, skills),
      area.replaceAll('_', ' '),
      explanations[area],
      detail(area)?.category,
      detail(area)?.description,
      detail(area)?.service,
    ]
      .join(' ')
      .toLowerCase()
      .includes(query)
  );
  const tooLarge = preview && preview.areas.length > max;

  return (
    <Stack spacing={1.25}>
      <Typography variant="h4" component="h3">
        What do you want to improve?
      </Typography>
      {!!choices.length && (
        <Tabs
          value={custom ? 'skills' : 'packages'}
          aria-label="Review scope"
          variant="fullWidth"
          onChange={(_, tab) => {
            setCustom(tab === 'skills');
            setPreviewId('');
          }}
        >
          <Tab value="packages" label="Review packages" />
          <Tab value="skills" label="Choose skills" />
        </Tabs>
      )}
      {!showSkills ? (
        <>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,minmax(0,1fr))' },
              gap: 1,
            }}
          >
            {choices
              .filter((item, index) => expanded || index < 4 || item === preview)
              .map(item => {
                const Icon = icons[item.id] ?? SourceOutlined;
                const active = item === preview;
                return (
                  <ButtonBase
                    key={item.id}
                    aria-pressed={active}
                    disabled={disabled}
                    onClick={() => {
                      if (preview !== item) onPreview();
                      setPreviewId(item.id);
                    }}
                    sx={{
                      textAlign: 'left',
                      justifyContent: 'flex-start',
                      border: 1,
                      borderRadius: 1,
                      p: 1.5,
                      gap: 1.25,
                      borderColor: active ? 'primary.main' : 'divider',
                      bgcolor: active ? 'action.selected' : 'background.paper',
                      '&:hover': { bgcolor: 'action.hover' },
                      '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main' },
                    }}
                  >
                    <Icon color={active ? 'primary' : 'action'} />
                    <Box component="span">
                      <Typography component="span" display="block" fontWeight={600}>
                        {item.title}
                      </Typography>
                      <Typography component="span" variant="body2" color="text.secondary">
                        {item.areas.length} skills{item === match ? ' · Selected' : ''}
                      </Typography>
                    </Box>
                  </ButtonBase>
                );
              })}
          </Box>
          {choices.length > 4 && (
            <Button
              size="small"
              sx={{ alignSelf: 'center' }}
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
              endIcon={expanded ? <KeyboardArrowUp /> : <KeyboardArrowDown />}
            >
              {expanded ? 'Show fewer packages' : 'All ' + choices.length + ' packages'}
            </Button>
          )}
          {match && preview === match && (
            <Typography variant="body2">{match.description}</Typography>
          )}
          {preview && preview !== match && (
            <Stack spacing={0.75} sx={{ borderLeft: 3, borderColor: 'primary.main', pl: 1.5 }}>
              <Typography fontWeight={600}>Preview: {preview.title}</Typography>
              <Typography variant="body2">{preview.description}</Typography>
              <Typography color="text.secondary" variant="body2">
                {preview.areas.map(area => areaLabel(area, skills)).join(' · ')}
              </Typography>
              {tooLarge && (
                <Typography role="status" variant="body2">
                  This package needs {preview.areas.length} skills. Your limit is {max}. Select a
                  smaller set in Choose skills.
                </Typography>
              )}
              <Stack direction="row" gap={1} flexWrap="wrap">
                {!tooLarge && (
                  <Button
                    size="small"
                    variant="contained"
                    disabled={disabled}
                    onClick={() => {
                      setPreviewId('');
                      onChange([...preview.areas]);
                    }}
                  >
                    {selected.length ? 'Replace selection' : 'Use package'}
                  </Button>
                )}
                <Button
                  size="small"
                  variant="outlined"
                  disabled={disabled || !max}
                  onClick={() => {
                    setCustom(true);
                    setSearch('');
                    setPreviewId('');
                  }}
                >
                  Choose skills
                </Button>
              </Stack>
            </Stack>
          )}
        </>
      ) : (
        <>
          <TextField
            size="small"
            fullWidth
            label="Find a skill"
            type="search"
            value={search}
            onKeyDown={event => {
              if (event.key === 'Enter') event.preventDefault();
            }}
            onChange={event => setSearch(event.target.value)}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchOutlined />
                  </InputAdornment>
                ),
              },
            }}
          />
          <Box
            role="group"
            aria-label="Available skills"
            sx={{
              maxHeight: 380,
              overflowY: 'auto',
              overscrollBehavior: 'contain',
              scrollbarGutter: 'stable',
            }}
          >
            {!visible.length && (
              <Typography role="status" variant="body2">
                No matching skills.
              </Typography>
            )}
            {visible.map(area => {
              const active = selected.includes(area);
              return (
                <Stack
                  key={area}
                  direction="row"
                  alignItems="center"
                  sx={{
                    borderBottom: 1,
                    borderColor: 'divider',
                    py: 0.75,
                    bgcolor: active ? 'action.selected' : undefined,
                  }}
                >
                  <FormControlLabel
                    sx={{ m: 0, flex: 1, minWidth: 0 }}
                    control={
                      <Checkbox
                        checked={active}
                        disabled={disabled || (!active && selected.length >= max)}
                        onChange={() =>
                          onChange(
                            active ? selected.filter(code => code !== area) : [...selected, area]
                          )
                        }
                      />
                    }
                    label={
                      <>
                        <Typography component="span" display="block" fontWeight={600}>
                          {areaLabel(area, skills)}
                        </Typography>
                        <Typography component="span" variant="body2" color="text.secondary">
                          {detail(area)?.description ?? explanations[area]}
                        </Typography>
                        {detail(area) && (
                          <Typography
                            component="span"
                            display="block"
                            variant="caption"
                            color="primary.main"
                          >
                            {detail(area)?.category} · {detail(area)?.service}
                          </Typography>
                        )}
                      </>
                    }
                  />
                  <Button
                    size="small"
                    aria-label={'Select only ' + areaLabel(area, skills)}
                    sx={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                    disabled={disabled || !max || (active && selected.length === 1)}
                    onClick={() => onChange([area])}
                  >
                    Only this
                  </Button>
                </Stack>
              );
            })}
          </Box>
        </>
      )}
      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="center"
        gap={1}
        flexWrap="wrap"
      >
        <Typography variant="body2" aria-live="polite" fontWeight={600}>
          {match && !showSkills && preview === match
            ? 'Selected'
            : (match?.title ?? 'Current selection')}{' '}
          · {selected.length} of {max} skills
        </Typography>
        <Button size="small" disabled={disabled || !selected.length} onClick={() => onChange([])}>
          Clear selection
        </Button>
      </Stack>
    </Stack>
  );
}
