import { Stack, Typography } from '@mui/material';

import { money, type Brief } from './journey';

export function consultationTotals(briefs: Brief[]) {
  const totals = new Map<string, { min: number; max: number; unknown: number; agreed: number }>();
  const seen = new Set<string>();
  for (const b of briefs) {
    const { offer } = b.brief;
    if (!offer || seen.has(b.id) || ['declined', 'cancelled'].includes(b.state)) continue;
    seen.add(b.id);
    const total = totals.get(offer.currency) ?? { min: 0, max: 0, unknown: 0, agreed: 0 };
    if (b.quote && ['agreed', 'replied', 'reviewed'].includes(b.state))
      total.agreed += b.quote.total;
    else if (offer.min == null || offer.max == null) total.unknown++;
    else {
      total.min += offer.min;
      total.max += offer.max;
    }
    totals.set(offer.currency, total);
  }
  return totals;
}
export function ConsultationTotals({ briefs }: { briefs: Brief[] }) {
  const totals = consultationTotals(briefs);
  if (!totals.size) return null;
  return (
    <Stack spacing={1}>
      {[...totals].map(([currency, t]) => (
        <Typography key={currency}>
          {currency} · Pending estimates:{' '}
          {t.min || t.max
            ? money(t.min, currency) + ' to ' + money(t.max, currency)
            : 'None priced'}
          {t.unknown ? ' · Quote needed: ' + t.unknown : ''} · Agreed quotes:{' '}
          {money(t.agreed, currency)}
        </Typography>
      ))}
      <Typography variant="body2" color="text.secondary">
        No bookings or charges through ProdUS. External spending is not tracked.
      </Typography>
    </Stack>
  );
}
