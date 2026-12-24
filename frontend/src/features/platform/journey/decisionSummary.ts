import { money, title, type Entry, type Fields } from './journey';

const amounts = new Set([
  'price',
  'fixed',
  'variable',
  'stressVariable',
  'setupCost',
  'acquisitionCost',
  'hourly',
  'budget',
  'ceiling',
  'cashCosts',
  'cost',
  'costLimit',
  'revenue',
  'cash',
  'overBudget',
  'perCustomer',
  'labour',
  'afterTime',
  'total',
  'min',
  'max',
]);
export function displayValue(key: string, value: unknown, currency?: string) {
  if (typeof value !== 'number') return value;
  if (amounts.has(key) && currency && /^(USD|GBP|EUR)$/.test(currency))
    return money(value, currency);
  if (key.endsWith('Minutes') || ['capacity', 'minutes', 'over'].includes(key))
    return value + ' min';
  return value;
}

export function decisionResult({ kind, data: d }: Entry) {
  if (kind === 'triage')
    return d.state === 'later'
      ? 'Suggestion set aside'
      : d.state === 'dismissed'
        ? 'Suggestion dismissed'
        : 'Suggestion restored';
  if (kind === 'assistance' && d.needsReview) return 'Answer needs review';
  if (kind === 'goal') return String(d.goal ?? '');
  if (kind === 'decision') return title(String(d.outcome || ''));
  if (kind === 'result' && typeof d.converted === 'number' && typeof d.reached === 'number')
    return (
      d.converted +
      ' of ' +
      d.reached +
      ' met the target' +
      (typeof d.assisted === 'number' ? ' · ' + d.assisted + ' needed help' : '') +
      (d.status ? ' · ' + title(String(d.status)) : '')
    );
  if (kind === 'assistance')
    return d.status === 'draft'
      ? String((d.output as Fields)?.suggestedOutcome ?? 'Suggestion saved')
      : 'No confirmed suggestion';
  if (kind !== 'followup' && kind !== 'costs') return '';
  const values = kind === 'costs' ? (d.base as Fields | undefined) : d;
  if (!values) return '';
  const currency = String(d.currency);
  const cost = values.cost ?? values.cashCosts;
  const items: string[] = [];
  if (/^(USD|GBP|EUR)$/.test(currency)) {
    if (typeof cost === 'number') items.push(money(cost, currency) + ' costs');
    if (typeof values.revenue === 'number')
      items.push(money(values.revenue, currency) + ' revenue');
    if (Number(values.overBudget) > 0)
      items.push(money(values.overBudget, currency) + ' over budget');
    if (typeof values.cash === 'number')
      items.push(
        money(Math.abs(values.cash), currency) +
          (values.cash < 0 ? ' cash shortfall' : ' cash left')
      );
  }
  if (Number(values.over) > 0) items.push(values.over + ' min over capacity');
  return (items.length && d.basis === 'forecast' ? 'Estimate: ' : '') + items.join(' · ');
}
