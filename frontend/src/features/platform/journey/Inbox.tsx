'use client';
import { Alert, Button, Stack, Typography, Divider, Box } from '@mui/material';
import { useQuery, useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import useAuth from '@/hooks/useAuth';

import { getJson, postJson } from '../api';

import { Form } from './Controls';
import { money, roles, type Brief, type Fields, lines } from './journey';
export default function Inbox() {
  const { user } = useAuth();
  const [current, setCurrent] = useState('');
  const query = useQuery({
    queryKey: ['journey-inbox', user?.id],
    queryFn: () => getJson<Brief[]>('/journeys/inbox'),
    enabled: !!user,
    retry: false,
    gcTime: 0,
  });
  const b = query.data?.find(row => row.id === current);
  const send = useMutation({
    mutationFn: ({ path, data }: { path: string; data: Fields }) => postJson(path, data),
    retry: false,
    onSuccess: async () => {
      setCurrent('');
      await query.refetch();
    },
  });
  const reply = (action: string, d: Fields = {}) =>
    send.mutate({ path: '/journeys/inbox/' + b?.id, data: { action, version: b?.version, ...d } });
  return (
    <Box sx={{ maxWidth: 680, mx: 'auto', pb: 16, overflowWrap: 'anywhere' }}>
      <Stack spacing={2.5} key={user?.id}>
        {current ? (
          <Button sx={{ alignSelf: 'flex-start' }} onClick={() => setCurrent('')}>
            Back to requests
          </Button>
        ) : (
          <Button component={Link} href="/dashboard" sx={{ alignSelf: 'flex-start' }}>
            Back to Home
          </Button>
        )}
        <Typography variant="h2">
          {current === 'offer' ? 'Your consultation offer' : 'Review requests'}
        </Typography>
        {(query.error || send.error) && (
          <Alert severity="error">
            Request unavailable. Check access, price, dates and the latest response.
          </Alert>
        )}
        {send.isSuccess && !current && <Alert severity="success">Saved.</Alert>}
        {current === 'offer' ? (
          <Form
            busy={send.isPending}
            action="Publish offer"
            fields={[
              ['role', 'Your role', roles],
              ['mode', 'How you help', ['review', 'lead']],
              ['deliverable', 'Deliverable', 'notes'],
              ['language', 'Language'],
              ['window', 'Turnaround'],
              ['currency', 'Currency', ['USD', 'GBP', 'EUR']],
              ['basis', 'Price basis', ['quote', 'fixed', 'hourly']],
              ['rate', 'Fixed or hourly amount', 'amount'],
              ['minMinutes', 'Minimum billable minutes (hourly)', 'optional'],
              ['maxMinutes', 'Maximum billable minutes (hourly)', 'optional'],
              ['fees', 'Additional fees', 'price', 0],
              ['terms', 'Tax, exclusions and conditions', 'notes'],
              ['valid', 'Offer expiry', 'date'],
            ]}
            submit={data => send.mutate({ path: '/journeys/offers', data })}
          />
        ) : b ? (
          <>
            <Typography variant="h4">{b.brief.question}</Typography>
            <Typography>
              {b.brief.output} · Due {b.brief.due}
            </Typography>
            {b.brief.questions?.map((text, i) => (
              <Typography key={text}>
                {i + 1}. {text}
              </Typography>
            ))}
            {b.brief.offer && (
              <Typography>
                Budget: {money(b.brief.ceiling, b.brief.offer.currency)} · {b.state}
              </Typography>
            )}
            {b.state === 'replied' ? (
              <Typography>Feedback returned.</Typography>
            ) : (
              <>
                {b.brief.offer && b.state !== 'agreed' ? (
                  <Form
                    action="Send quote"
                    busy={send.isPending}
                    fields={[
                      ['scope', 'Scope and terms', 'notes'],
                      ['total', 'All-in total (' + b.brief.offer.currency + ')', 'price'],
                      ['due', 'Delivery', 'date'],
                      ['valid', 'Quote expires', 'date'],
                    ]}
                    submit={d => reply('quote', d)}
                  />
                ) : (
                  <Form
                    action="Return feedback"
                    busy={send.isPending}
                    fields={[
                      ['note', 'Recommendation and evidence', 'notes'],
                      ['limits', 'What remains uncertain?'],
                      ['questions', 'Optional replacements in order, one per line', 'notes', ''],
                    ]}
                    submit={d =>
                      reply('reply', {
                        note: d.note,
                        limits: d.limits,
                        edits: lines(String(d.questions)).map((text, index) => ({ index, text })),
                      })
                    }
                  />
                )}
                <Button disabled={send.isPending} onClick={() => reply('decline')}>
                  Decline
                </Button>
              </>
            )}
          </>
        ) : (
          <>
            {query.data?.length === 0 && <Typography>No requests waiting.</Typography>}
            {query.data?.map(row => (
              <Button key={row.id} onClick={() => setCurrent(row.id)}>
                {row.brief.question} · {row.state}
              </Button>
            ))}
            {user?.role !== 'PRODUCT_OWNER' && (
              <>
                <Divider />
                <Typography>Have an active specialist profile?</Typography>
                <Button onClick={() => setCurrent('offer')}>Manage my offer</Button>
              </>
            )}
          </>
        )}
      </Stack>
    </Box>
  );
}
