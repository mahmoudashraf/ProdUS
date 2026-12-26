'use client';
import { Alert, Button, Stack, TextField, MenuItem } from '@mui/material';
import { useState } from 'react';

import { today, dueDate } from '../../expert-network/networkModel';
import { Note } from '../../expert-network/NetworkUI';

import { Form, type Input } from './Controls';
import { roles, money, type Fields } from './journey';

export default function ConsultationOffer({
  current = {},
  submit,
  busy,
  saved,
  error,
}: {
  current?: Fields;
  submit: (data: Fields) => void;
  busy: boolean;
  saved: boolean;
  error: boolean;
}) {
  const [basis, set] = useState(String(current.basis || 'quote'));
  const [draft, save] = useState<Fields>(current);
  const [review, check] = useState(false);
  const [message, warn] = useState('');
  const fields: Input[] = [
    ['role', 'Your role', roles],
    ['mode', 'How you help', ['review', 'lead']],
    ['deliverable', 'What you deliver', 'notes'],
    ['language', 'Language'],
    ['window', 'Turnaround'],
    ['currency', 'Currency', ['USD', 'GBP', 'EUR']],
  ];
  if (basis !== 'quote') {
    fields.push(['rate', basis === 'hourly' ? 'Hourly rate' : 'Fixed price', 'price']);
    if (basis === 'hourly')
      fields.push(
        ['minMinutes', 'Minimum billable minutes', 'number'],
        ['maxMinutes', 'Maximum billable minutes', 'number']
      );
    fields.push(['fees', 'Additional fees', 'price', 0]);
  }
  fields.push(
    ['terms', 'Tax, exclusions and conditions', 'notes'],
    ['valid', 'Offer expiry', 'date']
  );
  return (
    <Stack spacing={2}>
      {current.paused ? (
        <Alert severity="info">Paused. Publish again to receive new requests.</Alert>
      ) : saved ? (
        <Alert severity="success">Offer published.</Alert>
      ) : (
        <Alert severity="info">
          Publishing replaces your existing offer. An active specialist profile is required.
        </Alert>
      )}
      {!!current.revision && !current.paused && !review && (
        <Button disabled={busy} onClick={() => submit({ paused: true })}>
          Pause offer
        </Button>
      )}
      {error && (
        <Alert severity="warning">
          Offer not updated. Check your profile and reload the latest terms before trying again.
        </Alert>
      )}
      {!review ? (
        <>
          {message && <Alert severity="warning">{message}</Alert>}
          <TextField select value={basis} onChange={e => set(e.target.value)} label="Price basis">
            {['quote', 'fixed', 'hourly'].map(v => (
              <MenuItem key={v} value={v}>
                {v === 'quote' ? 'Quote per request' : v === 'fixed' ? 'Fixed price' : 'Hourly'}
              </MenuItem>
            ))}
          </TextField>
          <Form
            fields={fields}
            values={draft}
            action="Review offer"
            submit={d => {
              if (
                String(d.deliverable).length > 400 ||
                String(d.terms).length > 400 ||
                String(d.language).length > 80 ||
                String(d.window).length > 120
              )
                return warn(
                  'Use up to 400 characters for delivery and terms, 80 for language and 120 for turnaround.'
                );
              if (Number(d.rate) > 10000000 || Number(d.fees) > 10000000)
                return warn('The rate and extra fees must each be 100,000 or less.');
              if (
                String(d.valid) < today() ||
                (basis !== 'quote' && !Number(d.rate)) ||
                (basis === 'hourly' &&
                  (!Number(d.minMinutes) ||
                    Number(d.maxMinutes) < Number(d.minMinutes) ||
                    Number(d.maxMinutes) > 6000))
              )
                return warn(
                  'Use a current expiry, positive rates and a valid range of 1 to 6,000 minutes.'
                );
              save({ ...d, basis });
              warn('');
              check(true);
            }}
          />
        </>
      ) : (
        <>
          <Note title="Price basis">{basis}</Note>
          {fields.map(([k, label, kind]) => (
            <Note key={k} title={label}>
              {kind === 'price'
                ? money(draft[k], String(draft.currency))
                : kind === 'date'
                  ? dueDate(String(draft[k]))
                  : String(draft[k])}
            </Note>
          ))}
          {review && (
            <Stack direction="row" gap={1}>
              <Button variant="contained" onClick={() => submit(draft)} disabled={busy}>
                Publish offer
              </Button>
              <Button disabled={busy} onClick={() => check(false)}>
                Edit
              </Button>
            </Stack>
          )}
        </>
      )}
    </Stack>
  );
}
