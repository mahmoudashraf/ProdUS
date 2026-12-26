'use client';

import { Alert, Switch, FormControlLabel } from '@mui/material';
import { Box, Button, MenuItem, Stack, TextField } from '@mui/material';
import { IconSettings, IconReceipt } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import NextLink from 'next/link';
import { redirect, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { formatLabel } from '@/features/platform/PlatformComponents';
import type { ExpertProfile } from '@/features/platform/types';
import useAuth from '@/hooks/useAuth';

import { networkApi } from './api';
import { NetworkNotice } from './NetworkSharedPanels';
import { Screen, Row, Note, State, root } from './NetworkUI';
import { useRequests } from './useNetwork';

export function NetworkExpertProfilePage() {
  const edit = useSearchParams()?.get('edit') === 'yes';
  const router = useRouter();
  const { enabled } = useRequests();
  const { user } = useAuth();
  const base = root + '/profile';
  const queryClient = useQueryClient();
  const profile = useQuery({
    queryKey: ['network', 'my-profile', user?.id],
    queryFn: networkApi.myExpertProfile,
    enabled: !!user && user.role !== 'PRODUCT_OWNER',
    refetchOnWindowFocus: !edit,
  });
  const [form, setForm] = useState<Partial<ExpertProfile>>({});
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (profile.data) setForm(profile.data);
  }, [edit, profile.data]);
  const save = useMutation({
    mutationFn: () =>
      networkApi.updateExpertProfile({
        displayName: form.displayName || '',
        headline: form.headline || '',
        bio: form.bio || '',
        profilePhotoUrl: form.profilePhotoUrl || '',
        coverPhotoUrl: form.coverPhotoUrl || '',
        location: form.location || '',
        timezone: form.timezone || '',
        websiteUrl: form.websiteUrl || '',
        portfolioUrl: form.portfolioUrl || '',
        skills: form.skills || '',
        preferredProjectSize: form.preferredProjectSize || '',
        availability: form.availability || 'AVAILABLE',
        soloMode: form.soloMode ?? true,
        active: form.active ?? true,
      }),
    onSuccess: () => {
      setNotice('Expert profile saved.');
      void queryClient.invalidateQueries({ queryKey: ['network'] });
      router.push(base);
    },
  });

  if (user?.role === 'PRODUCT_OWNER') redirect(root + '/settings');
  return (
    <Screen
      title={edit ? 'Edit profile' : 'My profile'}
      parent={edit ? base : root}
      back={edit ? 'My profile' : 'Home'}
      action={
        !edit && (
          <Button variant="contained" component={NextLink} href={base + '?edit=yes'}>
            Edit profile
          </Button>
        )
      }
    >
      <State query={profile} label="your profile">
        <NetworkNotice message={notice} />
        {!edit ? (
          <Stack gap={2.5}>
            <Note title={profile.data?.headline || 'Specialist'}>{profile.data?.displayName}</Note>
            <Note title="Availability">
              {[
                formatLabel(profile.data?.availability || ''),
                profile.data?.location,
                profile.data?.timezone,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Note>
            {profile.data?.skills && <Note title="Skills">{profile.data.skills}</Note>}
            {profile.data?.active && (
              <Button
                component={NextLink}
                sx={{ alignSelf: 'start' }}
                href={
                  root + '/experts/' + profile.data.id + '?returnTo=' + encodeURIComponent(base)
                }
              >
                Preview public profile
              </Button>
            )}
            {enabled && (
              <Row
                title="My consultation offer"
                icon={<IconReceipt />}
                hint="Scope, turnaround and pricing"
                href={root + '/requests?offer=new'}
              />
            )}
            <Row title="Personal settings" icon={<IconSettings />} href={root + '/settings'} />
          </Stack>
        ) : (
          <Stack spacing={2.5}>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', md: '180px 1fr 1fr' },
                gap: 2,
              }}
            >
              <TextField
                label="Profile photo URL"
                value={form.profilePhotoUrl || ''}
                onChange={event => setForm({ ...form, profilePhotoUrl: event.target.value })}
              />
              <TextField
                label="Display name"
                value={form.displayName || ''}
                onChange={event => setForm({ ...form, displayName: event.target.value })}
                required
              />
              <TextField
                label="Headline"
                value={form.headline || ''}
                onChange={event => setForm({ ...form, headline: event.target.value })}
              />
            </Box>
            <TextField
              label="Cover photo URL"
              value={form.coverPhotoUrl || ''}
              onChange={event => setForm({ ...form, coverPhotoUrl: event.target.value })}
            />
            <TextField
              label="Bio"
              multiline
              minRows={4}
              value={form.bio || ''}
              onChange={event => setForm({ ...form, bio: event.target.value })}
            />
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' },
                gap: 2,
              }}
            >
              <TextField
                label="Location"
                value={form.location || ''}
                onChange={event => setForm({ ...form, location: event.target.value })}
              />
              <TextField
                label="Timezone"
                value={form.timezone || ''}
                onChange={event => setForm({ ...form, timezone: event.target.value })}
              />
              <TextField
                select
                label="Availability"
                value={form.availability || 'AVAILABLE'}
                onChange={event =>
                  setForm({
                    ...form,
                    availability: event.target.value as ExpertProfile['availability'],
                  })
                }
              >
                {['AVAILABLE', 'LIMITED', 'BUSY', 'OFFLINE'].map(option => (
                  <MenuItem key={option} value={option}>
                    {formatLabel(option)}
                  </MenuItem>
                ))}
              </TextField>
            </Box>
            <TextField
              label="Skills and service categories"
              value={form.skills || ''}
              onChange={event => setForm({ ...form, skills: event.target.value })}
            />
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' },
                gap: 2,
              }}
            >
              <TextField
                label="Preferred project size"
                value={form.preferredProjectSize || ''}
                onChange={event => setForm({ ...form, preferredProjectSize: event.target.value })}
              />
              <TextField
                label="Website URL"
                value={form.websiteUrl || ''}
                onChange={event => setForm({ ...form, websiteUrl: event.target.value })}
              />
              <TextField
                label="Portfolio URL"
                value={form.portfolioUrl || ''}
                onChange={event => setForm({ ...form, portfolioUrl: event.target.value })}
              />
            </Box>
            <FormControlLabel
              control={
                <Switch
                  checked={form.soloMode ?? true}
                  onChange={e => setForm({ ...form, soloMode: e.target.checked })}
                />
              }
              label="Show as an independent specialist"
            />
            <FormControlLabel
              control={
                <Switch
                  checked={form.active ?? true}
                  onChange={e => setForm({ ...form, active: e.target.checked })}
                />
              }
              label="Public profile"
            />
            {save.isError && <Alert severity="warning">Could not save your profile.</Alert>}
            <Stack direction="row" justifyContent="flex-end">
              <Button
                variant="contained"
                onClick={() => save.mutate()}
                disabled={save.isPending || !form.displayName}
                sx={{ minHeight: 44 }}
              >
                Save Profile
              </Button>
            </Stack>
          </Stack>
        )}
      </State>
    </Screen>
  );
}
