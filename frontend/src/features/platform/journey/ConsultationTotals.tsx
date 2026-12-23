import { Box, Stack, Typography } from '@mui/material';

import { money, today, type Brief } from './journey';

export function consultationTotals(briefs: Brief[]) {
  const totals = new Map<string, { min: number; max: number; unknown: number; agreed: number }>();
  const seen = new Set<string>();
  for (const b of briefs) {
    const { offer } = b.brief;
    if (!offer || seen.has(b.id) || ['declined', 'cancelled'].includes(b.state)) continue;
    if (b.state === 'quoted' && b.quote && (b.quote.valid < today() || b.quote.due < today()))
      continue;
    seen.add(b.id);
    const total = totals.get(offer.currency) ?? { min: 0, max: 0, unknown: 0, agreed: 0 };
    if (b.quote && ['agreed', 'replied', 'reviewed'].includes(b.state))
      total.agreed += b.quote.total;
    else if (b.state === 'quoted' && b.quote && b.quote.currency === offer.currency) {
      total.min += b.quote.total;
      total.max += b.quote.total;
    } else if (offer.min == null || offer.max == null) total.unknown++;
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
      <Typography fontWeight={600}>
        {Array.from(totals.values()).some(t => t.agreed)
          ? 'Agreed quotes: ' +
            Array.from(totals, ([currency, t]) => money(t.agreed, currency) + ' ' + currency).join(
              ' · '
            )
          : 'No agreed costs'}
      </Typography>
      {Array.from(totals.values()).some(t => t.max || t.unknown) && (
        <Box
          component="details"
          sx={{ '& summary': { cursor: 'pointer', color: 'text.secondary' } }}
        >
          <summary>Estimated cost if you choose all open requests</summary>
          {[...totals].map(([currency, t]) => (
            <Typography key={currency}>
              {currency} ·{' '}
              {t.min || t.max
                ? money(t.min, currency) + (t.min === t.max ? '' : ' to ' + money(t.max, currency))
                : 'None priced'}
              {t.unknown ? ' · Quote needed: ' + t.unknown : ''}
            </Typography>
          ))}
        </Box>
      )}
      <Typography variant="body2" color="text.secondary">
        No bookings or charges through ProdUS. External spending is not tracked.
      </Typography>
    </Stack>
  );
}
