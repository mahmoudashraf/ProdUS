'use client';
import { Alert, Typography } from '@mui/material';
import { IconFileText, IconReceipt } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';

import useAuth from '@/hooks/useAuth';

import { needsReply, dueDate, requestTitle } from '../../expert-network/networkModel';
import { Screen, Row, Section, State, Empty, root } from '../../expert-network/NetworkUI';
import { useRequests } from '../../expert-network/useNetwork';
import { getJson, postJson } from '../api';

import ConsultationOffer from './ConsultationOffer';
import { money, type Brief, type Fields } from './journey';
import RequestDetail from './RequestDetail';

export function RequestRows({ items, base }: { items: Brief[]; base: string }) {
  return (
    <>
      {items.map(b => (
        <Row
          key={b.id}
          icon={<IconFileText />}
          title={b.brief.question}
          href={base + '?request=' + encodeURIComponent(b.id)}
          before={
            <Typography
              component="span"
              color={needsReply(b) ? 'warning.dark' : 'text.secondary'}
              fontWeight={600}
              fontSize={13}
            >
              {requestTitle(b)}
            </Typography>
          }
          hint={[
            'Due ' + dueDate(b.quote?.due || b.brief.due),
            b.quote
              ? money(b.quote.total, b.quote.currency)
              : b.brief.offer
                ? 'Up to ' + money(b.brief.ceiling, b.brief.offer.currency)
                : 'Colleague',
          ].join(' · ')}
        />
      ))}
    </>
  );
}
export default function Inbox({ network = false }: { network?: boolean }) {
  const { user } = useAuth();
  const params = useSearchParams();
  const request = params?.get('request');
  const offer = params?.get('offer') === 'new' && user?.role !== 'PRODUCT_OWNER';
  const base = network ? root + '/requests' : '/journey/inbox';
  const home = network ? root : '/dashboard';
  const { enabled, inbox, flags } = useRequests();
  const client = useQueryClient();
  const key = ['my-consultation-offer', user?.id];
  const mine = useQuery({
    queryKey: key,
    enabled: enabled && offer,
    gcTime: 0,
    retry: false,
    queryFn: () => getJson<Fields>('/journeys/offers/me'),
  });
  const publish = useMutation({
    mutationFn: (d: Fields) =>
      postJson<Fields, Fields>('/journeys/offers', { ...d, revision: mine.data?.revision }),
    onSuccess: data => {
      client.setQueryData(key, data);
      void client.invalidateQueries({ queryKey: ['journey'] });
    },
    retry: false,
  });
  if (!enabled)
    return (
      <Screen title="Requests" parent={home}>
        <State query={flags} label="consultation settings">
          <Empty>Consultations are not available for this account.</Empty>
        </State>
      </Screen>
    );
  if (offer)
    return (
      <Screen title="My consultation offer" parent={base} back="Requests">
        <State query={mine} label="your latest offer">
          {mine.data && (
            <ConsultationOffer
              current={mine.data}
              key={user?.id + ':' + mine.data.revision}
              submit={publish.mutate}
              saved={publish.isSuccess}
              error={publish.isError}
              busy={publish.isPending}
            />
          )}
        </State>
      </Screen>
    );
  const b = inbox.data?.find(item => item.id === request);
  if (request)
    return (
      <Screen title="Shared brief" parent={base} back="Requests">
        <State query={inbox} label="this request">
          {b ? (
            <RequestDetail key={b.id + ':' + b.version} b={b} reload={inbox.refetch} base={base} />
          ) : (
            <Alert severity="info">This request was closed or is no longer shared with you.</Alert>
          )}
        </State>
      </Screen>
    );
  const items = inbox.data || [];
  const ready = items.filter(needsReply);
  const waiting = items.filter(i => !needsReply(i));
  return (
    <Screen title="Requests" parent={home}>
      {params?.get('closed') === 'yes' && (
        <Alert severity="success">Request declined. No work was assigned.</Alert>
      )}
      <State query={inbox} label="your requests">
        {!items.length && <Empty>No open requests.</Empty>}
        {!!ready.length && (
          <Section title="Needs your reply">
            <RequestRows items={ready} base={base} />
          </Section>
        )}
        {!!waiting.length && (
          <Section title="With the founder">
            <RequestRows items={waiting} base={base} />
          </Section>
        )}
      </State>
      {user?.role !== 'PRODUCT_OWNER' && (
        <Row
          title="My consultation offer"
          href={base + '?offer=new'}
          hint="What you deliver, your availability and price"
          icon={<IconReceipt />}
        />
      )}
    </Screen>
  );
}
