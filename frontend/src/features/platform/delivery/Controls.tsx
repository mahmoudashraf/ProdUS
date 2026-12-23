import { Alert, Button, MenuItem, TextField, Typography, Stack } from '@mui/material';
import Link from 'next/link';

import { errorMessageFromUnknown } from '../platformTheme';
import type { CurrentUserSummary } from '../types';

import { person } from './model';
import type { Props, Work } from './useDelivery';

export function Assign({
  w,
  value,
  change,
  busy,
}: {
  w: Work;
  value: CurrentUserSummary | undefined;
  change: (id: string) => void;
  busy: boolean;
}) {
  const options = w.data.participantList.filter(p => p.active);
  if (!w.manage || !options.length) return <Typography>{person(value)}</Typography>;
  return (
    <TextField
      fullWidth
      select
      label="Responsible person"
      slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}
      value={value?.id || ''}
      disabled={busy}
      onChange={e => change(e.target.value)}
    >
      {!value && (
        <MenuItem disabled value="">
          Unassigned
        </MenuItem>
      )}
      {value && !options.some(p => p.user.id === value.id) && (
        <MenuItem disabled value={value.id}>
          {person(value)}
        </MenuItem>
      )}
      {options.map(p => (
        <MenuItem key={p.id} value={p.user.id}>
          {person(p.user)}
        </MenuItem>
      ))}
    </TextField>
  );
}
export function ErrorNotice({ error }: { error: unknown }) {
  return error ? <Alert severity="error">{errorMessageFromUnknown(error)}</Alert> : null;
}
export function Blocked({ w }: Props) {
  return (
    <Stack gap={1}>
      <Typography>Check the missing information above before changing this work.</Typography>
      <Button component={Link} href={w.links.home} sx={{ alignSelf: 'flex-start' }}>
        {w.workspace.name}
      </Button>
    </Stack>
  );
}
