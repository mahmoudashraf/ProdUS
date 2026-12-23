'use client';
import { Alert, Box, Button, Stack, TextField, Typography, useMediaQuery } from '@mui/material';
import { IconMail, IconMailOpened, IconSend } from '@tabler/icons-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import useAuth from '@/hooks/useAuth';

import { formatLabel } from '../platform/PlatformComponents';

import { networkApi } from './api';
import { source, unread } from './networkModel';
import { displayName, formatDate } from './networkPresentation';
import { Screen, State, Row, Empty, root } from './NetworkUI';
import type { ConversationThread } from './types';
import { useThreads } from './useNetwork';
const path = root + '/messages';

export function NetworkMessagesPage() {
  const params = useSearchParams();
  const { user } = useAuth();
  const desktop = useMediaQuery('(min-width:1050px)');
  const threads = useThreads();
  const id = params?.get('thread');
  const [search, set] = useState('');
  const visible =
    threads.data?.filter(t =>
      [t.title, ...t.participants.map(p => p.user?.email)]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase())
    ) || [];
  const selected = id || (desktop ? visible[0]?.id : undefined);
  const reading = !!id && !desktop;
  return (
    <Screen
      wide
      title={reading ? threads.data?.find(t => t.id === id)?.title || 'Conversation' : 'Messages'}
      parent={reading ? path : root}
      back={reading ? 'Messages' : 'Home'}
    >
      <Box
        sx={{
          display: 'grid',
          gap: 3,
          gridTemplateColumns: desktop ? 'minmax(245px,1fr) minmax(0,2fr)' : 'minmax(0,1fr)',
        }}
      >
        {!reading && (
          <Stack minWidth={0} gap={1}>
            <TextField
              label="Search conversations"
              type="search"
              value={search}
              onChange={e => set(e.target.value)}
            />
            <State query={threads} label="conversations">
              <Box maxHeight="65dvh" overflow="auto">
                {visible.map(t => (
                  <Box
                    key={t.id}
                    bgcolor={selected === t.id ? 'action.hover' : 'transparent'}
                    aria-current={selected === t.id ? 'page' : undefined}
                  >
                    <Row
                      title={t.title}
                      href={path + '?thread=' + encodeURIComponent(t.id)}
                      icon={unread(t, user?.id) ? <IconMail /> : <IconMailOpened />}
                      hint={[
                        unread(t, user?.id) ? 'Unread' : '',
                        formatLabel(t.scopeType),
                        formatDate(t.lastMessageAt || t.createdAt),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    />
                  </Box>
                ))}
                {!visible.length && (
                  <Empty>{search ? 'No matching conversations.' : 'No messages yet.'}</Empty>
                )}
              </Box>
            </State>
          </Stack>
        )}
        {selected && (
          <Thread
            key={selected}
            id={selected}
            explicit={!!id}
            showTitle={!reading || !threads.data?.some(t => t.id === id)}
          />
        )}
      </Box>
    </Screen>
  );
}
function Thread({
  id,
  explicit,
  showTitle,
}: {
  id: string;
  explicit: boolean;
  showTitle: boolean;
}) {
  const { user } = useAuth();
  const [body, set] = useState('');
  const client = useQueryClient();
  const key = ['network', 'conversation', user?.id, id];
  const query = useQuery({
    queryKey: key,
    queryFn: () => networkApi.conversation(encodeURIComponent(id)),
    retry: false,
    refetchInterval: 30000,
    gcTime: 0,
  });
  const t = query.data;
  const ref = useRef<HTMLDivElement>(null);
  const me = t?.participants.find(p => p.user?.id === user?.id);
  const update = (thread: ConversationThread) => {
    client.setQueryData(key, thread);
    client.setQueryData<ConversationThread[]>(['network', 'conversations', user?.id], old =>
      old?.map(item => (item.id === thread.id ? { ...thread, messages: [] } : item))
    );
  };
  const { mutate: read, isError: readError } = useMutation({
    mutationFn: () => networkApi.markRead(id),
    onSuccess: update,
    retry: false,
  });
  const marker = useRef('');
  useEffect(() => {
    if (!t || !explicit || !unread(t, user?.id) || marker.current === t.lastMessageAt) return;
    marker.current = t.lastMessageAt || '';
    read();
  }, [t, user?.id, read, explicit]);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [t?.messages.length]);
  const mute = useMutation({ mutationFn: () => networkApi.mute(id), onSuccess: update });
  const send = useMutation({
    mutationFn: () => networkApi.addMessage(id, { body: body.trim() }),
    onSuccess: thread => {
      set('');
      update(thread);
      read();
      void client.invalidateQueries({ queryKey: ['network', 'conversations'] });
    },
  });
  return (
    <State query={query} label="this conversation">
      {t && me ? (
        <Stack minWidth={0} gap={2}>
          <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
            {showTitle && (
              <Typography variant="h3" component="h2" mr="auto">
                {t.title}
              </Typography>
            )}
            {!showTitle && (
              <Typography color="text.secondary" mr="auto">
                {formatLabel(t.scopeType)} · {t.participants.length} participants
              </Typography>
            )}
            <Button onClick={() => mute.mutate()} disabled={mute.isPending}>
              {me.muted ? 'Unmute' : 'Mute'}
            </Button>
          </Stack>
          <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
            {showTitle && (
              <Typography color="text.secondary">
                {formatLabel(t.scopeType)} · {t.participants.length} participants
              </Typography>
            )}
            {source(t) && (
              <Button component={Link} href={source(t)}>
                View {formatLabel(t.scopeType).toLowerCase()}
              </Button>
            )}
            {!explicit && unread(t, user?.id) && <Button onClick={() => read()}>Mark read</Button>}
          </Stack>
          <Stack
            gap={2}
            ref={ref}
            sx={{ overflowY: 'auto', p: 1, minHeight: 180, maxHeight: '42dvh' }}
          >
            {t.messages.map(m => {
              const mine = m.sender?.id === user?.id;
              return (
                <Box
                  key={m.id}
                  sx={{
                    maxWidth: '86%',
                    alignSelf: mine ? 'end' : 'start',
                    p: 1.6,
                    borderRadius: '8px',
                    bgcolor: mine ? 'action.selected' : 'action.hover',
                  }}
                >
                  <Typography color="text.secondary" fontSize={13}>
                    {mine
                      ? 'You'
                      : m.messageType === 'SYSTEM'
                        ? 'ProdUS'
                        : displayName(m.sender?.email)}{' '}
                    · {formatDate(m.createdAt)}
                  </Typography>
                  <Typography mt={0.5} whiteSpace="pre-wrap" lineHeight={1.55}>
                    {m.body}
                  </Typography>
                </Box>
              );
            })}
            {!t.messages.length && <Empty>No messages.</Empty>}
          </Stack>
          {(mute.isError || readError || send.isError) && (
            <Alert severity="warning">
              {send.isError
                ? 'Message not sent. Try again.'
                : 'Could not update conversation status.'}
            </Alert>
          )}
          {t.status === 'OPEN' ? (
            <>
              <TextField
                multiline
                minRows={2}
                label="Your message"
                value={body}
                onChange={e => set(e.target.value)}
              />
              <Button
                variant="contained"
                startIcon={<IconSend size={18} />}
                sx={{ alignSelf: 'end' }}
                onClick={() => send.mutate()}
                disabled={!body.trim() || send.isPending}
              >
                Send
              </Button>
            </>
          ) : (
            <Empty>{formatLabel(t.status)}</Empty>
          )}
        </Stack>
      ) : (
        <Empty>This conversation is unavailable.</Empty>
      )}
    </State>
  );
}
