import AutoAwesome from '@mui/icons-material/AutoAwesome';
import {
  Alert,
  Button,
  Checkbox,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import Link from 'next/link';
import { useState } from 'react';

import { hasInventory } from '../review/sourceFindings';

import { last, savedFindings, type Context } from './journey';
import { availableEvidence } from './WorkEvidence';

export function ReviewPlanning({ j, review, go, save, busy }: Context) {
  const [editing, setEditing] = useState('');
  const [summary, setSummary] = useState('');
  const [refs, setRefs] = useState<string[]>([]);
  if (!review) return <Button onClick={() => go('plan')}>Plan without a review</Button>;

  const goal = last(j, 'goal');
  const items = savedFindings(j, review);
  const editingNote = items.some(item => item.id === editing && !item.accepted && !item.planned);
  const available = availableEvidence(j, review);
  const accepted = items.flatMap(item => item.note && available.includes(item.note) ? [item.note] : []);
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
          {review.archived && ' Archived summaries do not separate these observations from findings, so they cannot be used for planning.'}
        </Alert>
      ) : review.archived && (
        <Alert severity="info">
          This review is archived. Only the saved assessment is available. Your planning notes stay
          separate from the original report.
        </Alert>
      )}
      {!items.length && <Alert severity="info">No findings are available for this review.</Alert>}
      {items.map(item => {
        const [step, index] = item.id.split(':').map(Number);
        const entry = item.note;
        const ref = entry && 'e' + entry.version;
        return (
          <Stack key={item.id} spacing={1} sx={{ pb: 2, borderBottom: 1, borderColor: 'divider' }}>
            <Typography fontWeight={600}>{item.name}</Typography>
            {item.detail && <Typography variant="body2" color="text.secondary">{item.detail}</Typography>}
            {review.archived && <Typography>{item.summary}</Typography>}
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
                    onClick={() =>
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
                      )
                    }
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
