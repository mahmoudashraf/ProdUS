'use client';

import { ArrowForwardOutlined } from '@mui/icons-material';
import { Box, MenuItem, Stack, TextField, Typography } from '@mui/material';

import { SaveButton, Surface, TextInput, formatLabel } from './PlatformComponents';
import type { ProductOnboardingProfileValues } from './productOnboardingAiPayloads';
import { ProductProfile } from './types';

type ProductOnboardingManualProfilePanelProps = {
  values: ProductOnboardingProfileValues;
  isCreating: boolean;
  onValueChange: <TKey extends keyof ProductOnboardingProfileValues>(
    key: TKey,
    value: ProductOnboardingProfileValues[TKey]
  ) => void;
  onSubmit: (event?: React.FormEvent) => void | Promise<void>;
};

const stages: ProductProfile['businessStage'][] = ['PROTOTYPE', 'VALIDATED', 'LIVE', 'SCALING'];

export default function ProductOnboardingManualProfilePanel({
  values,
  isCreating,
  onValueChange,
  onSubmit,
}: ProductOnboardingManualProfilePanelProps) {
  return (
    <Surface id="manual-product-profile">
      <Box component="form" onSubmit={onSubmit}>
        <Stack spacing={2.25}>
          <Typography variant="h4" component="h2">
            Product details
          </Typography>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', md: '1.2fr 0.8fr' },
              gap: 2,
            }}
          >
            <TextInput
              label="Product name"
              value={values.name}
              onChange={name => onValueChange('name', name)}
            />
            <TextField
              select
              fullWidth
              label="Stage"
              value={values.businessStage}
              onChange={event =>
                onValueChange(
                  'businessStage',
                  event.target.value as ProductProfile['businessStage']
                )
              }
            >
              {stages.map(stage => (
                <MenuItem key={stage} value={stage}>
                  {formatLabel(stage)}
                </MenuItem>
              ))}
            </TextField>
          </Box>
          <TextInput
            label="What does it do and who is it for?"
            value={values.summary}
            onChange={summary => onValueChange('summary', summary)}
            multiline
          />
          <details>
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
              Links, technology and known risks (optional)
            </summary>
            <Stack mt={2} spacing={2}>
              <TextInput
                label="Tech stack"
                value={values.techStack}
                onChange={techStack => onValueChange('techStack', techStack)}
              />
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: '1fr',
                  gap: 2,
                }}
              >
                <TextInput
                  label="Product URL"
                  value={values.productUrl}
                  onChange={productUrl => onValueChange('productUrl', productUrl)}
                />
              </Box>
              <TextInput
                label="Known risks or constraints"
                value={values.riskProfile}
                onChange={riskProfile => onValueChange('riskProfile', riskProfile)}
                multiline
              />
            </Stack>
          </details>
          <Stack alignItems={{ sm: 'flex-start' }}>
            <SaveButton
              disabled={!values.name.trim() || !values.summary.trim() || isCreating}
              label={isCreating ? 'Preparing review...' : 'Review product'}
              endIcon={<ArrowForwardOutlined />}
            />
          </Stack>
        </Stack>
      </Box>
    </Surface>
  );
}
