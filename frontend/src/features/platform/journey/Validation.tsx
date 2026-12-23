import { Button, Typography } from '@mui/material';

import BusinessQuestion from './BusinessQuestion';
import { Capacity, CostsForm } from './Capacity';
import { Form, type Input } from './Controls';
import { type Context, type Fields, last, lines, today } from './journey';
import { inScope } from './Outcomes';
import { Release } from './Release';
export function Validation({ j, page, save, busy, go, source, origin, review }: Context) {
  const goal = last(j, 'goal');
  const current = page === 'goal' ? goal : inScope(j, page);
  const values = source?.data || current?.data || {};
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
      if (!review) return <BusinessQuestion j={j} save={save} busy={busy} values={values} />;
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
          [
            'text',
            origin === 'alternative'
              ? 'What do customers use today, and how do you compare?'
              : origin === 'demand'
                ? 'Who needs this and why would they pay?'
                : 'What happened?',
            'notes',
          ],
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
              : origin && ['alternative', 'demand', 'operations', 'delivery'].includes(origin)
                ? { topic: origin, kind: 'owner-reported', direction: 'unknown' }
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
    case 'costs':
      return <CostsForm {...{ j, page, save, busy, go, source, origin, review }} />;
    case 'calculated':
      return <Capacity j={j} go={go} page={page} />;
    case 'followup':
    case 'decision':
      return <Release j={j} go={go} page={page} save={save} busy={busy} />;
    case 'product':
      return j.product ? null : (
        <>
          <Typography>Your business review and notes will stay with your product.</Typography>
          <Button href="/products/new?from=idea" variant="contained">
            Connect my repository
          </Button>
        </>
      );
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
