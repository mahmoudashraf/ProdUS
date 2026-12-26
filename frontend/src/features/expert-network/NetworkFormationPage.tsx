'use client';
import { Alert, Box, Button, MenuItem, Stack, TextField } from '@mui/material';
import { IconBuildingCommunity } from '@tabler/icons-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { useState } from 'react';

import useAuth from '@/hooks/useAuth';

import { TextInput } from '../platform/PlatformComponents';

import { networkApi } from './api';
import { manages } from './networkModel';
import { displayName, formatDate } from './networkPresentation';
import { Join } from './NetworkProfileCards';
import { Screen, Section, State, Row, Empty, Note, root } from './NetworkUI';
import NewMessage from './NewMessage';
import type { FormationPostPayload } from './types';
import { useTeams } from './useNetwork';
const path = root + '/formation';
export function NetworkFormationPage() {
  const team = useSearchParams()?.get('team');
  return <Openings key={team || 'all'} />;
}
function Openings() {
  const params = useSearchParams();
  const { user } = useAuth();
  const router = useRouter();
  const client = useQueryClient();
  const id = params?.get('post');
  const team = params?.get('team');
  const creating = params?.get('new') === 'yes';
  const teams = useTeams();
  const managedTeams = teams.data?.filter(t => t.active && manages(t, user?.id, user?.role)) || [];
  const posts = useQuery({
    queryKey: ['network', 'formation-posts'],
    queryFn: networkApi.formationPosts,
    retry: false,
  });
  const filtered = posts.data?.filter(p => !team || p.team?.id === team);
  const post = filtered?.find(p => p.id === id);
  const returnTo = params?.get('returnTo');
  const fromSearch = returnTo?.startsWith(root + '/search?') && returnTo;
  const base = path + (team ? '?team=' + encodeURIComponent(team) : '');
  const to = (value: string) => base + (team ? '&' : '?') + value;
  const [form, setForm] = useState<FormationPostPayload>({
    postType: team ? 'TEAM_OPENING' : 'LOOKING_FOR_TEAM',
    ...(team ? { teamId: team } : {}),
    title: '',
    packageSize: '',
  });
  const canPublish =
    !!form.title.trim() &&
    (form.postType !== 'TEAM_OPENING' || managedTeams.some(t => t.id === form.teamId));
  const create = useMutation({
    mutationFn: () =>
      networkApi.createFormationPost({
        ...form,
        teamId: form.postType === 'TEAM_OPENING' ? form.teamId : undefined,
      }),
    onSuccess: async p => {
      await client.invalidateQueries({ queryKey: ['network', 'formation-posts'] });
      setForm({
        postType: team ? 'TEAM_OPENING' : 'LOOKING_FOR_TEAM',
        ...(team ? { teamId: team } : {}),
        title: '',
        packageSize: '',
      });
      router.replace(to('post=' + p.id));
    },
  });
  const close = useMutation({
    mutationFn: () => networkApi.closeFormationPost(post!.id),
    onSuccess: () => {
      void posts.refetch();
      router.replace(base);
    },
  });
  return (
    <Screen
      title={creating ? 'New post' : post?.title || 'Team openings'}
      parent={
        fromSearch || (id || creating ? base : team ? root + '?team=' + team : root + '/directory')
      }
      back={fromSearch ? 'Search' : id || creating ? 'Team openings' : team ? 'Team' : 'Network'}
      action={
        !id &&
        !creating &&
        (!team || managedTeams.some(t => t.id === team)) && (
          <Button component={Link} href={to('new=yes')} variant="contained">
            New post
          </Button>
        )
      }
    >
      {creating ? (
        <State query={teams} label="teams">
          <Box
            component="form"
            onSubmit={e => {
              e.preventDefault();
              if (canPublish) create.mutate();
            }}
          >
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', md: '220px 1fr 1fr' },
                gap: 2,
              }}
            >
              <TextField
                select
                label="Post type"
                disabled={!!team}
                value={form.postType}
                onChange={event => {
                  const postType = event.target.value as FormationPostPayload['postType'];
                  setForm({
                    ...form,
                    postType,
                    teamId:
                      postType === 'TEAM_OPENING'
                        ? managedTeams.find(t => t.id === team)?.id
                        : undefined,
                  });
                }}
              >
                <MenuItem value="LOOKING_FOR_TEAM">Looking for team</MenuItem>
                <MenuItem value="TEAM_OPENING">Team opening</MenuItem>
              </TextField>
              <TextField
                label="Title"
                value={form.title}
                onChange={event => setForm({ ...form, title: event.target.value })}
                required
              />
              <TextField
                label="Size of work"
                value={form.packageSize}
                onChange={event => setForm({ ...form, packageSize: event.target.value })}
              />
            </Box>
            {form.postType === 'TEAM_OPENING' && (
              <TextField
                select
                fullWidth
                label="Team publishing this opening"
                disabled={!!team}
                value={form.teamId || ''}
                onChange={event => setForm({ ...form, teamId: event.target.value })}
                helperText={
                  managedTeams.length
                    ? 'Applicants will request to join this team.'
                    : 'Create or manage a team before publishing a team opening.'
                }
                sx={{ mt: 2 }}
              >
                {managedTeams.map(team => (
                  <MenuItem key={team.id} value={team.id}>
                    {team.name}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
                gap: 2,
                mt: 2,
              }}
            >
              <TextInput
                label="Services you bring"
                value={form.offeredServices || ''}
                onChange={value => setForm({ ...form, offeredServices: value })}
              />
              <TextInput
                label="Services you need"
                value={form.neededServices || ''}
                onChange={value => setForm({ ...form, neededServices: value })}
              />
            </Box>
            <TextInput
              label="Working style"
              value={form.workingStyle || ''}
              onChange={workingStyle => setForm({ ...form, workingStyle })}
            />
            <TextInput
              label="Time zone"
              value={form.timezone || ''}
              onChange={timezone => setForm({ ...form, timezone })}
            />
            <TextInput
              label="Collaboration statement"
              value={form.body || ''}
              onChange={value => setForm({ ...form, body: value })}
              multiline
            />
            <Stack direction="row" justifyContent="flex-end" sx={{ mt: 2 }}>
              <Button
                type="submit"
                variant="contained"
                disabled={create.isPending || !canPublish}
                sx={{ minHeight: 44, width: { xs: '100%', sm: 'auto' } }}
              >
                Publish Post
              </Button>
            </Stack>

            {create.isError && <Alert severity="warning">Could not publish your post.</Alert>}
          </Box>
        </State>
      ) : (
        <State query={posts} label="openings">
          {id ? (
            post ? (
              <>
                <Note title={post.team?.name || displayName(post.author?.email)}>
                  {[formatDate(post.createdAt), post.timezone, post.workingStyle, post.packageSize]
                    .filter(Boolean)
                    .join(' · ')}
                </Note>
                {post.body && <Note title="About">{post.body}</Note>}
                {post.neededServices && <Note title="Looking for">{post.neededServices}</Note>}
                {post.offeredServices && <Note title="Can offer">{post.offeredServices}</Note>}
                {post.team && (
                  <Row
                    href={
                      root +
                      '/teams/' +
                      post.team.id +
                      '?returnTo=' +
                      encodeURIComponent(to('post=' + post.id))
                    }
                    icon={<IconBuildingCommunity />}
                    title={post.team.name}
                  />
                )}
                {post.author?.id === user?.id ? (
                  <Button color="error" disabled={close.isPending} onClick={() => close.mutate()}>
                    Close post
                  </Button>
                ) : (
                  <>
                    <NewMessage
                      key={id}
                      target={{
                        scopeType: 'FORMATION_POST',
                        scopeId: post.id,
                        targetUserId: post.author?.id,
                        title: post.title,
                      }}
                    />
                    {post.team && <Join team={post.team} />}
                  </>
                )}
                {close.isError && <Alert severity="warning">Could not close your post.</Alert>}
              </>
            ) : (
              <Empty>This post is no longer available.</Empty>
            )
          ) : (
            (['TEAM_OPENING', 'LOOKING_FOR_TEAM'] as const).map(type => {
              if (team && type === 'LOOKING_FOR_TEAM') return null;
              const rows = filtered?.filter(p => p.postType === type) || [];
              return (
                <Section
                  key={type}
                  title={type === 'TEAM_OPENING' ? 'Open roles' : 'Looking for a team'}
                >
                  {rows.map(p => (
                    <Row
                      key={p.id}
                      title={p.title}
                      icon={<IconBuildingCommunity />}
                      href={to('post=' + p.id)}
                      hint={[
                        p.team?.name || displayName(p.author?.email),
                        p.neededServices || p.offeredServices,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    />
                  ))}
                  {!rows.length && <Empty>No open posts.</Empty>}
                </Section>
              );
            })
          )}
        </State>
      )}
    </Screen>
  );
}
