'use client';
import { Alert, Button, LinearProgress, Stack, Typography, Box } from '@mui/material';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Back } from '../platform/technical/ReviewLayout';

export { Next, Row, Focus, Split, Back } from '../platform/technical/ReviewLayout';
export const root = '/expert-network';
export function Screen({
  title,
  back = 'Home',
  parent = root,
  action,
  children,
  wide = false,
}: {
  title: string;
  back?: string;
  parent?: string;
  action?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <Stack
      spacing={{ xs: 2, sm: 3 }}
      maxWidth={wide ? 1120 : 800}
      mx="auto"
      sx={{ overflowWrap: 'anywhere', minWidth: 0 }}
    >
      <Box>
        {parent && <Back href={parent} label={back} />}
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          flexWrap="wrap"
          gap={1}
          mt={parent ? 1 : 0}
        >
          <Typography
            component="h1"
            variant="h2"
            sx={{ fontSize: { xs: 24, sm: 30 }, lineHeight: 1.2 }}
          >
            {title}
          </Typography>
          {action}
        </Stack>
      </Box>
      {children}
    </Stack>
  );
}
export function Section({
  title,
  href,
  label = 'View all',
  children,
}: {
  title: string;
  href?: string;
  label?: string;
  children: ReactNode;
}) {
  return (
    <Box component="section" minWidth={0}>
      <Stack
        direction="row"
        alignItems="center"
        flexWrap="wrap"
        gap={1}
        justifyContent="space-between"
        mb={1}
      >
        <Typography component="h2" variant="h4" fontSize={17}>
          {title}
        </Typography>
        {href && (
          <Button component={Link} href={href} size="small" sx={{ color: 'text.secondary' }}>
            {label}
          </Button>
        )}
      </Stack>
      {children}
    </Box>
  );
}
export function Note({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box>
      <Typography color="text.secondary" fontSize={13} fontWeight={500} mb={0.5}>
        {title}
      </Typography>
      <Typography component="div" sx={{ whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>
        {children}
      </Typography>
    </Box>
  );
}
export function State({
  query,
  label,
  children,
}: {
  query: { isLoading: boolean; isError: boolean; refetch: () => unknown };
  label: string;
  children?: ReactNode;
}) {
  if (query.isError)
    return (
      <Alert
        severity="warning"
        action={
          <Button color="inherit" onClick={() => void query.refetch()}>
            Retry
          </Button>
        }
      >
        Could not load {label}.
      </Alert>
    );
  return query.isLoading ? <LinearProgress aria-label={'Loading ' + label} /> : <>{children}</>;
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <Typography color="text.secondary" py={1} lineHeight={1.6}>
      {children}
    </Typography>
  );
}
