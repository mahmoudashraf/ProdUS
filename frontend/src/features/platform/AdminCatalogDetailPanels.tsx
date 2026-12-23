'use client';
import { CategoryOutlined } from '@mui/icons-material';
import { Box, Stack } from '@mui/material';
import type { FormEvent } from 'react';

import type { CategoryPayload } from './adminCatalogModel';
import { SaveButton, SectionTitle, Surface, TextInput, appleColors } from './PlatformComponents';
export function AdminCatalogCreateCategoryPanel({
  form,
  isCreating,
  onChange,
  onSubmit,
}: {
  form: CategoryPayload;
  isCreating: boolean;
  onChange: (form: CategoryPayload) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <Surface>
      <SectionTitle
        title="Create Category"
        action={<CategoryOutlined sx={{ color: appleColors.purple }} />}
      />
      <Box component="form" onSubmit={onSubmit}>
        <Stack spacing={2}>
          <TextInput
            label="Category name"
            value={form.name}
            onChange={name => onChange({ ...form, name })}
          />
          <TextInput
            label="Slug"
            value={form.slug}
            onChange={slug => onChange({ ...form, slug })}
          />
          <TextInput
            label="Description"
            value={form.description}
            onChange={description => onChange({ ...form, description })}
            multiline
          />
          <SaveButton disabled={!form.name || !form.slug || isCreating} label="Create category" />
        </Stack>
      </Box>
    </Surface>
  );
}
