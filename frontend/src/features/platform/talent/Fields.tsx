import { Alert, Autocomplete, Box, MenuItem, Stack, TextField, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import type { TextFieldProps } from '@mui/material';
import type { Label } from './model';

export function Pair({ children }: { children: ReactNode }) {
  return (
    <Box
      display="grid"
      gap={2}
      gridTemplateColumns={{ xs: 'minmax(0,1fr)', sm: 'repeat(2,minmax(0,1fr))' }}
    >
      {children}
    </Box>
  );
}
export function Services({
  choices,
  value,
  change,
  limit = 6,
  required = true,
}: {
  choices: Label[];
  value: string[];
  change: (ids: string[]) => void;
  limit?: number;
  required?: boolean;
}) {
  return (
    <Autocomplete
      multiple
      filterSelectedOptions
      options={choices}
      getOptionLabel={s => s.name}
      value={choices.filter(s => value.includes(s.id))}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      onChange={(_, rows) => change(rows.map(s => s.id))}
      getOptionDisabled={() => value.length >= limit}
      renderInput={params => (
        <TextField
          {...(params as TextFieldProps)}
          size="medium"
          label="Services"
          placeholder={value.length ? '' : 'Search services'}
          required={required && !value.length}
        />
      )}
    />
  );
}
export function Money({
  value,
  change,
  currency,
  select,
  label,
}: {
  value: number | null;
  change: (amount: number | null) => void;
  currency: string;
  select?: (currency: string) => void;
  label: string;
}) {
  return (
    <Stack direction="row" gap={1}>
      <TextField
        type="number"
        fullWidth
        label={label}
        inputProps={{ min: '0.01', step: '0.01', max: '1000000' }}
        value={value === null ? '' : value / 100}
        onChange={e =>
          change(e.target.value === '' ? null : Math.round(Number(e.target.value) * 100))
        }
      />
      {select && (
        <TextField
          sx={{ minWidth: 95 }}
          label="Currency"
          select
          value={currency}
          onChange={e => select(e.target.value)}
        >
          {['USD', 'GBP', 'EUR'].map(v => (
            <MenuItem key={v} value={v}>
              {v}
            </MenuItem>
          ))}
        </TextField>
      )}
    </Stack>
  );
}
export function Trouble({ error }: { error: unknown }) {
  if (!error) return null;
  const message = (error as { response?: { data?: { detail?: string } } }).response?.data?.detail;
  return (
    <Alert severity="warning">
      {message ?? 'Could not confirm the change. Refresh to check the latest details.'}
    </Alert>
  );
}
export function Caption({ children }: { children: ReactNode }) {
  return (
    <Typography variant="body2" color="text.secondary">
      {children}
    </Typography>
  );
}
