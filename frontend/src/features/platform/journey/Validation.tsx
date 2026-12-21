import { Alert, Button, Stack, Typography, Checkbox, FormControlLabel } from '@mui/material';
import { useState } from 'react';

import { Capacity, costFields } from './Capacity';
import { Form, Details, type Input } from './Controls';
import { type Context, type Fields, last, lines, today } from './journey';
export function Validation({ j, page, save, busy, go, source, origin, review }: Context) {
  const current = last(j, page);
  const goal = last(j, 'goal');
  const [remind, setRemind] = useState(false);
  const draft =
    source?.kind === 'assistance'
      ? ((source.data.output as Fields)?.experiment as Fields)
      : source?.data;
  const values = draft || current?.data || {};
  const form = (fields: Input[], action: string, data: Fields = values, after = 'home') => (
    <Form
      fields={fields}
      action={action}
      busy={busy}
      values={data}
      submit={d => save(page, d, after)}
    />
  );
  switch (page) {
    case 'goal':
      if (!j.id && !j.product)
        return (
          <Form
            fields={[['goal', 'What are you trying to decide?', 'notes']]}
            action="Save my decision"
            busy={busy}
            submit={d =>
              save('goal', {
                audience: 'Not sure yet',
                milestone: 'First customer',
                constraints: 'Unknown',
                geography: 'Unknown',
                revision: 'Idea',
                ...d,
              })
            }
          />
        );
      return form(
        [
          ['goal', 'What are you trying to decide?', 'notes'],
          ['audience', 'Who is this for?', undefined, 'Not sure yet'],
          ['milestone', 'Next milestone', undefined, j.product ? 'Next release' : 'First customer'],
          ['constraints', 'Time, budget or limits', undefined, 'Unknown'],
          ['geography', 'Market', undefined, 'Unknown'],
          [
            'revision',
            'Version being considered',
            undefined,
            j.product ? 'Current product' : 'Idea',
          ],
        ],
        j.id ? 'Save new scope' : 'Save my decision',
        review && !j.id
          ? {
              goal: 'Which review findings should we address before the next release?',
              audience: 'Product users',
              milestone: 'Verify the selected fixes',
              constraints: 'Reproduce the issue first. Do not assume any fix has been made.',
              geography: 'Not applicable',
              revision: review.source?.revision || 'Current product',
            }
          : values
      );
    case 'fact':
      return form(
        [
          [
            'topic',
            'What did you check?',
            [
              'alternative',
              'demand',
              'operations',
              'delivery',
              'recovery',
              'incident',
              'retention',
            ],
          ],
          ['text', 'What happened?', 'notes'],
          ['source', 'Where did this come from?'],
          ['date', 'As of', 'date', today()],
          ['kind', 'Source type', ['owner-reported', 'observed', 'vendor-stated', 'unknown']],
          ['direction', 'Effect on your case', ['supports', 'contradicts', 'unknown']],
          ['limits', 'What remains unclear?'],
        ],
        'Save evidence',
        origin === 'decision' ? { topic: 'recovery', kind: 'observed', direction: 'unknown' } : {},
        origin === 'decision' ? 'decision' : 'home'
      );
    case 'guide':
      return (
        <Form
          fields={[['guide', 'Questions, one per line', 'notes']]}
          action="Save questions"
          busy={busy}
          values={values}
          submit={d => save('guide', { guide: lines(String(d.guide)) })}
        />
      );
    case 'experiment':
      return (
        <Form
          fields={[
            ['buyer', 'Buyer', undefined, goal?.data.audience],
            ['offer', 'What are you offering?'],
            ['channel', 'How will you reach them?'],
            ['metric', 'What counts as success?'],
            ['denominator', 'How many will you approach?', 'number'],
            ['threshold', 'How many successes would justify a pilot?', 'number'],
            ['days', 'Test length in days', 'number'],
            ['effort', 'Time or cost limit'],
            ['fallback', 'What will you change if it fails?'],
            ['guide', 'Questions, one per line', 'notes', last(j, 'guide')?.data.guide],
          ]}
          values={values}
          action="Review test"
          busy={busy}
          submit={d => save('experiment', { ...d, guide: lines(String(d.guide)) }, 'start')}
        />
      );
    case 'start': {
      const test = last(j, 'experiment');
      return test ? (
        <>
          <Details data={test.data} />
          <Button
            variant="contained"
            disabled={busy}
            onClick={() => save('start', { version: test.version })}
          >
            Start today with these criteria
          </Button>
        </>
      ) : null;
    }
    case 'result': {
      const test = last(j, 'start');
      return test ? (
        <>
          <Typography>
            Target: {String((test.data.spec as Fields).threshold)} of{' '}
            {String((test.data.spec as Fields).denominator)} by {String(test.data.end)}
          </Typography>
          <Form
            fields={[
              ['reached', 'People who received the offer', 'number'],
              ['converted', 'People who met the target', 'number'],
              ['attempted', 'Contact attempts (optional)', 'optional'],
              ['refused', 'Explicit refusals (optional)', 'optional'],
              ['assisted', 'Needed help (optional)', 'optional'],
              ['date', 'Observed on', 'date', today()],
              ['notes', 'What did you learn?', 'notes'],
            ]}
            action="Compare results"
            busy={busy}
            submit={d => save('result', { ...d, baseline: test.version })}
          />
        </>
      ) : (
        <Button onClick={() => go('experiment')}>Prepare a test first</Button>
      );
    }
    case 'costs':
      return (
        <>
          <Typography>
            Monthly estimates. Enter prices in the selected currency and unpaid time in minutes.
            Leave unknowns blank.
          </Typography>
          {form(costFields, 'Calculate and save', values, 'calculated')}
        </>
      );
    case 'calculated':
      return <Capacity j={j} go={go} page={page} />;
    case 'followup': {
      const decision = last(j, 'decision');
      if (!decision || decision.version < Number(goal?.version))
        return <Button onClick={() => go('decision')}>Record the new baseline</Button>;
      return (
        <>
          <Typography>
            {String(decision.data.audience)} · {String(decision.data.target)}
          </Typography>
          <Typography>Agreed limits: {String(decision.data.limits)}</Typography>
          <Typography>
            Manual observations only. Leave anything you did not measure blank.
          </Typography>
          <Form
            fields={[
              ['date', 'Observed on', 'date', today()],
              ['source', 'Where did these numbers come from?'],
              ['eligible', 'Customers with another occasion to use it', 'optional'],
              ['repeated', 'Customers who came back', 'optional'],
              ['minutes', 'Support time in minutes', 'optional'],
              ['capacity', 'Available minutes for this period', 'optional'],
              ['incidents', 'Customer incidents', 'optional'],
              ['notes', 'What changed?', 'notes'],
            ]}
            action="Compare with my decision"
            busy={busy}
            submit={d => save('followup', { ...d, decision: decision.version })}
          />
        </>
      );
    }
    case 'decision': {
      const latest = j.entries.find(e => e.version === j.recovery?.version && e.kind === 'fact');
      const recovery = j.recovery?.confirmed ? latest : undefined;
      return (
        <>
          <Alert severity="info">
            This records your decision without releasing the product.
            {!!j.outstanding?.length && (
              <Stack alignItems="flex-start">
                <Typography>
                  {j.outstanding.length === 1
                    ? 'One task still needs proof.'
                    : j.outstanding.length + ' tasks still need proof.'}
                </Typography>
                <Button onClick={() => go('proof')}>Check the work</Button>
              </Stack>
            )}
          </Alert>
          <Capacity j={j} go={go} page={page} />
          <Stack alignItems="flex-start" spacing={1}>
            {latest && (
              <Typography>
                Latest recovery check ({String(latest.data.date)}): {String(latest.data.text)}
              </Typography>
            )}
            {!recovery && (
              <>
                <Typography>
                  Add a successful recovery observation for this version before choosing a pilot or
                  launch.
                </Typography>
                <Button onClick={() => go('fact:recovery')}>Record a recovery check</Button>
              </>
            )}
          </Stack>
          <Form
            fields={[
              [
                'outcome',
                'Decision',
                recovery
                  ? [
                      'hold',
                      'limited-pilot',
                      ...(!j.outstanding?.length ? ['proceed'] : []),
                      'narrow',
                      'stop',
                    ]
                  : ['hold', 'narrow', 'stop'],
              ],
              ['reason', 'Why now?', 'notes'],
              ['limits', 'Limits for customers and support'],
              ['responder', 'Who responds to a problem?'],
              ['exceptions', 'Unresolved risks you accept, or none'],
              ['next', 'Review again on', 'date'],
            ]}
            action="Confirm and record decision"
            busy={busy}
            submit={d =>
              save('decision', {
                ...d,
                recovery: ['proceed', 'limited-pilot'].includes(String(d.outcome))
                  ? recovery?.version
                  : undefined,
                confirm: true,
                reminder: remind,
              })
            }
          >
            <FormControlLabel
              control={<Checkbox checked={remind} onChange={(_, checked) => setRemind(checked)} />}
              label="Show a reminder here on my review date"
            />
          </Form>
        </>
      );
    }
    case 'product':
      return form([['name', 'Product name']], 'Create product');
    default:
      return null;
  }
}
