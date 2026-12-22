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
import { trialSummary } from './Outcomes';

function reference(e: Entry) {
  const d = e.data;
  if (e.kind === 'result')
    return (
      d.converted + ' of ' + d.reached + ' met the target (' + d.target + ' planned). ' + d.notes
    );
  if (e.kind === 'costs') return d.basis + ' costs for ' + d.period;
  if (e.kind === 'proof') return d.status + ': ' + d.coverage;
  if (e.kind === 'trial') return d.task + ': ' + trialSummary(d);
  if (e.kind === 'followup') return d.date + ' · ' + d.notes;
  return String(d.text || e.kind);
}
export default function Assist({ j, page, save, busy, go, review }: Context) {
  const [task, setTask] = useState('journey-next');
  const [refs, setRefs] = useState<string[]>([]);
  const result = last(j, 'result');
  const goal = last(j, 'goal');
  const draft = last(j, 'assistance');
  const findings = availableEvidence(j, review).filter(e => e.kind === 'finding');
  const canInterpret =
    j.flags.reassessment &&
    result &&
    result.version > Number(goal?.version) &&
    result.version > Number(last(j, 'start')?.version);
  const facts = j.entries.filter(e =>
    task === 'journey-plan'
      ? findings.includes(e)
      : task === 'journey-interpret'
        ? e === result ||
          (e.kind === 'fact' &&
            ['alternative', 'demand', 'retention'].includes(String(e.data.topic)) &&
            e.version > Number(goal?.version))
        : e.version > (goal?.version ?? 0) &&
          ['result', 'proof', 'fact', 'costs', 'followup', 'trial'].includes(e.kind)
  );
  if (!j.flags.assistance || j.optedOut)
    return (
      <Alert severity="info" action={<Button onClick={() => go('steps')}>Choose a step</Button>}>
        AI is off. Manual work is still available.
      </Alert>
    );
  if (page === 'suggestion' && draft) {
    const output = draft.data.output as Fields | undefined;
    if (draft.version !== j.version)
      return (
        <Alert severity="info">
          Your decision changed. Request a new suggestion to use the latest evidence.
        </Alert>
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
          <Button onClick={() => go('fact')}>Add evidence myself</Button>
        </>
      );
    const actions: Record<string, string> = {
      'request-evidence': 'fact',
      'prepare-test': 'experiment',
      'review-results': result ? 'entry:' + result.version : 'result',
      'prepare-plan': 'plan',
      verify: 'proof',
      hold: 'decision',
    };
    const hasSteps = Array.isArray(output.steps) && output.steps.length > 0;
    const editor =
      hasSteps && output.nextAction === 'prepare-plan'
        ? 'plan'
        : output.nextAction === 'prepare-test' && output.experiment
          ? 'experiment'
          : '';
    const needsEvidence = output.nextAction === 'request-evidence';
    const moreFindings =
      !editor &&
      needsEvidence &&
      draft.data.task === 'journey-plan' &&
      savedFindings(j, review).some(o => !o.accepted && !o.planned);
    const nextPage = moreFindings ? 'plan' : actions[String(output.nextAction)] || 'fact';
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
                Based on your {e.kind}
              </Typography>
              <Typography>{reference(e)}</Typography>
            </Stack>
          ))}
        <Details
          data={{
            unknowns: output.unknowns,
            experiment: editor === 'experiment' ? output.experiment : undefined,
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
          variant="contained"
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
        <Button onClick={() => save('dismiss', { version: draft.version })} disabled={busy}>
          Dismiss suggestion
        </Button>
      </>
    );
  }
  const need =
    (task === 'journey-plan' &&
      (!refs.length || refs.some(ref => !findings.some(e => 'e' + e.version === ref)))) ||
    (task === 'journey-interpret' && !refs.includes('e' + result?.version));
  return (
    <>
      <TextField
        select
        label="What would help?"
        value={task}
        onChange={e => {
          setTask(e.target.value);
          setRefs([]);
        }}
      >
        <MenuItem value="journey-next">Choose the next step</MenuItem>
        <MenuItem value="journey-experiment">Prepare a customer test</MenuItem>
        {canInterpret && <MenuItem value="journey-interpret">Interpret this demand test</MenuItem>}
        {!!findings.length && (
          <MenuItem value="journey-plan">Plan work for accepted findings</MenuItem>
        )}
      </TextField>
      <Typography>
        Share this goal, its scope, recent action labels and only the evidence you select. Test
        results include the original test.
      </Typography>
      <details>
        <summary style={{ cursor: 'pointer' }}>Goal and scope shared with LoomAI</summary>
        <Details data={goal?.data} />
      </details>
      {facts.map(e => (
        <Stack key={e.version}>
          <FormControlLabel
            label={e.kind + ' · ' + reference(e)}
            control={
              <Checkbox
                disabled={refs.length >= 24 && !refs.includes('e' + e.version)}
                checked={refs.includes('e' + e.version)}
                onChange={(_, on) =>
                  setRefs(on ? [...refs, 'e' + e.version] : refs.filter(x => x !== 'e' + e.version))
                }
              />
            }
          />
          {e.kind === 'result' && (
            <Details
              data={
                j.entries.find(item => item.version === e.data.baseline && item.kind === 'start')
                  ?.data.spec
              }
            />
          )}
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
      </Alert>
      <Button
        variant="contained"
        disabled={busy || need}
        onClick={() => save('assistance', { refs, task, confirm: true }, 'suggestion')}
      >
        Send selected context to LoomAI
      </Button>
    </>
  );
}
