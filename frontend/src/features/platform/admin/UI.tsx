'use client';
import { Box, Button, Stack, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { IconArrowLeft } from '@tabler/icons-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Status } from './Indicators';
import type { Tone } from './presentation';

export { Next } from './Indicators';
export { date, human, toneFor } from './presentation';
export { Row } from './Row';
export { Confirm, Load, Missing, Restricted } from './States';
export function Heading({
  title,
  sub,
  back = '/dashboard',
  label = 'Overview',
  action,
}: {
  title: string;
  sub?: ReactNode;
  back?: string;
  label?: string;
  action?: ReactNode;
}) {
  return (
    <Box sx={{ mb: 2.5 }}>
      {back && (
        <Button
          component={Link}
          prefetch={false}
          href={back}
          startIcon={<IconArrowLeft size={18} />}
          sx={{ color: 'text.secondary', mb: 1, px: 0.5, mt: -1, minHeight: 44 }}
        >
          Back to {label}
        </Button>
      )}
      <Stack
        direction="row"
        flexWrap="wrap"
        alignItems="center"
        justifyContent="space-between"
        gap={1.5}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography
            component="h1"
            sx={{
              fontWeight: 730,
              fontSize: { xs: 24, sm: 29 },
              lineHeight: 1.23,
              color: 'text.primary',
            }}
          >
            {title}
          </Typography>
          {sub && (
            <Box
              sx={{
                mt: 1,
                fontSize: 14,
                color: 'text.secondary',
                lineHeight: 1.6,
                maxWidth: '72ch',
              }}
            >
              {sub}
            </Box>
          )}
        </Box>
        {action}
      </Stack>
    </Box>
  );
}
export function Section({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Box component="section" sx={{ mt: 3.25 }}>
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        flexWrap="wrap"
        gap={1.4}
        sx={{ mb: 1.5 }}
      >
        <Typography component="h2" sx={{ fontWeight: 680, fontSize: 18, color: 'text.primary' }}>
          {title}
        </Typography>
        {action}
      </Stack>
      {children}
    </Box>
  );
}
export function Note({
  title,
  children,
  status,
  action,
  tone = 'info',
}: {
  title: string;
  status?: string;
  children?: ReactNode;
  action?: ReactNode;
  tone?: Tone;
}) {
  return (
    <Box
      sx={t => ({
        p: { xs: 2, sm: 2.75 },
        borderRadius: '8px',
        bgcolor: alpha(
          tone === 'neutral'
            ? t.palette.text.primary
            : tone === 'warning'
              ? t.palette.warning.main
              : t.palette[tone].main,
          t.palette.mode === 'dark' ? 0.16 : 0.078
        ),
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 2,
        '& > .MuiButton-root': { width: { xs: '100%', sm: 'auto' }, minHeight: 44 },
      })}
    >
      <Box sx={{ flex: '1 1 380px', minWidth: 0 }}>
        {status && <Status text={status} tone={tone} />}
        <Typography
          component="h2"
          sx={{
            mt: status?.length ? 1 : 0,
            fontSize: { xs: 18, sm: 21 },
            fontWeight: 700,
            lineHeight: 1.32,
            color: 'text.primary',
          }}
        >
          {title}
        </Typography>
        {children && <Box sx={{ mt: 0.9, lineHeight: 1.55, fontSize: 14 }}>{children}</Box>}
      </Box>
      {action}
    </Box>
  );
}
export function Facts({ items }: { items: Record<string, ReactNode> }) {
  return (
    <Box component="dl" sx={{ my: 2 }}>
      {Object.entries(items).map(([key, v]) =>
        v == null || v === '' ? null : (
          <Box
            key={key}
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '36% minmax(0,1fr)', sm: '30% minmax(0,1fr)' },
              borderTop: 1,
              borderColor: 'divider',
              py: 1.4,
              gap: { xs: 0.5, sm: 2 },
            }}
          >
            <Box component="dt" sx={{ color: 'text.secondary', fontSize: 13 }}>
              {key}
            </Box>
            <Box component="dd" sx={{ m: 0, fontWeight: 550, whiteSpace: 'pre-wrap' }}>
              {typeof v === 'boolean' ? (v ? 'Yes' : 'No') : v}
            </Box>
          </Box>
        )
      )}
    </Box>
  );
}
export function More({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box
      component="details"
      sx={{
        borderTop: 1,
        borderColor: 'divider',
        '& > summary': { py: 1.6, lineHeight: 1.5, cursor: 'pointer', fontWeight: 600 },
      }}
    >
      <summary>{title}</summary>
      {children}
    </Box>
  );
}
