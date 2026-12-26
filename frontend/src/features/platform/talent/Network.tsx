import { Avatar, Box, Button, Stack, Typography } from '@mui/material';
import {
  IconArrowRight,
  IconCalendar,
  IconCircleCheck,
  IconRosetteDiscountCheck,
  IconUsers,
} from '@tabler/icons-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { type Match, type Candidate, date, displayDate, price } from './model';

export function Heading({
  title,
  sub,
  action,
}: {
  title: string;
  sub?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Stack
      direction="row"
      alignItems="center"
      flexWrap="wrap"
      gap={1.5}
      justifyContent="space-between"
    >
      <Box minWidth={0}>
        <Typography
          component="h1"
          sx={{ fontSize: { xs: 24, sm: 28 }, lineHeight: 1.25, fontWeight: 700 }}
        >
          {title}
        </Typography>
        {sub && (
          <Typography color="text.secondary" mt={0.75}>
            {sub}
          </Typography>
        )}
      </Box>
      {action}
    </Stack>
  );
}
export function Sheet({
  children,
  aside,
  first = false,
}: {
  children: ReactNode;
  aside?: ReactNode;
  first?: boolean;
}) {
  return (
    <Box
      sx={{
        bgcolor: 'background.paper',
        borderBlock: 1,
        borderColor: 'divider',
        p: { xs: 2, sm: 3, lg: 3.5 },
        display: 'grid',
        gap: { xs: 3, md: 4 },
        gridTemplateColumns: {
          xs: 'minmax(0,1fr)',
          md: aside ? 'minmax(0,1.48fr) minmax(300px,1fr)' : 'minmax(0,1fr)',
        },
      }}
    >
      <Stack gap={2.25} minWidth={0}>
        {children}
      </Stack>
      {aside && (
        <Stack
          gap={1.75}
          minWidth={0}
          sx={{
            order: { xs: first ? -1 : 0, md: 0 },
            pl: { md: 3.5 },
            pt: { xs: first ? 0 : 3, md: 0 },
            borderLeft: { md: 1 },
            borderTop: { xs: first ? 0 : 1, md: 0 },
            borderColor: { xs: 'divider', md: 'divider' },
          }}
        >
          {aside}
        </Stack>
      )}
    </Box>
  );
}
export function Person({
  person,
  size = 54,
}: {
  person: { name: string; photo?: string | null; team?: boolean };
  size?: number;
}) {
  const url = person.photo;
  const src =
    url && (/^https:\/\//.test(url) || /^\/assets\/images\/users\/avatar-\d+\.png$/.test(url))
      ? url
      : '';
  return (
    <Avatar
      src={src}
      imgProps={{ referrerPolicy: 'no-referrer' }}
      sx={{
        width: size,
        height: size,
        bgcolor: '#daf1eb',
        color: '#116754',
        fontSize: Math.floor(size * 0.35),
        fontWeight: 700,
        borderRadius: person.team ? '8px' : '50%',
      }}
    >
      {person.team ? (
        <IconUsers size={size * 0.55} />
      ) : (
        person.name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map(v => v[0])
          .join('')
      )}
    </Avatar>
  );
}
export function Tags({ skills }: { skills: string }) {
  return (
    <Stack direction="row" gap={0.75} flexWrap="wrap">
      {Array.from(
        new Set(
          skills
            .split(/[,;\n]/)
            .map(k => k.trim())
            .filter(Boolean)
        )
      ).map(k => (
        <Typography
          key={k}
          variant="body2"
          fontWeight={600}
          sx={{
            bgcolor: 'action.hover',
            borderRadius: 1,
            px: 1,
            py: 0.5,
            overflowWrap: 'anywhere',
          }}
        >
          {k}
        </Typography>
      ))}
    </Stack>
  );
}
export function Tick({ children }: { children: ReactNode }) {
  return (
    <Stack direction="row" gap={0.85} alignItems="flex-start">
      <Box component="span" sx={{ color: 'success.dark', mt: '1px', display: 'flex' }}>
        <IconCircleCheck size={18} />
      </Box>
      <Typography variant="body2" component="div">
        {children}
      </Typography>
    </Stack>
  );
}
export function Identity({
  person,
  verified = true,
}: {
  person: Match | Candidate;
  verified?: boolean;
}) {
  return (
    <Stack direction="row" gap={1.75} alignItems="center">
      <Person person={person} size={60} />
      <Box minWidth={0}>
        <Stack direction="row" gap={0.8} alignItems="center" flexWrap="wrap">
          <Typography variant="h3">{person.name}</Typography>
          {verified && (
            <Stack direction="row" gap={0.4} alignItems="center" color="success.dark">
              <IconRosetteDiscountCheck size={18} />
              <Typography color="inherit" variant="body2" fontWeight={600}>
                Vetted {person.team ? 'team' : 'expert'}
              </Typography>
            </Stack>
          )}
        </Stack>
        <Typography color="text.secondary">{person.headline}</Typography>
        {person.team && (
          <Typography variant="body2">
            Led by {'leadName' in person ? person.leadName : person.lead}
          </Typography>
        )}
      </Box>
    </Stack>
  );
}
export function Availability({ person: m }: { person: Candidate | Match }) {
  return (
    <Stack
      direction="row"
      alignItems="center"
      gap={1.5}
      flexWrap="wrap"
      justifyContent="space-between"
      sx={{ py: 1.75, borderBlock: 1, borderColor: 'divider' }}
    >
      <Box>
        <Typography variant="body2" color="text.secondary">
          Starting price
        </Typography>
        <Typography fontWeight={700} fontSize={17}>
          {price(m.fee, m.currency)}
        </Typography>
      </Box>
      <Box>
        <Stack direction="row" gap={0.6} alignItems="center" color="text.secondary">
          <IconCalendar size={16} />
          <Typography variant="body2" color="inherit">
            Availability
          </Typography>
        </Stack>
        <Typography fontWeight={600}>
          {m.until < date()
            ? 'Offer expired'
            : m.remaining === 0
              ? 'Fully booked'
              : m.starts > m.until
                ? 'Dates do not overlap'
                : (m.starts <= date() ? 'Available now' : displayDate(m.starts)) +
                  ' · ' +
                  m.remaining +
                  (m.remaining === 1 ? ' opening' : ' openings')}
        </Typography>
      </Box>
    </Stack>
  );
}
export function Jump({
  href,
  label,
  detail,
  leading,
}: {
  href: string;
  label: string;
  detail?: ReactNode;
  leading?: ReactNode;
}) {
  return (
    <Button
      component={Link}
      href={href}
      sx={{
        display: 'flex',
        textAlign: 'left',
        whiteSpace: 'normal',
        overflowWrap: 'anywhere',
        '& .MuiTypography-root': { whiteSpace: 'normal', overflowWrap: 'anywhere' },
        '& > svg': { flexShrink: 0 },
        justifyContent: 'start',
        gap: 1.5,
        borderBottom: 1,
        borderColor: 'divider',
        borderRadius: 0,
        py: 1.6,
        px: 0.5,
        width: '100%',
      }}
    >
      {leading}
      <Box flex={1} minWidth={0}>
        <Typography fontWeight={650} color="text.primary">
          {label}
        </Typography>
        {detail && (
          <Typography variant="body2" color="text.secondary" component="div" mt={0.25}>
            {detail}
          </Typography>
        )}
      </Box>
      <IconArrowRight size={18} />
    </Button>
  );
}
