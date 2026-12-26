import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  Stack,
  Typography,
} from '@mui/material';
import { IconLock, IconRefresh } from '@tabler/icons-react';
import type { ReactNode } from 'react';

import { Next } from './Indicators';

export function Missing() {
  return (
    <Alert severity="info">
      This record is no longer in the available list. Return to the list to see the latest records.
    </Alert>
  );
}
export function Restricted({ retry }: { retry?: () => void }) {
  return (
    <Stack spacing={2} alignItems="flex-start" sx={{ py: 5 }}>
      <IconLock />
      <Typography variant="h2">Admin access required</Typography>
      <Typography>These records are not available to this account.</Typography>
      {retry ? (
        <Button variant="outlined" onClick={retry}>
          Check access again
        </Button>
      ) : (
        <Next href="/dashboard">Return home</Next>
      )}
    </Stack>
  );
}
export function Confirm({
  title,
  children,
  action,
  pending,
  disabled,
  onClose,
  onAccept,
}: {
  title: string;
  children: ReactNode;
  action: string;
  pending: boolean;
  disabled?: boolean;
  onClose: () => void;
  onAccept: () => void;
}) {
  return (
    <Dialog
      open
      onClose={pending ? undefined : onClose}
      fullWidth
      maxWidth="xs"
      aria-labelledby="confirm-admin"
    >
      <DialogTitle id="confirm-admin">{title}</DialogTitle>
      <DialogContent sx={{ overflowWrap: 'anywhere', lineHeight: 1.6 }}>{children}</DialogContent>
      <DialogActions sx={{ p: 2, flexWrap: 'wrap', gap: 1 }}>
        <Button disabled={pending} autoFocus onClick={onClose}>
          Go back
        </Button>
        <Button disabled={pending || !!disabled} variant="contained" onClick={onAccept}>
          {pending ? 'Working...' : action}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

type LoadState = { isLoading: boolean; error: unknown; refetch: () => unknown };
export function Load({
  sources,
  children,
}: {
  sources: Record<string, LoadState>;
  children: ReactNode;
}) {
  const failed = Object.entries(sources).filter(([, q]) => q.error);
  if (
    failed.some(([, q]) => (q.error as { response?: { status: number } })?.response?.status === 403)
  )
    return <Restricted retry={() => failed.forEach(([, q]) => q.refetch())} />;
  return (
    <>
      {Object.values(sources).some(q => q.isLoading) && (
        <LinearProgress aria-label="Loading records" sx={{ mb: 2 }} />
      )}
      {failed.length > 0 && (
        <Alert
          severity="warning"
          sx={{ mb: 2 }}
          action={
            <Button
              color="inherit"
              startIcon={<IconRefresh size={16} />}
              onClick={() => failed.forEach(([, q]) => q.refetch())}
            >
              Retry
            </Button>
          }
        >
          Unavailable: {failed.map(([k]) => k).join(', ')}. Results may be incomplete.
        </Alert>
      )}
      {children}
    </>
  );
}
