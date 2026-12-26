import { Button, Stack, TextField, Typography, Box, MenuItem } from '@mui/material';
import type { ReactNode } from 'react';
import { createContext, useContext } from 'react';

import { displayValue } from './decisionSummary';
import { title, type Fields } from './journey';
export type Input = [string, string, (string | string[] | undefined)?, unknown?];
export const FormMemory = createContext<{
  drafts: Map<string, Fields>;
  step: string;
  question: (s: string) => void;
} | null>(null);
export function Form({
  fields,
  values = {},
  submit,
  action,
  busy,
  children,
  memoryKey,
}: {
  fields: Input[];
  values?: Fields;
  submit: (d: Fields) => void;
  action: string;
  busy?: boolean;
  children?: ReactNode;
  memoryKey?: string;
}) {
  const memory = useContext(FormMemory);
  const id = memoryKey || action;
  const previous = memory?.drafts.get(memory.step + ':' + id);
  const remember = (field: string, value: string) => {
    if (!memory) return;
    const k = memory.step + ':' + id;
    memory.drafts.set(k, { ...memory.drafts.get(k), [field]: value });
    if (field === 'goal') memory.question(value);
  };
  return (
    <Stack
      component="form"
      spacing={2}
      onSubmit={e => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const data: Fields = {};
        for (const [key, , type] of fields) {
          const v = String(f.get(key) ?? '').trim();
          if (type === 'price' || type === 'amount')
            data[key] = v === '' ? null : Math.round(Number(v) * 100);
          else
            data[key] =
              type === 'number' || type === 'optional' ? (v === '' ? null : Number(v)) : v;
        }
        submit(data);
      }}
    >
      {fields.map(([key, label, type, initial]) => {
        const amount = type === 'price' || type === 'amount';
        const numeric = type === 'number' || type === 'optional' || amount;
        const raw = values[key] ?? initial ?? (Array.isArray(type) ? type[0] : '');
        const def = previous?.[key] ?? (amount && typeof raw === 'number' ? raw / 100 : raw);
        return (
          <TextField
            key={key}
            label={label}
            name={key}
            fullWidth
            required={
              type !== 'optional' &&
              type !== 'optional-text' &&
              type !== 'amount' &&
              key !== 'questions'
            }
            onChange={e => remember(key, e.target.value)}
            defaultValue={Array.isArray(def) ? def.join('\n') : def}
            select={Array.isArray(type)}
            multiline={type === 'notes'}
            {...(type === 'notes' ? { minRows: 3 } : {})}
            type={
              numeric ? 'number' : type === 'date' ? 'date' : type === 'email' ? 'email' : 'text'
            }
            slotProps={{
              inputLabel: { shrink: true },
              htmlInput: numeric ? { min: 0, step: amount ? 0.01 : 1 } : {},
            }}
          >
            {Array.isArray(type)
              ? type.map(x => (
                  <MenuItem key={x} value={x}>
                    {title(x)}
                  </MenuItem>
                ))
              : null}
          </TextField>
        );
      })}
      {children}
      <Button variant="contained" disabled={!!busy} type="submit" sx={{ alignSelf: 'flex-start' }}>
        {action}
      </Button>
    </Stack>
  );
}
const hidden = [
  'identity',
  'stamp',
  'packageId',
  'command',
  'digest',
  'reviewer',
  'recipient',
  'configuration',
  'scopeHash',
  'contract',
  'release',
  'taskHash',
  'owner',
];
export function Details({ data, currency }: { data: unknown; currency?: string | undefined }) {
  if (data === null || data === undefined) return null;
  if (Array.isArray(data))
    return (
      <Stack spacing={0.75}>
        {data.map(a => (
          <Details key={a?.ref ?? a?.id ?? JSON.stringify(a)} data={a} currency={currency} />
        ))}
      </Stack>
    );
  if (typeof data !== 'object')
    return (
      <Typography sx={{ overflowWrap: 'anywhere', whiteSpace: 'pre-line' }}>
        {typeof data === 'boolean' ? (data ? 'Yes' : 'No') : String(data)}
      </Typography>
    );
  const iso = 'currency' in data && typeof data.currency === 'string' ? data.currency : currency;
  return (
    <Stack spacing={1.2}>
      {Object.entries(data)
        .filter(([k, v]) => !hidden.includes(k) && v != null && (!Array.isArray(v) || v.length))
        .filter(
          ([key, value]) =>
            !(
              ['code', 'version'].includes(key) &&
              typeof value === 'string' &&
              /^[a-f0-9]{64}$/.test(value)
            )
        )
        .map(([k, v]) => (
          <Box key={k}>
            <Typography variant="body2" color="text.secondary">
              {title(k)}
            </Typography>
            <Details data={displayValue(k, v, iso)} currency={iso} />
          </Box>
        ))}
    </Stack>
  );
}
