import { Button, Stack, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import useAuth from '@/hooks/useAuth';
import { postJson } from '../api';
import type { Note } from '../technical/reviewNotes';
import {
  type Match,
  type Need,
  type Product,
  type Work,
  findPath,
  initialBrief,
  price,
  requestPath,
  status,
  useTalent,
} from './model';
import { Person } from './Network';

export function FindingHelp({
  product,
  service,
  note,
}: {
  product: string;
  service: string | undefined;
  note: Note;
}) {
  const { user } = useAuth();
  const canRead = user?.role === 'PRODUCT_OWNER';
  const requests = useTalent<Work[]>('requests', canRead);
  const existing = requests.data?.find(
    w =>
      w.mine &&
      w.product === product &&
      w.finding === note.id &&
      !['DECLINED', 'CANCELLED'].includes(w.state)
  );
  const eligible =
    canRead &&
    !!service &&
    !existing &&
    !note.tasks.length &&
    note.saved?.result === 'complete' &&
    !!note.source &&
    !!requests.data &&
    !requests.isError;
  const products = useTalent<{ products: Product[] }>('products', eligible);
  const current = products.data?.products.find(p => p.id === product);
  const need = initialBrief(product, current?.stack, service, note);
  const preview = !!(eligible && current && need.proof && need.outcome && !products.isError);
  const match = useQuery({
    queryKey: ['talent', user?.id, 'overview', need],
    enabled: preview,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
    queryFn: () => postJson<Match[], Need>('/talent/match', need),
  });
  const best =
    preview && !match.isError && !match.isFetching && !requests.isFetching
      ? match.data?.[0]
      : undefined;
  if (existing)
    return (
      <Button component={Link} href={requestPath(existing)}>
        {existing.name} · {status(existing.state)}
      </Button>
    );
  return (
    <Stack gap={1.25} alignItems="flex-start" sx={{ borderTop: 1, borderColor: 'divider', pt: 2 }}>
      {best && (
        <Stack direction="row" alignItems="center" gap={1.5}>
          <Person person={best} size={44} />
          <Stack>
            <Typography fontWeight={650}>
              {best.name} · {best.team ? 'Vetted team' : 'Vetted expert'}
            </Typography>
            <Typography variant="body2">
              {best.headline} · {best.fee ? 'From ' : ''}
              {price(best.fee, best.currency)}
            </Typography>
          </Stack>
        </Stack>
      )}
      <Button component={Link} variant="outlined" href={findPath(product, service, note.id)}>
        Find an expert or team
      </Button>
    </Stack>
  );
}
