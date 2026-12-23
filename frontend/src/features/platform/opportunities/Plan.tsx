import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Alert, Button, Stack, TextField, Typography } from '@mui/material';
import { IconListCheck } from '@tabler/icons-react';
import { ReviewPage, Row, Split } from '../technical/ReviewLayout';
import { route } from './model';
import { useNotes, type Notebook } from './notes';

export function OpportunitySteps({ productId }: { productId: string }) {
  const { steps } = useNotes(productId);
  if (!steps.length) return null;
  return (
    <Stack>
      <Typography variant="h4">AI opportunities</Typography>
      <Typography color="text.secondary">Your next steps in this tab</Typography>
      {steps.map(s => (
        <Row
          key={s.key}
          href={route(productId, 'plan', s.key, 'actions')}
          icon={<IconListCheck size={19} />}
          title={s.task}
          hint={s.name}
        />
      ))}
    </Stack>
  );
}
export function Plan({
  id,
  itemKey,
  name,
  initial,
  notes,
  help,
  fromPlan,
}: {
  id: string;
  itemKey: string;
  name: string;
  initial?: string | undefined;
  notes: Notebook;
  help: ReactNode;
  fromPlan: boolean;
}) {
  const saved = notes.steps.find(s => s.key === itemKey);
  const [draft, edit] = useState(initial ?? saved?.task ?? '');
  const [notice, announce] = useState('');
  const plan = '/products/' + id + '?tab=actions&view=plan';
  function save(remove = false) {
    const rest = notes.steps.filter(s => s.key !== itemKey);
    if (
      notes.save({ steps: remove ? rest : [{ key: itemKey, name, task: draft.trim() }, ...rest] })
    ) {
      announce(
        remove ? 'Removed from your action plan.' : 'Saved to your action plan in this tab.'
      );
      if (remove) edit('');
    }
  }
  return (
    <ReviewPage
      parent={fromPlan ? plan : route(id, itemKey ? 'opportunity' : 'manual', itemKey)}
      back={fromPlan ? 'Action Plan' : itemKey ? 'Opportunity' : 'Continue without AI'}
      title="Plan the first step"
      sub={name}
    >
      <Split
        aside={
          <>
            <Typography variant="h4">Prefer help?</Typography>
            {help}
            <Typography color="text.secondary">
              No service is added and no one is contacted when you save a step.
            </Typography>
          </>
        }
      >
        <TextField
          multiline
          minRows={3}
          label="Your next step"
          value={draft}
          placeholder="What could you do before investing in this idea?"
          onChange={e => {
            edit(e.target.value);
            announce('');
          }}
        />
        <Typography color="text.secondary">
          This step stays in this browser tab until you close it.
        </Typography>
        {notes.error && (
          <Alert severity="error">
            Unable to save in this browser. Check your storage settings.
          </Alert>
        )}
        {notice && <Alert severity="success">{notice}</Alert>}
        <Stack direction="row" gap={1} flexWrap="wrap">
          {saved && saved.task === draft.trim() ? (
            <Button variant="contained" component={Link} href={plan}>
              Open Action Plan
            </Button>
          ) : (
            <Button
              variant="contained"
              disabled={!notes.ready || !draft.trim()}
              onClick={() => save()}
            >
              {saved ? 'Update step' : 'Save to action plan'}
            </Button>
          )}
          {saved && (
            <Button color="inherit" onClick={() => save(true)}>
              Remove step
            </Button>
          )}
        </Stack>
      </Split>
    </ReviewPage>
  );
}
