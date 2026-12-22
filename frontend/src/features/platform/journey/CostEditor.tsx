import { Box, Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useContext, useState } from 'react';

import { FormMemory, type Input } from './Controls';
import { type Context, type Entry, type Fields, type Journey, last, title } from './journey';

const scope: Input[] = [
  ['currency', 'Currency', ['USD', 'EUR', 'GBP']],
  ['period', 'Month'],
  ['basis', 'Basis', ['forecast', 'actual']],
  ['workflow', 'Customer task or workload'],
];
const limits: Input[] = [
  ['customers', 'Paying customers', 'optional'],
  ['capacity', 'Available minutes', 'optional'],
  ['budget', 'Cash spending limit', 'amount'],
  ['hourly', 'Value of unpaid hour', 'amount'],
];
const monthly: Input[] = [
  ['shared', 'Shared minutes', 'optional'],
  ['minutes', 'Support minutes per customer', 'optional'],
  ['supportMinutes', 'Total support minutes', 'optional'],
  ['paidMinutes', 'Minutes already paid for', 'optional'],
  ['price', 'Price per customer', 'amount'],
  ['fixed', 'Fixed costs', 'amount'],
  ['variable', 'Usage cost per customer', 'amount'],
];
export const extras: Input[] = [
  ['onboardingMinutes', 'Onboarding minutes', 'optional'],
  ['acquisitionMinutes', 'Acquisition minutes', 'optional'],
  ['recoveryMinutes', 'Recovery minutes', 'optional'],
  ['overloadMinutes', 'Overflow work in minutes', 'optional'],
  ['setupCost', 'One-time setup cost', 'amount'],
  ['acquisitionCost', 'Acquisition spend', 'amount'],
];
const stress: Input[] = [
  ['stressVariable', 'High usage cost per customer', 'amount'],
  ['stressMinutes', 'High support minutes per customer', 'optional'],
  ['stressCustomers', 'Busy month customers', 'optional'],
  ['stressExtraMinutes', 'Extra cover in minutes', 'optional'],
];
const evidence: Input[] = [
  ['sources', 'Which inputs are estimates?', 'notes'],
  ['exclusions', 'Excluded costs and time'],
  ['observations', 'What changed this month?', 'notes'],
];
export const costFields = [...scope, ...limits, ...monthly, ...extras, ...stress, ...evidence];
const lengths: Record<string, number> = {
  period: 60,
  workflow: 200,
  sources: 800,
  exclusions: 400,
  observations: 600,
};
const grid = {
  display: 'grid',
  gap: 2,
  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 236px), 1fr))',
};

export function currentCosts(j: Journey) {
  const goal = last(j, 'goal')?.version ?? 0;
  return j.entries.filter(e => e.kind === 'costs' && e.version > goal);
}

type Draft = Record<string, string>;
type Editor = { draft: Draft; otherBasis?: Draft };

function copy(entry?: Entry): Draft {
  const draft: Draft = { currency: 'USD', basis: 'forecast', from: String(entry?.version ?? '') };
  for (const [key, , type] of costFields) {
    const value = entry?.data[key];
    if (value != null) draft[key] = String(type === 'amount' ? Number(value) / 100 : value);
  }
  return draft;
}

export function CostsForm({
  j,
  source,
  go,
  save,
  busy,
}: Pick<Context, 'j' | 'source' | 'go' | 'save' | 'busy'>) {
  const goal = last(j, 'goal');
  const snapshots = currentCosts(j);
  const selected = source ? snapshots.find(e => e.version === source.version) : snapshots.at(-1);
  const memory = useContext(FormMemory);
  const key = memory?.step + ':costs:' + (goal?.version ?? 0) + ':' + (selected?.version ?? 0);
  const [editor, setEditor] = useState<Editor>(
    () => (memory?.drafts.get(key) as Editor | undefined) ?? { draft: copy(selected) }
  );
  const { draft } = editor;
  const actual = draft.basis === 'actual';
  const update = (next: Editor) => {
    memory?.drafts.set(key, next);
    setEditor(next);
  };
  const change = (name: string, value: string) => {
    if (name === 'basis' && value !== draft.basis) {
      // Carry the scope, not estimates, into the observation log.
      const fresh = {
        ...copy(),
        basis: value,
        currency: draft.currency!,
        period: draft.period ?? '',
        workflow: draft.workflow ?? '',
        exclusions: draft.exclusions ?? '',
      };
      update({ draft: editor.otherBasis ?? fresh, otherBasis: draft });
    } else update({ ...editor, draft: { ...draft, [name]: value } });
  };
  const rate =
    !actual || draft.supportMode === 'rate' || (draft.supportMode == null && !!draft.minutes);
  const fields = costFields.filter(
    ([name]) =>
      name !== (rate ? 'supportMinutes' : 'minutes') && (actual || name !== 'observations')
  );
  const submit = () => {
    const data: Fields = {};
    for (const [name, , type] of fields) {
      const value = draft[name]?.trim();
      if (!value) continue;
      data[name] =
        type === 'amount'
          ? Math.round(Number(value) * 100)
          : type === 'optional'
            ? Number(value)
            : value;
    }
    save('costs', data, 'calculated');
  };
  const render = (group: Input[]) =>
    group
      .filter(f => fields.includes(f))
      .map(([name, label, type]) => {
        const numeric = type === 'optional' || type === 'amount';
        const amount = type === 'amount';
        return (
          <TextField
            key={name}
            name={name}
            label={label}
            required={['currency', 'basis', 'period', 'sources', 'exclusions'].includes(name)}
            value={draft[name] ?? ''}
            onChange={e => change(name, e.target.value)}
            type={numeric ? 'number' : 'text'}
            multiline={type === 'notes'}
            select={Array.isArray(type)}
            size="small"
            fullWidth
            slotProps={{
              inputLabel: { shrink: true },
              htmlInput: numeric
                ? { min: 0, max: amount ? 100000 : 10000000, step: amount ? 0.01 : 1 }
                : { maxLength: lengths[name] },
            }}
          >
            {Array.isArray(type)
              ? type.map(v => (
                  <MenuItem key={v} value={v}>
                    {title(v)}
                  </MenuItem>
                ))
              : null}
          </TextField>
        );
      });
  return (
    <Stack
      component="form"
      spacing={2}
      onSubmit={e => {
        e.preventDefault();
        if (!busy) submit();
      }}
    >
      {goal && (
        <Typography>
          {String(goal.data.goal)} · {String(goal.data.audience)} · {String(goal.data.revision)}
        </Typography>
      )}
      {snapshots.length > 0 && (
        <TextField
          select
          label="Start from"
          size="small"
          value={draft.from || 'new'}
          onChange={e => {
            const chosen = snapshots.find(item => item.version === Number(e.target.value));
            update({ draft: chosen ? copy(chosen) : { ...copy(), basis: draft.basis! } });
          }}
        >
          <MenuItem value="new">Blank month</MenuItem>
          {[...snapshots].reverse().map(e => (
            <MenuItem key={e.version} value={String(e.version)} sx={{ whiteSpace: 'normal' }}>
              {e.version}. {String(e.data.period)} · {title(String(e.data.basis))} ·{' '}
              {String(e.data.customers ?? '?')} customers
            </MenuItem>
          ))}
        </TextField>
      )}
      <Typography variant="body2">
        {draft.from && 'Editing a copy. '}
        {actual ? 'Monthly totals from your records. ' : 'Monthly estimates. '}
        Leave unknowns blank. Forecast and actual figures stay separate.
      </Typography>
      <Box sx={grid}>{render(scope)}</Box>
      <Typography variant="subtitle2">Monthly cash flow · {draft.currency}</Typography>
      <Box sx={grid}>
        {render([...limits, ...monthly].filter(([, , type], i) => i === 0 || type === 'amount'))}
      </Box>
      <Box
        component="details"
        open={
          limits
            .slice(1, 2)
            .concat(monthly.slice(0, 4))
            .some(([name]) => !!draft[name]) || undefined
        }
      >
        <Typography component="summary" sx={{ cursor: 'pointer', display: 'list-item', mb: 2 }}>
          Support time and capacity
        </Typography>
        <Box sx={grid}>{render(limits.slice(1, 2))}</Box>
        <Typography variant="body2">
          Shared time excludes support. All minutes count toward capacity and are valued as unpaid
          unless already covered by cash costs.
        </Typography>
        {actual && (
          <TextField
            select
            size="small"
            label="Support log"
            value={rate ? 'rate' : 'total'}
            onChange={e => change('supportMode', e.target.value)}
          >
            <MenuItem value="total">Monthly total</MenuItem>
            <MenuItem value="rate">Per customer</MenuItem>
          </TextField>
        )}
        <Box sx={grid}>{render(monthly.slice(0, 4))}</Box>
      </Box>
      <Box component="details" open={extras.some(([name]) => !!draft[name]) || undefined}>
        <Typography
          component="summary"
          variant="subtitle2"
          sx={{ cursor: 'pointer', display: 'list-item' }}
        >
          Onboarding, acquisition, recovery and overflow
        </Typography>
        <Typography variant="body2" my={1.5}>
          Extra monthly totals, outside shared time and fixed costs. Only entered items are
          included.
        </Typography>
        <Box sx={grid}>{render(extras)}</Box>
      </Box>
      <Box component="details" open={stress.some(([name]) => !!draft[name]) || undefined}>
        <Typography
          component="summary"
          variant="subtitle2"
          sx={{ cursor: 'pointer', display: 'list-item' }}
        >
          Busy month · forecast only
        </Typography>
        <Typography variant="body2" my={1.5}>
          Same customer count unless changed. Extra cover is in addition to monthly totals.
        </Typography>
        <Box sx={grid}>{render(stress)}</Box>
      </Box>
      <Typography variant="body2">
        Sources for each figure, such as invoices, time logs or assumptions.
      </Typography>
      {render(evidence)}
      <Stack direction="row" gap={1} flexWrap="wrap">
        <Button variant="contained" type="submit" disabled={busy}>
          Calculate and save
        </Button>
        <Button onClick={() => go('trial')}>Log a customer task</Button>
      </Stack>
    </Stack>
  );
}
