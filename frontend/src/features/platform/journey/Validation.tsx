import { useState } from 'react';
import { Button, Typography } from '@mui/material';

import { Capacity, CostsForm } from './Capacity';
import { Form, Details, type Input } from './Controls';
import { type Context, type Fields, last, lines, today } from './journey';
import { Release } from './Release';
import { inScope } from './Outcomes';
export function Validation({ j, page, save, busy, go, source, origin, review }: Context) {
  const [example, setExample] = useState(false);
  const goal = last(j, 'goal');
  const current = page === 'goal' ? goal : inScope(j, page);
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
        origin === 'decision'
          ? { topic: 'recovery', kind: 'observed', direction: 'unknown' }
          : origin === 'incident'
            ? { topic: 'incident', kind: 'observed', direction: 'unknown' }
            : origin?.startsWith('proof')
              ? { topic: proofTopic(j.entries, origin), kind: 'observed', direction: 'unknown' }
              : {},
        origin === 'decision' || origin?.startsWith('proof') ? origin : 'home'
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
        <>
          {!draft && !current && !example && (
            <Button sx={{ alignSelf: 'flex-start' }} onClick={() => setExample(true)}>
              Try an example: ask 8 studios, aim for 2 paid pilots
            </Button>
          )}
          <Form
            key={String(example)}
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
              ['guide', 'Questions, one per line', 'notes', inScope(j, 'guide')?.data.guide],
            ]}
            values={
              example
                ? {
                    buyer: 'Independent studios',
                    offer: 'A paid pilot for one customer project',
                    channel: 'Personal email',
                    metric: 'A studio pays for a pilot',
                    denominator: 8,
                    threshold: 2,
                    days: 7,
                    effort: 'Four hours',
                    fallback: 'Ask what stopped them from paying',
                    guide: 'How do you solve this today?\nWould you pay for a pilot this week?',
                  }
                : values
            }
            action="Review test"
            busy={busy}
            submit={d => save('experiment', { ...d, guide: lines(String(d.guide)) }, 'start')}
          />
        </>
      );
    case 'start': {
      const test = inScope(j, 'experiment');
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
      ) : (
        <Button onClick={() => go('experiment')}>Prepare a test first</Button>
      );
    }
    case 'result': {
      const test = inScope(j, 'start');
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
      return <CostsForm {...{ j, page, save, busy, go, source, origin, review }} />;
    case 'calculated':
      return <Capacity j={j} go={go} page={page} />;
    case 'followup':
    case 'decision':
      return <Release j={j} go={go} page={page} save={save} busy={busy} />;
    case 'product':
      return form([['name', 'Product name']], 'Create product');
    default:
      return null;
  }
}

function proofTopic(entries: Context['j']['entries'], origin: string) {
  const [, version, ref] = origin.split(':');
  const work = entries.find(e => e.version === Number(version) && e.kind === 'apply');
  const step = (work?.data.steps as Fields[] | undefined)?.find(s => s.ref === ref);
  return step?.kind === 'test' ? 'demand' : step?.kind === 'operations' ? 'operations' : 'delivery';
}
