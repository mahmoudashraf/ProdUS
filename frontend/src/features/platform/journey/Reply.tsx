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
  const guide = last(j, 'guide');
  const respond = (action: string) =>
    save(
      'response',
      { id: b.id, version: b.version, action, guide: guide?.version, selected },
      'responses'
    );
  const active = !['cancelled', 'declined', 'reviewed'].includes(b.state);
  const problem =
    Number(b.quote?.total) > Number(b.brief.ceiling)
      ? 'Above your budget. Request a revision before agreeing.'
      : String(b.quote?.valid) < today() || String(b.quote?.due) < today()
        ? 'Quote expired. Request new dates.'
        : !j.offers?.some(
              o => o.recipient === b.recipient && o.revision === b.brief.offer?.revision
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
          <Typography>
            Quote: {money(b.quote.total, b.quote.currency)} · Valid through {b.quote.valid}
          </Typography>
          <Typography>
            {b.quote.scope} · Due {b.quote.due}
          </Typography>
          {b.brief.offer && (
            <Typography>
              Original estimate: {estimate(b.brief.offer)} · Limit:{' '}
              {money(b.brief.ceiling, b.quote.currency)}
            </Typography>
          )}
        </>
      )}
      {b.state === 'quoted' && (
        <>
          <Alert severity={problem ? 'warning' : 'info'}>
            {problem || 'Agreeing records the scope only. No booking or payment.'}
          </Alert>
          <Button
            disabled={busy || !!problem}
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
