'use client';
import { Button, Stack, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { useContext } from 'react';

import { SupabaseAuthContext } from '@/contexts/SupabaseAuthContext';

import { getJson } from '../api';

import { OutcomeRows } from './Outcomes';
import { decisionResult } from './decisionSummary';
import { apiFor, type Journey, last, ownerNotesLabel, pathFor, type Flags } from './journey';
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
  const router = useRouter();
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
  if (summary && product && data && !data.enabled)
    return <Typography>Review product checks and choose what to work on next.</Typography>;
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
    const verify = !j.closed && !!j.outstanding?.length;
    const href = verify ? target + '?step=proof' : target;
    return (
      <Stack spacing={1} alignItems="stretch" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
        <Typography variant="subtitle1" fontWeight={600}>
          {String(last(j, 'goal')?.data.goal || 'Your next decision')}
        </Typography>
        {recent && decisionResult(recent) && recent.kind !== 'goal' && (
          <Typography variant="body2">{decisionResult(recent)}</Typography>
        )}
        {j.next && !verify && <Typography color="text.secondary">{j.next}</Typography>}
        <Button
          component={NextLink}
          href={href}
          variant={summary ? 'contained' : 'outlined'}
          sx={{ alignSelf: 'flex-start', minHeight: 44 }}
        >
          {verify
            ? 'Check outstanding work'
            : product
              ? 'Review my next decision'
              : 'Continue my idea'}
        </Button>
        {verify && (
          <Button component={NextLink} href={target} sx={{ alignSelf: 'flex-start' }}>
            Review my next decision
          </Button>
        )}
        {summary && product && !j.closed && (
          <OutcomeRows
            j={j}
            go={step => router.push(target + '?step=' + encodeURIComponent(step))}
          />
        )}
      </Stack>
    );
  }
  return (
    <Button
      component={NextLink}
      href={target}
      variant={inbox ? 'text' : summary ? 'contained' : 'outlined'}
      sx={{ alignSelf: 'flex-start', minHeight: 44 }}
    >
      {inbox
        ? 'Review requests'
        : review
          ? ownerNotes
            ? ownerNotesLabel
            : 'Plan work from this review'
          : product
            ? 'Review my next decision'
            : 'Explore an idea'}
    </Button>
  );
}
