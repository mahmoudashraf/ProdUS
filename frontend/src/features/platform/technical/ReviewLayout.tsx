import { Box, Button, ButtonBase, Stack, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { IconArrowLeft, IconChevronRight, IconArrowRight } from '@tabler/icons-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Surface } from '../PlatformComponents';

export function Back({ href, label }: { href: string; label: string }) {
  return (
    <Button
      component={Link}
      href={href}
      startIcon={<IconArrowLeft size={18} />}
      sx={{
        alignSelf: 'flex-start',
        minHeight: 42,
        maxWidth: '100%',
        textAlign: 'left',
        whiteSpace: 'normal',
        overflowWrap: 'anywhere',
        color: 'text.secondary',
        px: 0.5,
      }}
    >
      {label}
    </Button>
  );
}
export function ReviewPage({
  parent,
  back,
  title,
  sub,
  action,
  children,
}: {
  parent: string;
  back: string;
  title: string;
  sub?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Surface
      sx={{
        overflowWrap: 'anywhere',
        p: { xs: 2, md: 3 },
        '& a,& button,& input,& summary': { scrollMarginBottom: 115 },
        '& summary': { cursor: 'pointer', fontWeight: 600, py: 1 },
      }}
    >
      <Stack spacing={2.5}>
        <Box>
          <Back href={parent} label={back} />
          <Stack
            direction="row"
            alignItems="center"
            flexWrap="wrap"
            justifyContent="space-between"
            gap={1}
            mt={1}
          >
            <Typography
              component="h1"
              variant="h2"
              sx={{ fontSize: { xs: 23, md: 28 }, minWidth: 0, lineHeight: 1.24 }}
            >
              {title}
            </Typography>
            {action}
          </Stack>
          {sub && (
            <Box mt={1} color="text.secondary">
              {sub}
            </Box>
          )}
        </Box>
        {children}
      </Stack>
    </Surface>
  );
}
export function Split({
  children,
  aside,
  intro,
}: {
  children: ReactNode;
  aside: ReactNode;
  intro?: ReactNode;
}) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'minmax(0,1.8fr) minmax(240px,1fr)' },
        ...(intro && { gridTemplateRows: { md: 'max-content 1fr' } }),
        gap: { xs: 2, md: 3 },
      }}
    >
      {intro && (
        <Stack minWidth={0} spacing={2}>
          {intro}
        </Stack>
      )}
      <Stack
        minWidth={0}
        spacing={2}
        sx={intro ? { gridRow: { xs: 3, md: 2 }, gridColumn: 1 } : {}}
      >
        {children}
      </Stack>
      <Stack
        spacing={1.5}
        minWidth={0}
        sx={{
          ...(intro && { gridColumn: { xs: 1, md: 2 }, gridRow: { xs: 2, md: '1 / 3' } }),
          pl: { md: 3 },
          pt: { xs: 2, md: 0 },
          borderLeft: { md: 1 },
          borderTop: { xs: 1, md: 0 },
          borderColor: { xs: 'divider', md: 'divider' },
        }}
      >
        {aside}
      </Stack>
    </Box>
  );
}
export function Focus({
  title,
  kicker,
  children,
  tone,
}: {
  title: string;
  kicker: ReactNode;
  children: ReactNode;
  tone?: 'error' | 'success' | 'warning' | undefined;
}) {
  return (
    <Stack
      spacing={1.35}
      sx={{
        p: { xs: 2, md: 2.5 },
        borderRadius: '8px',
        bgcolor: theme =>
          tone ? alpha(theme.palette[tone].main, 0.055) : theme.palette.action.hover,
      }}
    >
      <Stack
        direction="row"
        flexWrap="wrap"
        alignItems="center"
        gap={0.8}
        color={tone ? tone + '.dark' : 'text.secondary'}
        fontSize={13}
        fontWeight={600}
      >
        {kicker}
      </Stack>
      <Typography
        variant="h3"
        component="h2"
        sx={{ fontSize: { xs: 19, md: 22 }, lineHeight: 1.28 }}
      >
        {title}
      </Typography>
      {children}
    </Stack>
  );
}
export function Next({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Button
      component={Link}
      href={href}
      variant="contained"
      sx={{ minHeight: 44, alignSelf: { xs: 'stretch', sm: 'flex-start' } }}
      endIcon={<IconArrowRight size={17} />}
    >
      {children}
    </Button>
  );
}
export function Row({
  href,
  icon,
  title,
  hint,
  before,
}: {
  href: string;
  icon: ReactNode;
  title: string;
  hint?: ReactNode;
  before?: ReactNode;
}) {
  return (
    <ButtonBase
      component={Link}
      href={href}
      sx={{
        display: 'flex',
        gap: 1.3,
        width: '100%',
        minHeight: 55,
        py: 1.65,
        px: 0.5,
        borderTop: 1,
        borderColor: 'divider',
        textAlign: 'left',
        '&:hover,&:focus-visible': { bgcolor: 'action.hover' },
        '& svg': { flexShrink: 0 },
      }}
    >
      <Box component="span" alignSelf="flex-start" mt={0.15} color="text.secondary">
        {icon}
      </Box>
      <Stack component="span" flex={1} gap={0.4} minWidth={0}>
        {before}
        <Typography component="span" fontWeight={600} lineHeight={1.45}>
          {title}
        </Typography>
        {hint && (
          <Typography component="span" variant="body2" color="text.secondary" lineHeight={1.5}>
            {hint}
          </Typography>
        )}
      </Stack>
      <IconChevronRight size={17} />
    </ButtonBase>
  );
}
