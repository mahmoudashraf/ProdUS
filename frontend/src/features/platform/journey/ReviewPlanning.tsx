import AutoAwesome from '@mui/icons-material/AutoAwesome';
import {
  Alert,
  Button,
  Checkbox,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import Link from 'next/link';
import { useState } from 'react';

import { reviewAreaLabels, type ReviewArea } from '../review/reviewModel';
import { citationLabel, hasInventory } from '../review/sourceFindings';

import { Form } from './Controls';
import { appliedFindings, last, savedFindings, type Context } from './journey';
import { availableEvidence } from './WorkEvidence';

function OwnerNoteForm({
  areas,
  review,
  busy,
  save,
}: Pick<Context, 'busy' | 'save'> & {
  areas: ReviewArea[];
  review: string;
}) {
  const [topic, setTopic] = useState('');
  const [text, setText] = useState('');
  const [path, setPath] = useState('');
  const [line, setLine] = useState('');
  const validPath =
    path.length <= 240 &&
    path
      .split('/')
      .every(
        part =>
          /^[A-Za-z0-9_@.+()[\]-]+$/.test(part) && !['.', '..', '.git'].includes(part.toLowerCase())
      );
  const lineNumber = Number(line);
  const maxLine = 2147483647;
  const validLine = Number.isInteger(lineNumber) && lineNumber > 0 && lineNumber <= maxLine;
  const ready =
    !busy &&
    areas.some(area => area === topic) &&
    validPath &&
    validLine &&
    !!text.trim() &&
    text.length <= 500;
  return (
    <Stack
      component="form"
      spacing={2}
      onSubmit={event => {
        event.preventDefault();
        if (ready)
          save(
            'finding',
            {
              basis: 'owner',
              review,
              topic,
              text: text.trim(),
              path,
              line: lineNumber,
            },
            'findings'
          );
      }}
    >
      <Typography variant="h5">Add an engineering issue</Typography>
      <Typography variant="body2">
        Your notes are separate from the report. Each issue needs a location at this commit. No code
        is read or reviewed when you save a note.
      </Typography>
      <TextField
        select
        required
        disabled={busy}
        label="Engineering area"
        value={topic}
        onChange={e => setTopic(e.target.value)}
      >
        {areas.map(area => (
          <MenuItem key={area} value={area}>
            {reviewAreaLabels[area]}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        required
        disabled={busy}
        multiline
        minRows={3}
        label="My issue"
        value={text}
        onChange={e => setText(e.target.value)}
        slotProps={{ htmlInput: { maxLength: 500 } }}
        helperText={text.length + '/500 · Leave out private details and source code.'}
      />
      <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}>
        <TextField
          fullWidth
          required
          disabled={busy}
          label="Repository path"
          value={path}
          onChange={e => setPath(e.target.value)}
          slotProps={{ htmlInput: { maxLength: 240 } }}
          error={!!path && !validPath}
          helperText={
            path && !validPath
              ? 'Use a relative file path without spaces or parent folders.'
              : 'Relative to the repository root'
          }
        />
        <TextField
          required
          disabled={busy}
          type="number"
          label="Line number"
          value={line}
          onChange={e => setLine(e.target.value)}
          slotProps={{ htmlInput: { min: 1, step: 1, max: maxLine } }}
          error={!!line && !validLine}
          sx={{ minWidth: 150 }}
        />
      </Stack>
      <Button type="submit" variant="contained" disabled={!ready} sx={{ alignSelf: 'flex-start' }}>
        Save my note
      </Button>
    </Stack>
  );
}

// Owner coordinates describe a file, never a position in the review timeline.
function ownerItems(j: Context['j'], review: string) {
  const goal = last(j, 'goal')?.version ?? 0;
  const applied = new Set(appliedFindings(j).map(data => data.identity));
  return j.entries
    .filter(
      e =>
        e.kind === 'finding' &&
        e.version > goal &&
        e.data.basis === 'owner' &&
        e.data.review === review
    )
    .map(note => ({
      id: 'e' + note.version,
      name: 'Owner note ' + note.version,
      detail: Array.isArray(note.data.citations) ? citationLabel(note.data.citations) : '',
      summary: '',
      accepted: true,
      planned: applied.has(note.data.identity),
      note,
    }));
}

export function ReviewPlanning({
  j,
  review,
  go,
  save,
  busy,
  ownerAreas,
  page,
}: Context & {
  ownerAreas?: ReviewArea[];
}) {
  const [editing, setEditing] = useState('');
  const [summary, setSummary] = useState('');
  const [refs, setRefs] = useState<string[]>([]);
  if (!review) return <Button onClick={() => go('plan')}>Plan without a review</Button>;

  const goal = last(j, 'goal');
  if (page === 'goal' && ownerAreas && review.source) {
    const { repository, revision } = review.source;
    return (
      <>
        <Alert severity="info">
          Save a goal for {repository}, then record your own issues. The report is not used as
          evidence.
        </Alert>
        <Form
          memoryKey={'owner-goal:' + review.ref}
          fields={[
            [
              'goal',
              'What are you trying to decide?',
              'notes',
              'Which issues from my notes should I fix before the next release?',
            ],
            ['audience', 'Who is this for?', undefined, 'Product users'],
            ['milestone', 'Next milestone', undefined, 'Verify the selected fixes'],
            [
              'constraints',
              'Time, budget or limits',
              undefined,
              'Reproduce each issue before making changes.',
            ],
            ['geography', 'Market', undefined, 'Not applicable'],
          ]}
          values={goal?.data ?? {}}
          action={j.id ? 'Save new scope' : 'Save my decision'}
          busy={busy}
          submit={data => save('goal', { ...data, revision }, 'findings')}
        >
          <TextField
            label="Version being considered"
            value={revision}
            slotProps={{ input: { readOnly: true } }}
          />
        </Form>
      </>
    );
  }
  const items = ownerAreas ? ownerItems(j, review.ref) : savedFindings(j, review);
  const editingNote = items.some(item => item.id === editing && !item.accepted && !item.planned);
  const available = availableEvidence(j, review);
  const accepted = items.flatMap(item =>
    item.note && available.includes(item.note) ? [item.note] : []
  );
  const eligible = new Set(accepted.map(e => 'e' + e.version));
  const selected = refs.filter(ref => eligible.has(ref));
  const ai = j.flags.assistance && !j.optedOut;
  const lastDraft = j.entries.at(-1);
  const proposal =
    lastDraft?.kind === 'assistance' &&
    lastDraft.data.status === 'draft' &&
    lastDraft.data.task === 'journey-plan' &&
    (lastDraft.data.refs as string[]).some(r => accepted.some(e => r === 'e' + e.version));
  return (
    <>
      <Typography variant="h5">{String(goal?.data.goal)}</Typography>
      {review.source && (
        <Typography variant="body2">
          {review.source.repository} · {review.source.revision}
        </Typography>
      )}
      {hasInventory(review) ? (
        <Alert severity="info">
          Documented safeguards are inventory only. Effectiveness is unverified.
          {review.archived &&
            ' Archived summaries do not separate these observations from findings, so they cannot be used for planning.'}
        </Alert>
      ) : (
        review.archived &&
        !ownerAreas && (
          <Alert severity="info">
            This review is archived. Only the saved assessment is available. Your planning notes
            stay separate from the original report.
          </Alert>
        )
      )}
      {ownerAreas ? (
        goal?.data.revision !== review.source?.revision ? (
          <Alert
            severity="info"
            action={<Button onClick={() => go('goal')}>Set a new goal</Button>}
          >
            The current goal is for a different version. Save a new scope for this commit first.
          </Alert>
        ) : (
          <OwnerNoteForm
            key={review.ref + ':' + j.version}
            areas={ownerAreas}
            review={review.ref}
            busy={busy}
            save={save}
          />
        )
      ) : (
        !items.length && <Alert severity="info">No findings are available for this review.</Alert>
      )}
      {ownerAreas && items.length > 0 && <Typography variant="h5">My saved notes</Typography>}
      {items.map(item => {
        const entry = item.note;
        const ref = entry && 'e' + entry.version;
        return (
          <Stack key={item.id} spacing={1} sx={{ pb: 2, borderBottom: 1, borderColor: 'divider' }}>
            <Typography fontWeight={600}>{item.name}</Typography>
            {item.detail && (
              <Typography variant="body2" color="text.secondary">
                {item.detail}
              </Typography>
            )}
            {review.archived && !ownerAreas && <Typography>{item.summary}</Typography>}
            {item.planned ? (
              <Typography>Already planned: {String(entry?.data.text ?? item.summary)}</Typography>
            ) : ref && !eligible.has(ref) ? (
              <Typography>This note is no longer available for planning.</Typography>
            ) : entry && ref ? (
              !ai ? (
                <Typography>Accepted: {String(entry.data.text)}</Typography>
              ) : (
                <FormControlLabel
                  label={'Include in AI plan: ' + String(entry.data.text)}
                  control={
                    <Checkbox
                      checked={refs.includes(ref)}
                      onChange={(_, on) =>
                        setRefs(on ? [...refs, ref] : refs.filter(r => r !== ref))
                      }
                    />
                  }
                />
              )
            ) : editing === item.id ? (
              <>
                <TextField
                  multiline
                  minRows={3}
                  label="Planning note"
                  value={summary}
                  helperText={summary.length + '/500 · Leave out private details and source code.'}
                  onChange={e => setSummary(e.target.value)}
                  error={summary.length > 500}
                />
                <Stack direction="row" gap={1} flexWrap="wrap">
                  <Button
                    variant="contained"
                    disabled={busy || !summary.trim() || summary.length > 500}
                    onClick={() => {
                      const [step, index] = item.id.split(':').map(Number);
                      save(
                        'finding',
                        {
                          review: review.ref,
                          step,
                          index,
                          text: summary.trim(),
                          ...(review.archived ? { basis: 'assessment' } : {}),
                        },
                        'findings'
                      );
                    }}
                  >
                    Accept for planning
                  </Button>
                  <Button onClick={() => setEditing('')} disabled={busy}>
                    Cancel
                  </Button>
                </Stack>
              </>
            ) : (
              <Button
                sx={{ alignSelf: 'flex-start' }}
                disabled={busy || editingNote}
                onClick={() => {
                  setSummary(item.summary);
                  setEditing(item.id);
                }}
              >
                Review and edit note
              </Button>
            )}
          </Stack>
        );
      })}
      {ai && accepted.length > 0 && (
        <>
          {proposal && <Button onClick={() => go('suggestion')}>Reopen saved suggestion</Button>}
          <Typography variant="body2">
            Shares your goal, scope, recent action labels and selected notes. No new scan,
            assignment or payment.
          </Typography>
          <Button
            startIcon={<AutoAwesome />}
            variant="contained"
            disabled={busy || !selected.length || editingNote}
            onClick={() =>
              save(
                'assistance',
                { refs: selected, task: 'journey-plan', confirm: true },
                'suggestion'
              )
            }
          >
            Draft plan with LoomAI
          </Button>
        </>
      )}
      <Button onClick={() => go('plan')}>Plan manually</Button>
      {j.product && !j.choices?.workspaces?.length && (
        <Button component={Link} href={'/products/' + j.product + '?tab=workspaces'}>
          Create a workspace
        </Button>
      )}
      {last(j, 'apply') && <Button onClick={() => go('apply')}>View saved work</Button>}
    </>
  );
}
