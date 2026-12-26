'use client';
import { Box, Container, LinearProgress } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { useEffect } from 'react';

import Reader, { Unavailable } from './sharing/Reader';
import type { PublicProductShare } from './types';

export default function PublicProductSharePanel({ token }: { token: string }) {
  const share = useQuery({
    queryKey: ['public-product-share', token],
    queryFn: async () =>
      (
        await axios.get<PublicProductShare>(
          (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080/api') +
            '/public/product-shares/' +
            encodeURIComponent(token),
          { timeout: 30000 }
        )
      ).data,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const { data, refetch } = share;
  useEffect(() => {
    if (!data?.expiresAt) return;
    const ms = Date.parse(data.expiresAt) - Date.now();
    if (ms <= 0 || ms > 2147483647) return;
    const timer = setTimeout(() => void refetch(), ms + 50);
    return () => clearTimeout(timer);
  }, [data?.expiresAt, refetch]);
  const status = axios.isAxiosError(share.error) ? share.error.response?.status : undefined;
  const unavailable = status && [403, 404, 410].includes(status);
  return (
    <Box
      sx={{
        minHeight: '100vh',
        bgcolor: 'background.default',
        color: 'text.primary',
        py: { xs: 0, md: 5 },
      }}
    >
      <Container disableGutters maxWidth="md">
        {share.isLoading ? (
          <LinearProgress aria-label="Loading report" />
        ) : share.isError ? (
          <Unavailable retry={unavailable ? undefined : () => void refetch()} />
        ) : !data?.productName ||
          data.audience === 'INTERNAL_ONLY' ||
          (data.expiresAt && Date.parse(data.expiresAt) <= Date.now()) ? (
          <Unavailable />
        ) : (
          <Reader data={data} />
        )}
      </Container>
    </Box>
  );
}
