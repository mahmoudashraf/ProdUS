'use client';
import { Button, Stack, Alert, Typography } from '@mui/material';
import { IconBell } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import useAuth from '@/hooks/useAuth';

import { networkApi } from './api';
import { notificationLink } from './networkModel';
import { formatDate } from './networkPresentation';
import { Screen, Section, Row, State, Empty } from './NetworkUI';
export function NetworkNotificationsPage() {
  const { user } = useAuth();
  const client = useQueryClient();
  const list = useQuery({
    queryKey: ['network', 'notifications', user?.id],
    queryFn: networkApi.notifications,
    retry: false,
  });
  const mark = useMutation({
    mutationFn: async (id: string) => {
      if (id) await networkApi.markNotificationRead(id);
      else await networkApi.markAllNotificationsRead();
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['network', 'notifications'] });
      void client.invalidateQueries({ queryKey: ['network', 'notification-summary'] });
    },
  });
  return (
    <Screen
      title="Notifications"
      action={
        <Button
          disabled={!list.data?.some(n => n.status === 'UNREAD') || mark.isPending}
          onClick={() => mark.mutate('')}
        >
          Mark all read
        </Button>
      }
    >
      {mark.isError && <Alert severity="warning">Could not mark as read.</Alert>}
      <State query={list} label="notifications">
        {[true, false].map(isNew => {
          const rows = list.data?.filter(n => (n.status === 'UNREAD') === isNew);
          return rows?.length ? (
            <Section key={String(isNew)} title={isNew ? 'Unread' : 'Earlier'}>
              {rows.map(n => (
                <Stack
                  key={n.id}
                  direction={{ xs: 'column', sm: 'row' }}
                  alignItems={{ xs: 'start', sm: 'center' }}
                  gap={1}
                >
                  {notificationLink(n) ? (
                    <Row
                      title={n.title}
                      icon={<IconBell />}
                      hint={[formatDate(n.createdAt), n.body].filter(Boolean).join(' · ')}
                      href={notificationLink(n)}
                    />
                  ) : (
                    <Stack flex={1} py={1}>
                      <Typography fontWeight={600}>{n.title}</Typography>
                      <Typography>{n.body}</Typography>
                    </Stack>
                  )}
                  {isNew && (
                    <Button
                      sx={{ whiteSpace: 'nowrap' }}
                      disabled={mark.isPending}
                      onClick={() => mark.mutate(n.id)}
                    >
                      Mark read
                    </Button>
                  )}
                </Stack>
              ))}
            </Section>
          ) : null;
        })}
        {!list.data?.length && <Empty>No notifications yet.</Empty>}
      </State>
    </Screen>
  );
}
