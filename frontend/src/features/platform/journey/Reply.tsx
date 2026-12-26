import {
  Alert,
  Button,
  Checkbox,
  Divider,
  FormControlLabel,
  Stack,
  Typography,
} from '@mui/material';
import { useState } from 'react';

import { last, money, today, estimate, type Context, type Brief } from './journey';
export function Reply({
  brief: b,
  j,
  save,
  busy,
}: Pick<Context, 'save' | 'busy' | 'j'> & { brief: Brief }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmed, confirm] = useState(false);
  const guide = last(j, 'guide');
  const respond = (action: string) =>
    save(
      'response',
      { id: b.id, version: b.version, action, guide: guide?.version, selected },
      'responses'
    );
  const active = !['cancelled', 'declined', 'reviewed'].includes(b.state);
  const problem =
    !b.quote ||
    !b.brief.offer ||
    b.quote.currency !== b.brief.offer.currency ||
    !b.quote.due ||
    !b.quote.valid ||
    !Number.isFinite(b.quote.total) ||
    b.quote.total < 0 ||
    !b.quote.scope?.trim() ||
    !Number.isFinite(b.brief.ceiling)
      ? 'Quote details are incomplete or the currency changed. Request a revision.'
      : Number(b.quote?.total) > Number(b.brief.ceiling)
        ? 'Above your budget. Request a revision before agreeing.'
        : String(b.quote?.valid) < today() || String(b.quote?.due) < today()
          ? 'Quote expired. Request new dates.'
          : !j.offers?.some(
                o =>
                  o.recipient === b.recipient &&
                  o.revision === b.brief.offer?.revision &&
                  o.valid >= today() &&
                  ['AVAILABLE', 'LIMITED'].includes(o.availability)
              )
            ? 'Offer changed or unavailable. Review a new request.'
            : '';
  return (
    <Stack spacing={1.25} alignItems="flex-start">
      <Typography variant="h4">
        {b.brief.offer?.name || 'Colleague'} · {b.state}
      </Typography>
      <Typography>{b.brief.question}</Typography>
      {b.quote && (
        <>
          <Stack gap={0.8} sx={{ borderBlock: 1, borderColor: 'divider', py: 2, width: '100%' }}>
            <Typography variant="body2" color="text.secondary">
              Specialist consultation
            </Typography>
            <Typography variant="h3">
              Quote: {money(b.quote.total, b.quote.currency)} {b.quote.currency}
            </Typography>
            <Typography>{b.quote.scope}</Typography>
            <Typography color="text.secondary">
              Due {b.quote.due} · Valid through {b.quote.valid}
            </Typography>
          </Stack>
          {b.brief.offer && (
            <Stack gap={0.75}>
              <Typography>
                Original estimate: {estimate(b.brief.offer)} · Limit:{' '}
                {money(b.brief.ceiling, b.brief.offer.currency)}
              </Typography>
              <Typography color="text.secondary" variant="body2">
                Only the work in this quote is included. The full service is separate.
              </Typography>
              {b.brief.offer.terms && (
                <Typography color="text.secondary" variant="body2">
                  Original terms: {b.brief.offer.terms}
                </Typography>
              )}
            </Stack>
          )}
        </>
      )}
      {b.state === 'quoted' && (
        <>
          <Alert severity={problem ? 'warning' : 'info'}>
            {problem || 'Agreeing records the scope only. No booking or payment.'}
          </Alert>
          {!problem && (
            <FormControlLabel
              control={<Checkbox checked={confirmed} onChange={(_, v) => confirm(v)} />}
              label="I agree to this scope and price"
            />
          )}
          <Button
            disabled={busy || !!problem || !confirmed}
            variant="contained"
            onClick={() => respond('accept-quote')}
          >
            Agree to this quote
          </Button>
          <Button disabled={busy} onClick={() => respond('revise')}>
            Request a revision
          </Button>
          <Button disabled={busy} onClick={() => respond('decline')}>
            Decline quote
          </Button>
        </>
      )}
      {b.feedback && (
        <>
          <Typography>{b.feedback.note}</Typography>
          <Typography color="text.secondary">{b.feedback.limits}</Typography>
          {b.state === 'replied' && (
            <>
              {b.feedback.edits.map((edit, i) => {
                const before = (guide?.data.guide as string[] | undefined)?.[edit.index];
                return (
                  <FormControlLabel
                    key={edit.index}
                    label={(before || 'Missing original') + ' → ' + edit.text}
                    control={
                      <Checkbox
                        disabled={!before}
                        checked={selected.includes(String(i))}
                        onChange={(_, v) =>
                          setSelected(
                            v ? [...selected, String(i)] : selected.filter(k => k !== String(i))
                          )
                        }
                      />
                    }
                  />
                );
              })}
              <Button disabled={busy} onClick={() => respond('apply-feedback')}>
                {selected.length ? 'Apply selected edits' : 'Keep my original and close'}
              </Button>
            </>
          )}
        </>
      )}
      {active && b.state !== 'quoted' && (
        <Button disabled={busy} onClick={() => respond('cancel')}>
          Cancel request
        </Button>
      )}
      <Divider flexItem />
    </Stack>
  );
}
