'use client';
import { Alert, Button, Stack, Typography } from '@mui/material';
import { IconLock, IconSend } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { requestTitle, dueDate, today, suggestedEdits } from '../../expert-network/networkModel';
import { Note, Section } from '../../expert-network/NetworkUI';
import { postJson } from '../api';

import { Form, type Input } from './Controls';
import { money, type Brief, type Fields } from './journey';

function Terms({ quote: q }: { quote: NonNullable<Brief['quote']> }) {
  return (
    <Stack spacing={2}>
      <Note title="Scope and terms">{q.scope}</Note>
      <Stack direction="row" flexWrap="wrap" gap={3}>
        <Note title="All-in total">
          {money(q.total, q.currency)} {q.currency}
        </Note>
        <Note title="Delivery">{dueDate(q.due)}</Note>
        <Note title="Valid through">{dueDate(q.valid)}</Note>
      </Stack>
    </Stack>
  );
}
function Advice({ feedback: f }: { feedback: NonNullable<Brief['feedback']> }) {
  return (
    <Stack spacing={2}>
      <Note title="Recommendation and evidence">{f.note}</Note>
      <Note title="What remains uncertain">{f.limits}</Note>
      {f.edits.map(e => (
        <Note key={e.index} title={'Suggested question ' + (e.index + 1)}>
          {e.text}
        </Note>
      ))}
    </Stack>
  );
}

export default function RequestDetail({
  b,
  base,
  reload,
}: {
  b: Brief;
  base: string;
  reload: () => Promise<unknown>;
}) {
  const router = useRouter();
  const { brief, quote, feedback } = b;
  const [step, set] = useState<'read' | 'edit' | 'review' | 'decline'>('read');
  const [draft, save] = useState<Fields>({});
  const [error, warn] = useState('');
  const send = useMutation({
    retry: false,
    mutationFn: ({ action, data }: { action: string; data?: Fields }) =>
      postJson('/journeys/inbox/' + encodeURIComponent(b.id), {
        action,
        version: b.version,
        ...data,
      }),
    onSuccess: async (_, input) => {
      if (input.action === 'decline') router.replace(base + '?closed=yes');
      await reload();
    },
  });
  const quoting = !!brief.offer && b.state !== 'agreed';
  const currency = brief.offer?.currency || 'USD';
  const asQuote = (d: Fields) => ({
    scope: String(d.scope),
    currency,
    total: Number(d.total),
    due: String(d.due),
    valid: String(d.valid),
  });
  const asFeedback = (d: Fields) => ({
    note: String(d.note),
    limits: String(d.limits),
    edits: suggestedEdits(brief.questions, d),
  });
  function review(d: Fields) {
    save(d);
    if (quoting) {
      const q = asQuote(d);
      if (
        !q.scope.trim() ||
        q.scope.length > 400 ||
        q.valid < today() ||
        q.due < today() ||
        q.valid > q.due
      )
        return warn(
          'Use up to 400 characters for the scope and a current expiry on or before delivery.'
        );
      if (brief.ceiling != null && q.total > brief.ceiling)
        return warn('The founder can only accept a quote within the shared budget.');
    } else {
      const f = asFeedback(d);
      if (
        !f.note ||
        !f.limits ||
        f.note.length > 1500 ||
        f.limits.length > 400 ||
        f.edits.length > 12 ||
        f.edits.some(e => e.text.length > 300)
      )
        return warn(
          'Include advice (up to 1,500 characters), uncertainties (400) and at most 12 suggested questions (300 each).'
        );
    }
    warn('');
    set('review');
  }
  const declined = step === 'decline';
  return (
    <Stack gap={2.5}>
      <Stack gap={0.8}>
        <Typography color="text.secondary" fontWeight={600}>
          {brief.offer?.role && brief.offer.role + ' · '}
          <strong>{requestTitle(b)}</strong>
        </Typography>
        <Typography variant="h3" lineHeight={1.3}>
          {brief.question}
        </Typography>
      </Stack>
      {send.isError && (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" onClick={() => void reload()}>
              Reload
            </Button>
          }
        >
          Could not confirm your response. Check the latest brief before trying again.
        </Alert>
      )}
      {step === 'read' && (
        <>
          <Note title="Requested outcome">{brief.output}</Note>
          <Stack direction="row" gap={4} flexWrap="wrap">
            {brief.offer && (
              <Note title="Budget">
                Up to {money(brief.ceiling, currency)} {currency}
              </Note>
            )}
            <Note title="Requested by">{dueDate(brief.due)}</Note>
          </Stack>
          {brief.questions?.map((q, i) => (
            <Note key={q} title={'Question ' + (i + 1)}>
              {q}
            </Note>
          ))}
          {brief.offer && (
            <details>
              <summary>Original offer</summary>
              <Typography mt={1}>
                {brief.offer.deliverable} · {brief.offer.window}
              </Typography>
              <Typography>{brief.offer.terms}</Typography>
            </details>
          )}
          {quote && (
            <Section title={b.state === 'agreed' ? 'Agreed scope' : 'Your quote'}>
              <Terms quote={quote} />
            </Section>
          )}
          {b.state === 'revision-requested' && (
            <Alert severity="info">The founder requested a revised quote.</Alert>
          )}
          {b.state === 'agreed' && (
            <Alert severity="success">
              Scope and price agreed. No booking or payment has been made.
            </Alert>
          )}
          {feedback && <Advice feedback={feedback} />}
          <Stack direction="row" alignItems="center" gap={1} color="text.secondary">
            <IconLock size={17} />
            Only the information shared for this request is shown.
          </Stack>
          {b.state !== 'replied' && (
            <Stack direction="row" gap={1} flexWrap="wrap">
              <Button variant="contained" onClick={() => set('edit')}>
                {quoting
                  ? quote
                    ? b.state === 'revision-requested'
                      ? 'Revise quote'
                      : 'Edit quote'
                    : 'Prepare quote'
                  : 'Prepare advice'}
              </Button>
              <Button color="error" onClick={() => set('decline')}>
                Decline
              </Button>
            </Stack>
          )}
        </>
      )}
      {step === 'edit' && (
        <>
          <Note title="Requested outcome">{brief.output}</Note>
          {error && <Alert severity="warning">{error}</Alert>}
          {quoting ? (
            <>
              <Typography>
                Budget up to {money(brief.ceiling, currency)} · Requested by {dueDate(brief.due)}
              </Typography>
              <Form
                action="Review quote"
                values={{ due: brief.due, ...quote, ...draft }}
                fields={[
                  ['scope', 'Scope and terms', 'notes'],
                  ['total', 'All-in total (' + currency + ')', 'price'],
                  ['due', 'Delivery date', 'date'],
                  ['valid', 'Quote expires', 'date'],
                ]}
                submit={review}
              />
            </>
          ) : (
            <>
              <Typography>{quote?.scope}</Typography>
              {brief.questions?.map((q, i) => (
                <Note key={q} title={'Question ' + (i + 1)}>
                  {q}
                </Note>
              ))}
              <Form
                action="Review advice"
                values={draft}
                fields={[
                  ['note', 'Recommendation and evidence', 'notes'],
                  ['limits', 'What remains uncertain?', 'notes'],
                  ...(brief.questions || [])
                    .slice(0, 12)
                    .map(
                      (_, i): Input => [
                        'replacement' + i,
                        'Replace question ' + (i + 1) + ' (optional)',
                        'optional-text',
                      ]
                    ),
                ]}
                submit={review}
              />
            </>
          )}
          <Button
            sx={{ alignSelf: 'flex-start' }}
            onClick={() => {
              warn('');
              set('read');
            }}
          >
            Cancel
          </Button>
        </>
      )}
      {(step === 'review' || declined) && (
        <>
          {declined ? (
            <Alert severity="warning">
              Declining closes this request. No work will be assigned.
            </Alert>
          ) : quoting ? (
            <>
              <Terms quote={asQuote(draft)} />
              <Alert severity="info">
                This sends a quote only. It does not book time or start a workspace.
              </Alert>
            </>
          ) : (
            <Advice feedback={asFeedback(draft)} />
          )}
          <Stack direction="row" gap={1} flexWrap="wrap">
            <Button
              variant="contained"
              disabled={send.isPending}
              color={declined ? 'error' : 'primary'}
              startIcon={!declined && <IconSend size={18} />}
              onClick={() =>
                send.mutate(
                  declined
                    ? { action: 'decline' }
                    : quoting
                      ? { action: 'quote', data: asQuote(draft) }
                      : { action: 'reply', data: asFeedback(draft) }
                )
              }
            >
              {declined ? 'Confirm decline' : quoting ? 'Send quote' : 'Send advice'}
            </Button>
            <Button
              disabled={send.isPending}
              onClick={() => {
                send.reset();
                set(declined ? 'read' : 'edit');
              }}
            >
              {declined ? 'Keep request' : 'Edit'}
            </Button>
          </Stack>
        </>
      )}
    </Stack>
  );
}
