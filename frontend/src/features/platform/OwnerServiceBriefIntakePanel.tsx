'use client';

import { Alert, Box, Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import Link from 'next/link';
import { useEffect, useRef, type FormEvent } from 'react';

import type { OwnerRequirementFormValues } from './ownerServicePlanTypes';
import { serviceUrl } from './services/model';
import type { ProductProfile, RequirementIntake, ServiceModule } from './types';

type OwnerServiceBriefIntakePanelProps = {
  selectedProduct?: ProductProfile | undefined;
  savedBrief?: RequirementIntake | undefined;
  initialService?: string | undefined;
  values: OwnerRequirementFormValues;
  requirements: RequirementIntake[];
  catalogModules: ServiceModule[];
  isCreatingRequirement: boolean;
  isBuildingPackage: boolean;
  onValueChange: <K extends keyof OwnerRequirementFormValues>(
    key: K,
    value: OwnerRequirementFormValues[K]
  ) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onBuildPackage: (requirementId: string) => void;
};

export default function OwnerServiceBriefIntakePanel({
  selectedProduct,
  savedBrief,
  initialService,
  values,
  catalogModules,
  isCreatingRequirement,
  isBuildingPackage,
  onValueChange,
  onSubmit,
  onBuildPackage,
}: OwnerServiceBriefIntakePanelProps) {
  const submitted = useRef(false);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (initialService !== values.requestedServiceModuleId)
      onValueChange('requestedServiceModuleId', initialService || null);
  }, [initialService, onValueChange, values.requestedServiceModuleId]);
  const saved =
    submitted.current && savedBrief && savedBrief.productProfile?.id === selectedProduct?.id
      ? savedBrief
      : undefined;
  if (saved && selectedProduct)
    return (
      <Stack spacing={2}>
        <Alert severity="success">
          Brief saved for {selectedProduct.name}. No one has been contacted.
        </Alert>
        <Typography>{saved.businessGoal}</Typography>
        <Button variant="contained" component={Link} href={serviceUrl(selectedProduct.id, 'plan')}>
          Review service plans
        </Button>
        <Button disabled={isBuildingPackage} onClick={() => onBuildPackage(saved.id)}>
          Create plan from this brief
        </Button>
      </Stack>
    );
  return (
    <Box
      component="form"
      onSubmit={e => {
        submitted.current = true;
        onSubmit(e);
      }}
    >
      <Stack spacing={2}>
        <Typography variant="h4">What do you need?</Typography>
        <TextField
          select
          label="Requested service"
          value={values.requestedServiceModuleId || ''}
          onChange={e => onValueChange('requestedServiceModuleId', e.target.value || null)}
        >
          <MenuItem value="">Custom work or general assessment</MenuItem>
          {catalogModules.map(m => (
            <MenuItem key={m.id} value={m.id}>
              {m.name}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          label="What outcome do you want?"
          value={values.businessGoal}
          multiline
          minRows={4}
          onChange={e => onValueChange('businessGoal', e.target.value)}
        />
        <Typography color="text.secondary">
          This saves a brief for your product. It doesn’t send a request to anyone or start
          delivery.
        </Typography>
        <Button
          type="submit"
          variant="contained"
          disabled={!selectedProduct || !values.businessGoal.trim() || isCreatingRequirement}
          sx={{ alignSelf: 'flex-start' }}
        >
          {isCreatingRequirement ? 'Saving…' : 'Save brief'}
        </Button>
      </Stack>
    </Box>
  );
}
