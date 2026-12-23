'use client';
import { Button, Stack, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import NextLink from 'next/link';
import { useContext } from 'react';

import { SupabaseAuthContext } from '@/contexts/SupabaseAuthContext';

import { getJson } from '../api';

import { decisionResult } from './decisionSummary';
import { apiFor, type Journey, last, ownerNotesLabel, pathFor, type Flags } from './journey';
export default function JourneyEntry({
  product,
  review,
  ownerNotes = false,
  inbox = false,
  summary = false,
  primary = false,
}: {
  product?: string;
  review?: string;
  ownerNotes?: boolean;
  inbox?: boolean;
  summary?: boolean;
  primary?: boolean;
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
    const verify = !j.closed && !!j.outstanding?.length;
    const href = verify
      ? target + '?step=proof'
      : j.scopeChanged
        ? target + '?step=decision'
        : target;
    return (
      <Stack
        spacing={1}
        alignItems="stretch"
        sx={{ minWidth: 0, flex: 1, overflowWrap: 'anywhere' }}
      >
        <Typography variant="subtitle1" fontWeight={600}>
          {String(last(j, 'goal')?.data.goal || 'Your next decision')}
        </Typography>
        {j.scopeChanged && <Typography>{j.next}</Typography>}
        {!j.scopeChanged &&
          recent &&
          ['decision', 'apply', 'proof', 'finding', 'costs'].includes(recent.kind) &&
          decisionResult(recent) && (
            <Typography variant="body2">{decisionResult(recent)}</Typography>
          )}
        <div style={{ flex: 1 }} />
        <Button
          component={NextLink}
          href={href}
          variant={primary ? 'contained' : 'outlined'}
          sx={{ alignSelf: 'flex-start', minHeight: 44 }}
        >
          {verify
            ? 'Check outstanding work'
            : j.scopeChanged
              ? 'Review decision'
              : product
                ? 'Continue review'
                : 'Continue my idea'}
        </Button>
        {verify && (
          <Button component={NextLink} href={target} sx={{ alignSelf: 'flex-start' }}>
            Continue review
          </Button>
        )}
      </Stack>
    );
  }
  if (summary && product)
    return (
      <>
        <Typography color="text.secondary">
          Explore your customers, competitors and running costs.
        </Typography>
        <div style={{ flex: 1 }} />
        <Button
          component={NextLink}
          href={target}
          variant={primary ? 'contained' : 'outlined'}
          sx={{ alignSelf: 'flex-start', minHeight: 44 }}
        >
          Start business review
        </Button>
      </>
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
            ? 'Business review'
            : 'Explore an idea'}
    </Button>
  );
}
