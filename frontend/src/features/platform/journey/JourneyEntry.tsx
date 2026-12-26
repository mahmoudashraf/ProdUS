'use client';
import { Box, Button, Stack, Typography } from '@mui/material';
import { IconClipboardCheck, IconNotes } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import NextLink from 'next/link';
import { useContext } from 'react';

import { SupabaseAuthContext } from '@/contexts/SupabaseAuthContext';

import { getJson } from '../api';
import { Row } from '../technical/ReviewLayout';

import { decisionResult } from './decisionSummary';
import { apiFor, type Journey, last, ownerNotesLabel, pathFor, type Flags } from './journey';
import { pendingWork } from './pendingWork';
export default function JourneyEntry({
  product,
  review,
  ownerNotes = false,
  inbox = false,
  summary = false,
}: {
  product?: string;
  review?: string;
  ownerNotes?: boolean;
  inbox?: boolean;
  summary?: boolean;
}) {
  const user = useContext(SupabaseAuthContext)?.user;
  const { data, isError, refetch } = useQuery({
    queryKey: ['journey-capabilities', user?.id],
    queryFn: () => getJson<Flags>('/journeys/capabilities'),
    enabled: !!user,
    retry: false,
    staleTime: 60000,
  });
  const decision = useQuery({
    queryKey: ['journey', user?.id, product || ''],
    queryFn: () => getJson<Journey>(apiFor(product)),
    enabled: !!data?.enabled && user?.role === 'PRODUCT_OWNER' && !review && !inbox,
    retry: false,
    gcTime: 0,
  });
  if (summary && (isError || decision.isError))
    return (
      <Stack alignItems="flex-start">
        <Typography>Could not load your decision.</Typography>
        <Button onClick={() => void (isError ? refetch() : decision.refetch())}>Retry</Button>
      </Stack>
    );

  if (!data?.enabled || (inbox && !data.help) || (!inbox && user?.role !== 'PRODUCT_OWNER'))
    return null;
  if (ownerNotes && (!data.drafts || !product || !review)) return null;
  const target = inbox
    ? '/journey/inbox'
    : pathFor(product) +
      (review ? '?step=findings&review=' + encodeURIComponent(review) : '') +
      (ownerNotes ? '&basis=owner' : '');
  const j = decision.data;
  if (decision.isLoading)
    return <Typography color="text.secondary">Checking saved decisions...</Typography>;
  if (j?.id && j.flags.enabled && !inbox && !review && j.product === (product || null)) {
    const recent = j.entries.at(-1);
    const check = pendingWork(j);
    const note = String(last(j, 'goal')?.data.goal || '');
    const result =
      recent && ['decision', 'apply', 'proof', 'finding'].includes(recent.kind)
        ? decisionResult(recent)
        : '';
    return (
      <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
        {check && (
          <Row
            icon={<IconClipboardCheck size={20} />}
            href={(check.count>1 ? target+'?step=proof' : check.href) + '&from=product'}
            title={check.count>1 ? 'Review all checks' : check.title}
            before={
              <Typography component="span" variant="body2" color="text.secondary">
                Verify work{check.count > 1 ? ' · ' + check.count + ' tasks to check' : ''}
              </Typography>
            }
          />
        )}
        <Row
          icon={<IconNotes size={20} />}
          href={j.scopeChanged && !j.closed ? target + '?step=decision' : target}
          title={
            j.scopeChanged && !j.closed
              ? 'Review decision'
              : product
                ? 'Notes and decisions'
                : 'Continue my idea'
          }
          hint={[note, j.scopeChanged ? j.next : result].filter(Boolean).join(' · ')}
        />
      </Box>
    );
  }
  if (summary && product)
    return (
      <Row
        icon={<IconNotes size={20} />}
        href={target}
        title="Ask a business question"
        hint="Optional · Customers and competitors"
      />
    );
  return (
    <Button
      component={NextLink}
      href={target}
      variant={inbox ? 'text' : 'outlined'}
      sx={{ alignSelf: 'flex-start', minHeight: 44 }}
    >
      {inbox
        ? 'Review requests'
        : review
          ? ownerNotes
            ? ownerNotesLabel
            : 'Plan work from this review'
          : product
            ? 'Product decisions'
            : 'Explore an idea'}
    </Button>
  );
}
