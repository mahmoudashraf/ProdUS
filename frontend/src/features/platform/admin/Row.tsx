import { Box, ButtonBase } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { IconChevronRight } from '@tabler/icons-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Status } from './Indicators';
import { toneFor, type Tone } from './presentation';

export function Row({
  href,
  title,
  sub,
  status,
  tone = toneFor(status),
  icon,
  meta,
}: {
  href: string;
  title: ReactNode;
  sub?: ReactNode;
  status?: string | undefined;
  tone?: Tone;
  icon: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <ButtonBase
      component={Link}
      prefetch={false}
      href={href}
      sx={{
        width: '100%',
        textAlign: 'start',
        display: 'grid',
        gridTemplateColumns: {
          xs: 'auto minmax(0,1fr) auto',
          sm: 'auto minmax(0,1fr) minmax(0,auto) auto',
        },
        columnGap: { xs: 1.25, sm: 2 },
        rowGap: 0.7,
        py: { xs: 1.7, sm: 2 },
        px: { sm: 0.65 },
        borderBottom: 1,
        borderColor: 'divider',
        color: 'text.primary',
        '&:hover,&:focus-visible': { bgcolor: 'action.hover' },
        '&:focus-visible': { outline: '2px solid', outlineColor: 'text.primary' },
        '& svg': { flexShrink: 0 },
      }}
    >
      <Box
        component="span"
        sx={t => {
          const p = t.palette;
          const c =
            tone === 'neutral' ? p.text.secondary : p[tone][p.mode === 'dark' ? 'light' : 'dark'];
          return {
            display: 'grid',
            placeItems: 'center',
            borderRadius: '8px',
            width: { xs: 32, sm: 39 },
            height: { xs: 32, sm: 39 },
            alignSelf: { xs: 'start', sm: 'center' },
            color: c,
            bgcolor: alpha(c, 0.09),
            '& svg': { width: 20, height: 20, strokeWidth: 1.75 },
          };
        }}
      >
        {icon}
      </Box>
      <Box component="span" sx={{ display: 'grid', gap: 0.5 }}>
        <Box component="span" sx={{ fontSize: 15, fontWeight: 650, lineHeight: 1.4 }}>
          {title}
        </Box>
        {sub && (
          <Box component="span" sx={{ color: 'text.secondary', fontSize: 13, lineHeight: 1.45 }}>
            {sub}
          </Box>
        )}
      </Box>
      {(status || meta != null) && (
        <Box
          component="span"
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            flexDirection: { sm: 'column' },
            gridColumn: { xs: 2, sm: 3 },
            gap: { xs: 0.8, sm: 0.5 },
            alignItems: { xs: 'center', sm: 'end' },
            maxWidth: { sm: 195 },
            textAlign: { sm: 'end' },
          }}
        >
          {status && <Status text={status} tone={tone} />}
          {meta != null && (
            <Box component="span" sx={{ fontSize: 12.5, color: 'text.secondary' }}>
              {meta}
            </Box>
          )}
        </Box>
      )}
      <Box
        component="span"
        sx={{
          gridColumn: { xs: 3, sm: 4 },
          gridRow: { xs: '1 / 3', sm: 1 },
          color: 'text.secondary',
        }}
      >
        <IconChevronRight size={18} />
      </Box>
    </ButtonBase>
  );
}
