'use client';
import { Button } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import NextLink from 'next/link';
import { useContext } from 'react';

import { SupabaseAuthContext } from '@/contexts/SupabaseAuthContext';

import { getJson } from '../api';

import { pathFor, type Flags } from './journey';
export default function JourneyEntry({
  product,
  review,
  inbox = false,
}: {
  product?: string;
  review?: string;
  inbox?: boolean;
}) {
  const user = useContext(SupabaseAuthContext)?.user;
  const { data } = useQuery({
    queryKey: ['journey-capabilities', user?.id],
    queryFn: () => getJson<Flags>('/journeys/capabilities'),
    enabled: !!user,
    retry: false,
    staleTime: 60000,
  });
  if (!data?.enabled || (inbox && !data.help) || (!inbox && user?.role !== 'PRODUCT_OWNER'))
    return null;
  const target = inbox
    ? '/journey/inbox'
    : pathFor(product) + (review ? '?step=findings&review=' + encodeURIComponent(review) : '');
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
          ? 'Plan work from this review'
          : product
            ? 'Review my next decision'
            : 'Explore an idea'}
    </Button>
  );
}
