import { Box, Button } from '@mui/material';
import {
  IconArrowRight,
  IconCircleCheck,
  IconAlertCircle,
  IconClock,
  IconCircleDot,
} from '@tabler/icons-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { toneFor, type Tone } from './presentation';

export function Status({ text, tone = toneFor(text) }: { text: string; tone?: Tone }) {
  const Icon =
    tone === 'success'
      ? IconCircleCheck
      : tone === 'error'
        ? IconAlertCircle
        : tone === 'warning'
          ? IconClock
          : IconCircleDot;
  return (
    <Box
      component="span"
      sx={t => ({
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.65,
        fontSize: 12.5,
        fontWeight: 650,
        color:
          tone === 'neutral'
            ? t.palette.text.secondary
            : t.palette[tone][t.palette.mode === 'dark' ? 'light' : 'dark'],
        '& svg': { flexShrink: 0 },
      })}
    >
      <Icon size={16} />
      {text}
    </Box>
  );
}
export function Next({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Button
      component={Link}
      prefetch={false}
      href={href}
      variant="contained"
      endIcon={<IconArrowRight size={17} />}
      sx={{ minHeight: 44, flexShrink: 0, boxShadow: 'none' }}
    >
      {children}
    </Button>
  );
}
