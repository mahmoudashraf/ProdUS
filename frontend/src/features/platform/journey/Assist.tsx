import {
  Alert,
  Button,
  Checkbox,
  FormControlLabel,
  TextField,
  MenuItem,
  Typography,
  Stack,
} from '@mui/material';
import { useState } from 'react';

import { Details } from './Controls';
import { last, savedFindings, type Context, type Fields, type Entry } from './journey';
import { availableEvidence } from './WorkEvidence';

function reference(e: Entry) {
  const d = e.data;
  if (e.kind === 'proof') return d.status + ': ' + d.coverage;
  return String(d.text || e.kind);
}
export default function Assist({ j, page, save, busy, go, review, origin, note }: Context) {
  const [task, setTask] = useState('journey-next');
  const [refs, setRefs] = useState<string[]>(
    note && note.data.adviceEligible && note.version > (last(j, 'goal')?.version ?? 0)
      ? ['e' + note.version]
      : []
  );
  const draft = last(j, 'assistance');
  const sourceTopic =
    page === 'suggestion' && origin === 'home' && draft?.data.task === 'journey-assess'
      ? String(draft.data.topic || '')
      : '';
  const topic = sourceTopic || (origin === 'demand' || origin === 'alternative' ? origin : '');
  const assess = !!topic && !!j.flags.assessment;
  const [nextStep, editStep] = useState<string>();
  const result = last(j, 'result');
  const goal = last(j, 'goal');
  const findings = availableEvidence(j, review).filter(e => e.kind === 'finding');
  const technical =
    !!j.product &&
    !topic &&
    (/^[a-f0-9]{40}$/i.test(String(goal?.data.revision)) ||
      j.entries.some(e => e.kind === 'finding' && e.version > (goal?.version ?? 0)));
  const evidencePage = topic ? 'fact:' + topic : technical ? 'fact:delivery' : 'fact';
  const facts = j.entries.filter(e =>
    task === 'journey-plan'
      ? findings.includes(e)
      : e.version > (goal?.version ?? 0) &&
        (['proof', 'fact'].includes(e.kind) ||
          (technical && e.kind === 'finding' && e.data.adviceEligible === true))
  );
  const related =
    !note || (Array.isArray(draft?.data.refs) && draft.data.refs.includes('e' + note.version));
  if (!j.flags.assistance || j.optedOut)
    return (
      <Alert severity="info" action={<Button onClick={() => go('steps')}>Choose a step</Button>}>
        AI is off. Manual work is still available.
      </Alert>
    );
  if (j.activity?.[0]?.status === 'pending')
    return <Button onClick={() => go('home')}>Continue manually</Button>;
  if (page === 'suggestion' && draft) {
    if (!related)
      return <Alert severity="info">There is no current recommendation for this finding.</Alert>;
    if (draft.data.task === 'journey-interpret' && result && result.version < draft.version)
      return <Button onClick={() => go('entry:' + result.version)}>View saved results</Button>;
    if (
      draft.data.topic === 'costs' ||
      ['journey-experiment', 'journey-interpret'].includes(String(draft.data.task))
    )
      return <Button onClick={() => go('history')}>View saved history</Button>;
    if (draft.data.task === 'journey-assess' && topic && draft.data.topic !== topic)
      return <Alert severity="info">There is no current recommendation for this question.</Alert>;
    const output = draft.data.output as Fields | undefined;
    if (draft.version !== j.version)
      return (
        <Alert severity="info">
          Your decision changed. Request a new suggestion to use the latest evidence.
        </Alert>
      );
    if (draft.data.needsReview)
      return (
        <Stack spacing={2}>
          <Alert severity="warning">
            This answer may not match your question. No work was changed.
          </Alert>
          <Button onClick={() => go('assist')}>Review selected evidence</Button>
          <details>
            <summary>Original answer</summary>
            <Details data={output || draft.data.question} />
          </details>
        </Stack>
      );
    if (draft.data.status !== 'draft' || !output)
      return (
        <>
          <Alert severity="warning">
            {String(
              draft.data.question || 'The response could not be confirmed. No automatic retry.'
            )}
          </Alert>
          {draft.data.task === 'journey-plan' && (
            <Button onClick={() => go('plan')}>Plan manually</Button>
          )}
          <Button onClick={() => go(evidencePage)}>Add evidence myself</Button>
        </>
      );
    if (output.nextAction === 'prepare-test') {
      return (
        <Alert severity="info" action={<Button onClick={() => go('home')}>Back to review</Button>}>
          This suggestion is for a retired activity. Your saved notes are still in the history.
        </Alert>
      );
    }
    const actions: Record<string, string> = {
      'request-evidence': evidencePage,
      'review-results': result ? 'entry:' + result.version : 'history',
      'prepare-plan': 'plan',
      verify: 'proof',
      hold: 'decision',
    };
    const hasSteps = Array.isArray(output.steps) && output.steps.length > 0;
    const editor = hasSteps && output.nextAction === 'prepare-plan' ? 'plan' : '';
    const needsEvidence = output.nextAction === 'request-evidence';
    const moreFindings =
      !editor &&
      needsEvidence &&
      draft.data.task === 'journey-plan' &&
      savedFindings(j, review).some(o => !o.accepted && !o.planned);
    const nextPage = moreFindings
      ? 'plan'
      : needsEvidence && topic
        ? evidencePage
        : actions[String(output.nextAction)] || 'fact';
    return (
      <>
        <Typography variant="body2" color="text.secondary">
          LoomAI suggestion · {new Date(draft.time).toLocaleDateString()}
        </Typography>
        <Typography variant="h4" sx={{ fontSize: '1.35rem', fontWeight: 600 }}>
          {String(output.suggestedOutcome)}
        </Typography>
        <Typography>{String(output.why)}</Typography>
        {j.entries
          .filter(e => (output.evidenceRefs as string[]).includes('e' + e.version))
          .map(e => (
            <Stack key={e.version}>
              <Typography variant="body2" color="text.secondary">
                {e.kind === 'fact' && e.data.source
                  ? [e.data.source, e.data.date].filter(Boolean).join(' · ')
                  : 'Based on your ' + e.kind}
              </Typography>
              <Typography>{reference(e)}</Typography>
            </Stack>
          ))}
        <Details
          data={{
            unknowns: output.unknowns,
          }}
        />
        {editor === 'plan' && (
          <Stack component="ol" spacing={1} sx={{ pl: 3 }}>
            {(output.steps as Fields[]).map(s => (
              <li key={String(s.ref)}>
                <Typography fontWeight={600}>{String(s.title)}</Typography>
                <Typography variant="body2">Verify: {String(s.proof)}</Typography>
              </li>
            ))}
          </Stack>
        )}
        <Button
          variant={draft.data.task === 'journey-assess' ? 'text' : 'contained'}
          onClick={() =>
            go(
              moreFindings
                ? 'plan:' + draft.version
                : editor
                  ? editor + ':' + draft.version
                  : nextPage
            )
          }
        >
          {editor
            ? 'Review and edit'
            : moreFindings
              ? 'Review another finding'
              : needsEvidence
                ? 'Add evidence'
                : output.nextAction === 'review-results' && result
                  ? 'View saved results'
                  : 'Review next step'}
        </Button>
        {draft.data.task === 'journey-assess' && (
          <>
            <TextField
              multiline
              label="My next step"
              value={nextStep ?? String(output.suggestedOutcome)}
              onChange={event => editStep(event.target.value)}
              inputProps={{ maxLength: 1600 }}
            />
            <Button
              variant="contained"
              disabled={busy || !(nextStep ?? String(output.suggestedOutcome)).trim()}
              onClick={() =>
                save(
                  'keep',
                  {
                    version: draft.version,
                    nextStep: (nextStep ?? String(output.suggestedOutcome)).trim(),
                  },
                  String(draft.data.topic)
                )
              }
            >
              Save my next step
            </Button>
          </>
        )}
        <Button onClick={() => save('dismiss', { version: draft.version })} disabled={busy}>
          Dismiss suggestion
        </Button>
      </>
    );
  }
  const need =
    ((assess || technical) && !refs.length) ||
    refs.some(ref => !facts.some(e => 'e' + e.version === ref)) ||
    (task === 'journey-plan' &&
      (!refs.length || refs.some(ref => !findings.some(e => 'e' + e.version === ref))));
  return (
    <>
      {draft &&
        related &&
        draft.version === j.version &&
        j.activity?.[0]?.command === draft.command &&
        (assess
          ? draft.data.task === 'journey-assess' && topic === draft.data.topic
          : draft.data.task === task) && (
          <Alert
            severity="info"
            action={<Button onClick={() => go('suggestion')}>View response</Button>}
          >
            {draft.data.status === 'draft'
              ? 'A suggestion is ready for review.'
              : draft.data.question
                ? 'LoomAI needs more detail.'
                : 'The last request was not confirmed.'}
          </Alert>
        )}
      {findings.length && !assess && (!note || findings.includes(note)) ? (
        <TextField
          select
          label="What would help?"
          value={task}
          onChange={e => {
            setTask(e.target.value);
            setRefs(note && findings.includes(note) ? ['e' + note.version] : []);
          }}
        >
          <MenuItem value="journey-next">Choose the next step</MenuItem>
          {!!findings.length && (
            <MenuItem value="journey-plan">Plan work for accepted findings</MenuItem>
          )}
        </TextField>
      ) : (
        <Stack spacing={1}>
          <Typography variant="h4">What should I consider next?</Typography>
          <Typography>{String(goal?.data.goal || '')}</Typography>
        </Stack>
      )}
      {technical && !!findings.length && (!note || findings.includes(note)) && (
        <Typography variant="h4">{String(goal?.data.goal || '')}</Typography>
      )}
      <Typography>
        LoomAI will receive your question, its scope, recent action labels and only the notes you
        select.
      </Typography>
      <details>
        <summary style={{ cursor: 'pointer' }}>Goal and scope shared with LoomAI</summary>
        <Details data={goal?.data} />
        <Typography variant="body2">
          Recent actions:{' '}
          {j.entries
            .filter(
              e =>
                e.version > (goal?.version ?? 0) &&
                ['apply', 'guide', 'decision', 'proof'].includes(e.kind)
            )
            .slice(-6)
            .reverse()
            .map(e => e.kind + ' recorded: ' + e.version)
            .join(', ') || 'None'}
        </Typography>
      </details>
      {technical && (!refs.length || (note && !refs.includes('e' + note.version))) && (
        <Alert
          severity="info"
          action={
            task === 'journey-next' ? (
              <Button onClick={() => go('fact:delivery')}>Add observation</Button>
            ) : undefined
          }
        >
          {note
            ? 'Select the finding you opened to ask about it.'
            : task === 'journey-next'
              ? 'Select a finding or describe what happened, where, and how you measured it.'
              : 'Select an accepted finding to plan the work.'}
        </Alert>
      )}
      {topic && (
        <Typography fontWeight={600}>
          {topic === 'demand' ? 'Customer evidence' : 'Competitor evidence'} · Select sources for
          this question
        </Typography>
      )}
      {assess && !facts.length && <Button onClick={() => go(evidencePage)}>Add evidence</Button>}
      {topic && !assess && (
        <Alert severity="info">
          General next-step advice only. A topic assessment is not available.
        </Alert>
      )}
      {[...facts]
        .sort((a, b) =>
          topic ? Number(b.data.topic === topic) - Number(a.data.topic === topic) : 0
        )
        .map(e => (
          <Stack key={e.version}>
            <FormControlLabel
              label={(e.kind === 'finding' ? 'Saved finding' : e.kind) + ' · ' + reference(e)}
              control={
                <Checkbox
                  disabled={refs.length >= 24 && !refs.includes('e' + e.version)}
                  checked={refs.includes('e' + e.version)}
                  onChange={(_, on) =>
                    setRefs(
                      on ? [...refs, 'e' + e.version] : refs.filter(x => x !== 'e' + e.version)
                    )
                  }
                />
              }
            />
            {e.kind !== 'finding' && (
              <details>
                <summary style={{ cursor: 'pointer' }}>Evidence details</summary>
                <Details data={e.data} />
              </details>
            )}
          </Stack>
        ))}
      <Alert severity="info">
        {refs.length} of 24 evidence items selected. Uses one AI request. No customer contact or
        workspace changes.
        {technical && ' Only saved text is shared for findings, not the repository or the report.'}
      </Alert>
      <Button
        variant="contained"
        disabled={busy || need || (!!note && !refs.includes('e' + note.version))}
        onClick={() =>
          save(
            'assistance',
            { refs, ...(assess ? { task: 'journey-assess', topic } : { task }), confirm: true },
            'suggestion'
          )
        }
      >
        Send selected context to LoomAI
      </Button>
    </>
  );
}
