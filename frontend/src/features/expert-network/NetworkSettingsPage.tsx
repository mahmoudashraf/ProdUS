'use client';

import { Alert } from '@mui/material';
import { Box, Button, Stack, TextField } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import NextLink from 'next/link';
import { useEffect, useState } from 'react';

import { formatLabel } from '@/features/platform/PlatformComponents';
import useAuth from '@/hooks/useAuth';

import { networkApi } from './api';
import { NetworkNotice } from './NetworkSharedPanels';
import { Screen, State } from './NetworkUI';
import type { UserAccount } from './types';

export function NetworkSettingsPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const account = useQuery({
    queryKey: ['network', 'account', user?.id],
    queryFn: networkApi.account,
  });
  const [form, setForm] = useState<Partial<UserAccount>>({});
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (account.data) {
      setForm({
        firstName: account.data.firstName || '',
        lastName: account.data.lastName || '',
      });
    }
  }, [account.data]);
  const save = useMutation({
    mutationFn: () =>
      networkApi.updateAccount({ firstName: form.firstName || '', lastName: form.lastName || '' }),
    onSuccess: () => {
      setNotice('Account settings saved.');
      queryClient.invalidateQueries({ queryKey: ['network', 'account'] });
    },
  });

  return (
    <Screen title="Account settings">
      <State query={account} label="your account">
        <NetworkNotice message={notice} />
        {save.isError && <Alert severity="warning">Could not save settings.</Alert>}
        <Stack spacing={2.5}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2 }}>
            <TextField
              label="First name"
              value={form.firstName || ''}
              onChange={event => setForm({ ...form, firstName: event.target.value })}
            />
            <TextField
              label="Last name"
              value={form.lastName || ''}
              onChange={event => setForm({ ...form, lastName: event.target.value })}
            />
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2 }}>
            <TextField
              label="Email"
              value={account.data?.email || ''}
              InputProps={{ readOnly: true }}
            />
            <TextField
              label="Role"
              value={formatLabel(account.data?.role || user?.role || '')}
              InputProps={{ readOnly: true }}
            />
          </Box>

          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            justifyContent="space-between"
          >
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {user?.role !== 'PRODUCT_OWNER' && (
                <Button component={NextLink} href="/expert-network/profile" variant="outlined">
                  Expert profile
                </Button>
              )}
              <Button component={NextLink} href="/expert-network/team-profile" variant="outlined">
                My teams
              </Button>
              <Button component={NextLink} href="/expert-network/notifications" variant="outlined">
                Notifications
              </Button>
            </Stack>
            <Button
              variant="contained"
              onClick={() => save.mutate()}
              disabled={save.isPending}
              sx={{ minHeight: 44 }}
            >
              Save Settings
            </Button>
          </Stack>
        </Stack>
      </State>
    </Screen>
  );
}
