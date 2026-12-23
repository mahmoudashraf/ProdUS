'use client';
import { Alert, Button, Stack, TextField, Typography } from '@mui/material';
import { IconHash, IconMessage } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { networkApi } from './api';
import { formatDate, displayName } from './networkPresentation';
import { root, Screen, State, Empty, Note, Row } from './NetworkUI';
import type { CommunityPostPayload } from './types';

const path = root + '/channels';
export function NetworkChannelsPage() {
  const params = useSearchParams();
  const channels = useQuery({
    queryKey: ['network', 'channels'],
    queryFn: networkApi.channels,
    retry: false,
  });
  const slug = params?.get('channel');
  const channel = channels.data?.find(c => c.slug === slug);
  const post = params?.get('post') ?? null;
  const returnTo = params?.get('returnTo');
  const fromSearch = returnTo?.startsWith(root + '/search?') && returnTo;
  const creating = params?.get('new') === 'yes';
  const base = path + '?channel=' + encodeURIComponent(slug || '');
  const list = useQuery({
    queryKey: ['network', 'channel-posts', slug],
    queryFn: () => networkApi.channelPosts(encodeURIComponent(slug!)),
    enabled: !!channel && !post && !creating,
    retry: false,
  });
  return (
    <Screen
      title={creating ? 'Start a discussion' : channel?.name || 'Channels'}
      parent={fromSearch || (post || creating ? base : slug ? path : root)}
      back={
        fromSearch
          ? 'Search'
          : post || creating
            ? channel?.name || 'Channel'
            : slug
              ? 'Channels'
              : 'Home'
      }
      action={
        channel &&
        !post &&
        !creating && (
          <Button variant="contained" component={Link} href={base + '&new=yes'}>
            New post
          </Button>
        )
      }
    >
      <State query={channels} label="channels">
        {!slug ? (
          <div>
            {channels.data?.map(c => (
              <Row
                key={c.id}
                title={c.name}
                icon={<IconHash />}
                hint={c.description}
                href={path + '?channel=' + encodeURIComponent(c.slug)}
              />
            ))}
            {!channels.data?.length && <Empty>No channels yet.</Empty>}
          </div>
        ) : !channel ? (
          <Empty>Channel unavailable.</Empty>
        ) : post || creating ? (
          <Post key={slug + post} id={post} slug={slug} base={base} />
        ) : (
          <State query={list} label="posts">
            <div>
              {list.data?.map(p => (
                <Row
                  key={p.id}
                  title={p.title}
                  hint={[
                    displayName(p.author?.email),
                    formatDate(p.createdAt),
                    p.replyCount + ' replies',
                    p.serviceTags,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  icon={<IconMessage />}
                  href={base + '&post=' + p.id}
                />
              ))}
              {!list.data?.length && <Empty>No posts yet.</Empty>}
            </div>
          </State>
        )}
      </State>
    </Screen>
  );
}
function Post({ id, slug, base }: { id: string | null; slug: string; base: string }) {
  const client = useQueryClient();
  const router = useRouter();
  const [body, set] = useState('');
  const detail = useQuery({
    queryKey: ['network', 'post', id],
    queryFn: () => networkApi.getPost(encodeURIComponent(id!)),
    enabled: !!id,
    retry: false,
  });
  const refresh = () => client.invalidateQueries({ queryKey: ['network', 'channel-posts', slug] });
  const create = useMutation({
    mutationFn: (data: CommunityPostPayload) =>
      networkApi.createChannelPost(encodeURIComponent(slug), data),
    onSuccess: p => {
      void refresh();
      router.replace(base + '&post=' + p.id);
    },
  });
  const send = useMutation({
    mutationFn: (helpful: boolean) =>
      helpful ? networkApi.markHelpful(id!) : networkApi.addComment(id!, { body: body.trim() }),
    onSuccess: async (_, helpful) => {
      if (!helpful) set('');
      await detail.refetch();
      void refresh();
    },
  });
  if (!id)
    return (
      <Stack
        component="form"
        spacing={2}
        onSubmit={e => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          create.mutate({
            title: String(f.get('title')).trim(),
            body: body.trim(),
            serviceTags: String(f.get('tags')).trim(),
          });
        }}
      >
        <TextField label="Title" name="title" required />
        <TextField
          label="Post"
          multiline
          required
          minRows={4}
          value={body}
          onChange={e => set(e.target.value)}
        />
        <TextField label="Service tags" name="tags" />
        {create.isError && <Alert severity="warning">Post not published.</Alert>}
        <Button variant="contained" type="submit" disabled={!body.trim() || create.isPending}>
          Publish post
        </Button>
      </Stack>
    );
  const p = detail.data;
  return (
    <State query={detail} label="this post">
      {p && p.channel.slug === slug ? (
        <>
          <Typography variant="h3">{p.title}</Typography>
          <Note title={displayName(p.author?.email) + ' · ' + formatDate(p.createdAt)}>
            {p.body}
          </Note>
          {p.serviceTags && <Typography color="text.secondary">{p.serviceTags}</Typography>}
          <Button
            sx={{ alignSelf: 'start' }}
            disabled={send.isPending}
            onClick={() => send.mutate(true)}
          >
            Helpful · {p.helpfulCount}
          </Button>
          {p.comments.map(c => (
            <Note key={c.id} title={displayName(c.author?.email) + ' · ' + formatDate(c.createdAt)}>
              {c.body}
            </Note>
          ))}
          {p.status === 'ACTIVE' ? (
            <>
              <TextField
                label="Reply in channel"
                value={body}
                onChange={e => set(e.target.value)}
                multiline
                minRows={2}
              />
              <Button
                variant="contained"
                sx={{ alignSelf: 'start' }}
                disabled={!body.trim() || send.isPending}
                onClick={() => send.mutate(false)}
              >
                Reply
              </Button>
            </>
          ) : (
            <Empty>Replies are closed.</Empty>
          )}
          {send.isError && <Alert severity="warning">Could not save that response.</Alert>}
        </>
      ) : (
        <Empty>Post unavailable.</Empty>
      )}
    </State>
  );
}
