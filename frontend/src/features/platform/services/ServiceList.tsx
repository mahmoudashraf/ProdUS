import {
  Alert,
  Box,
  Button,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  IconBriefcase,
  IconSearch,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconWallet,
} from '@tabler/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { Row } from '../technical/ReviewLayout';
import type { ServiceModule } from '../types';

import { outcome, terms } from './model';
import type { Flow } from './useServices';

export function Estimate({ item: m }: { item: ServiceModule }) {
  return (
    <Stack direction="row" alignItems="center" gap={1.8} flexWrap="wrap" fontWeight={600}>
      <Stack direction="row" gap={0.75} alignItems="center">
        <IconWallet size={18} />
        {m.priceRange ? m.priceRange + ' est.' : 'Quote needed'}
      </Stack>
      <Stack direction="row" gap={0.75} alignItems="center">
        <IconClock size={18} />
        {m.timelineRange || 'Timing to confirm'}
      </Stack>
    </Stack>
  );
}
export function ServiceRow({
  f,
  m,
  reason,
}: {
  f: Flow;
  m: ServiceModule;
  reason?: string | undefined;
}) {
  const saved = f.saved.some(i => i.serviceModule.id === m.id);
  return (
    <Row
      href={f.detail(m)}
      title={m.name}
      icon={<IconBriefcase size={19} />}
      before={
        saved ? (
          <Typography component="span" variant="body2" color="success.dark">
            In your draft
          </Typography>
        ) : null
      }
      hint={
        <>
          {reason || outcome(m)}
          <Box component="span" display="block" mt={0.4} fontWeight={550} color="text.primary">
            {terms(m)}
          </Box>
        </>
      }
    />
  );
}
export function Search({ f }: { f: Flow }) {
  const router = useRouter();
  const browse = f.view === 'browse';
  return (
    <Box
      component="form"
      role="search"
      onSubmit={e => {
        e.preventDefault();
        const q = String(new FormData(e.currentTarget).get('search') || '').trim();
        router.push(
          f.url('browse', {
            ...(q ? { search: q } : {}),
            ...(browse && f.filter.category ? { category: f.filter.category } : {}),
          })
        );
      }}
      sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}
    >
      <TextField
        key={f.filter.search}
        name="search"
        defaultValue={f.filter.search}
        placeholder="Search services"
        size="small"
        sx={{ flex: '1 1 150px', minWidth: 0, '& input': { minHeight: 26, fontSize: 16 } }}
        inputProps={{ 'aria-label': 'Search services', maxLength: 140 }}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <IconSearch size={19} />
            </InputAdornment>
          ),
        }}
      />
      <Button variant="outlined" type="submit" sx={{ minHeight: 44 }}>
        {browse ? 'Search' : 'Browse all'}
      </Button>
    </Box>
  );
}
export function Pager({
  index,
  count,
  href,
}: {
  index: number;
  count: number;
  href: (page: string) => string;
}) {
  if (count < 2) return null;
  return (
    <Stack direction="row" alignItems="center" justifyContent="center" gap={1}>
      <IconButton
        component={Link}
        href={href(String(index - 1))}
        disabled={index === 1}
        aria-label="Previous results"
      >
        <IconChevronLeft />
      </IconButton>
      <Typography>
        Page {index} of {count}
      </Typography>
      <IconButton
        component={Link}
        href={href(String(index + 1))}
        disabled={index === count}
        aria-label="Next results"
      >
        <IconChevronRight />
      </IconButton>
    </Stack>
  );
}
export function CatalogError({ f }: { f: Flow }) {
  return f.context.catalogError ? (
    <Alert severity="warning" action={<Button onClick={f.context.retryCatalog}>Retry</Button>}>
      The catalog couldn’t load.
    </Alert>
  ) : null;
}
export function DraftWarning({ f }: { f: Flow }) {
  return f.other ? (
    <Alert
      severity="info"
      action={
        <Button component={Link} href="/owner/project-cart">
          Review draft
        </Button>
      }
    >
      Your draft belongs to <strong>{f.other.name}</strong>. Finish or clear it before saving work
      for {f.product.name}.
    </Alert>
  ) : null;
}
