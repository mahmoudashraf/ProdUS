'use client';

import { ArrowForwardOutlined, EditOutlined, PlaylistAddCheckOutlined } from '@mui/icons-material';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';

import { PastelChip, SectionTitle, Surface, appleColors, formatLabel } from './PlatformComponents';
import type { ProductOnboardingProfileValues } from './productOnboardingAiPayloads';
import type { ProductizationCart } from './types';

export default function ProductCreationReviewPanel({
  cart,
  isCreating,
  isRemovingService,
  values,
  onBackToProfile,
  onChangeServices,
  onCreate,
  onRemoveService,
}: {
  cart?: ProductizationCart | undefined;
  isCreating: boolean;
  isRemovingService?: boolean;
  values: ProductOnboardingProfileValues;
  onBackToProfile: () => void;
  onChangeServices: () => void;
  onCreate: () => void | Promise<void>;
  onRemoveService: (itemId: string) => void;
}) {
  const services = cart?.serviceItems || [];
  const canCreate = Boolean(values.name.trim() && values.summary.trim());

  return (
    <Stack spacing={2.5}>
      <Surface>
        <Stack spacing={2} sx={{ overflowWrap: 'anywhere' }}>
          <Box>
            <Typography color="text.secondary">{formatLabel(values.businessStage)}</Typography>
            <Typography component="h2" variant="h2" my={1}>
              {values.name || 'Unnamed product'}
            </Typography>
            <Typography variant="body1">{values.summary}</Typography>
          </Box>
          {values.productUrl && <ReviewField label="Product URL" value={values.productUrl} />}
          {values.repositoryUrl && (
            <ReviewField label="Verified GitHub repository" value={values.repositoryUrl} />
          )}
          {values.techStack && <ReviewField label="Technology" value={values.techStack} />}
          {values.riskProfile && (
            <ReviewField label="Known risks or constraints" value={values.riskProfile} />
          )}
          {!canCreate && (
            <Alert severity="warning">
              Add a name and description before creating the product.
            </Alert>
          )}
          <Typography color="text.secondary">
            Creating a product doesn&apos;t run a review or start paid work.
            {!!services.length && ' Your draft services stay in your plan.'}
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} gap={1}>
            <Button
              variant="contained"
              endIcon={<ArrowForwardOutlined />}
              disabled={!canCreate || isCreating || !!isRemovingService}
              onClick={onCreate}
              sx={{ minHeight: 44 }}
            >
              {isCreating ? 'Creating...' : 'Create product'}
            </Button>
            <Button startIcon={<EditOutlined />} disabled={isCreating} onClick={onBackToProfile}>
              Edit details
            </Button>
          </Stack>
        </Stack>
      </Surface>
      {!!services.length && (
        <details open>
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
            Draft services ({services.length})
          </summary>
          <Surface>
            <SectionTitle
              title="Selected services"
              action={
                <PastelChip
                  label={`${services.length}`}
                  accent={services.length ? appleColors.green : appleColors.amber}
                  bg={services.length ? '#e7f8ee' : '#fff4dc'}
                />
              }
            />
            {services.length ? (
              <Stack spacing={1.25}>
                {services.map(item => (
                  <Box
                    key={item.id}
                    sx={{
                      p: 1.4,
                      border: '1px solid',
                      borderColor: appleColors.line,
                      borderRadius: 1,
                      bgcolor: '#fbfdff',
                    }}
                  >
                    <Stack
                      direction={{ xs: 'column', md: 'row' }}
                      spacing={1.25}
                      justifyContent="space-between"
                    >
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 950 }}>{item.serviceModule.name}</Typography>
                        <Typography
                          variant="body2"
                          color="text.secondary"
                          sx={{ mt: 0.5, lineHeight: 1.55 }}
                        >
                          {item.notes ||
                            item.serviceModule.ownerOutcome ||
                            item.serviceModule.description ||
                            'Selected in Planning.'}
                        </Typography>
                      </Box>
                      <Button
                        variant="outlined"
                        color="error"
                        size="small"
                        disabled={!!isRemovingService}
                        onClick={() => onRemoveService(item.id)}
                        sx={{
                          minHeight: 34,
                          alignSelf: { xs: 'flex-start', md: 'center' },
                          flexShrink: 0,
                        }}
                      >
                        Remove
                      </Button>
                    </Stack>
                  </Box>
                ))}
              </Stack>
            ) : (
              <Typography color="text.secondary" sx={{ lineHeight: 1.6 }}>
                No services are selected yet. You can still create the product and choose services
                later.
              </Typography>
            )}
            <Button
              variant="outlined"
              startIcon={<PlaylistAddCheckOutlined />}
              onClick={onChangeServices}
              sx={{ minHeight: 40, mt: 1.5 }}
            >
              Choose services
            </Button>
          </Surface>
        </details>
      )}
    </Stack>
  );
}

function ReviewField({ label, value }: { label: string; value: string }) {
  return (
    <Box sx={{ borderTop: '1px solid', borderColor: appleColors.line, pt: 1 }}>
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Typography sx={{ fontWeight: 900, mt: 0.25, overflowWrap: 'anywhere' }}>{value}</Typography>
    </Box>
  );
}
