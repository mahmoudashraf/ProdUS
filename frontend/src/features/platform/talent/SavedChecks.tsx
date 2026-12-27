import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { IconBookmark, IconListCheck } from '@tabler/icons-react';
import Link from 'next/link';
import { useState } from 'react';

import { Caption, Trouble } from './Fields';
import { useSave, useTalent } from './model';

export type Target = { id: string; label: string };
type List = {
  id: string;
  revision: number;
  source: string | null;
  title: string | null;
  credit: string[];
  steps: string[];
  checked: number[];
  editable: boolean;
};

export function CopyChecks({ id, revision }: { id: string; revision: number }) {
  const targets = useTalent<Target[]>('knowledge/milestones');
  const [milestone, choose] = useState('');
  const save = useSave();
  if (targets.error) return <Trouble error={targets.error} />;
  if (!targets.data) return <LinearProgress />;
  if (!targets.data.length) return <Caption>No open milestones to save this checklist to.</Caption>;
  return (
    <Stack gap={1.25}>
      <Typography variant="h4">Keep a private checklist</Typography>
      <TextField
        select
        label="Your milestone"
        value={milestone}
        onChange={e => {
          choose(e.target.value);
          save.reset();
        }}
      >
        {targets.data.map(t => (
          <MenuItem key={t.id} value={t.id} sx={{ whiteSpace: 'normal' }}>
            {t.label}
          </MenuItem>
        ))}
      </TextField>
      <Button
        variant="outlined"
        startIcon={<IconBookmark size={17} />}
        disabled={!milestone || save.isPending || save.isSuccess}
        onClick={() =>
          save.mutate({ path: 'knowledge/' + id + '/copy', data: { revision, milestone } })
        }
      >
        Save to milestone
      </Button>
      {save.isSuccess && <Alert severity="success">Checklist saved privately.</Alert>}
      <Trouble error={save.error} />
    </Stack>
  );
}

function Saved({ list, milestone, open }: { list: List; milestone: string; open: boolean }) {
  const [edit, setEdit] = useState(false);
  const [steps, setSteps] = useState(list.steps.join('\n'));
  const save = useSave();
  const path = 'knowledge/milestones/' + milestone + '/' + list.id;
  const lines = steps.split('\n').map(s => s.trim());
  return (
    <Stack gap={1} sx={{ py: 1.25, borderBlock: 1, borderColor: 'divider' }}>
      {list.source ? (
        <>
          <Stack direction="row" gap={1} alignItems="center">
            <IconListCheck size={20} />
            <Typography variant="h4" flex={1}>
              {list.title}
            </Typography>
            <Caption>
              {list.checked.length}/{list.steps.length}
            </Caption>
          </Stack>
          <LinearProgress
            variant={save.isPending ? 'indeterminate' : 'determinate'}
            color="success"
            value={(100 * list.checked.length) / list.steps.length}
            aria-label={save.isPending ? 'Saving checklist' : 'Checklist progress'}
          />
          <Caption>
            Private · From{' '}
            <Link href={'/experts?view=knowledge&section=examples&post=' + list.source}>
              {list.credit.join(' and ')}
            </Link>
          </Caption>
          {edit ? (
            <>
              <TextField
                multiline
                label="Your steps"
                helperText="One per line. Edited steps start unchecked."
                value={steps}
                onChange={e => setSteps(e.target.value)}
                inputProps={{ maxLength: 1400 }}
              />
              <Stack direction="row" gap={1}>
                <Button
                  disabled={
                    save.isPending || lines.length > 8 || lines.some(s => !s || s.length > 200)
                  }
                  onClick={() =>
                    save.mutate({
                      path,
                      data: {
                        revision: list.revision,
                        steps: lines.join('\n'),
                        checked: list.checked.filter(i => lines[i] === list.steps[i]),
                      },
                    })
                  }
                >
                  Save steps
                </Button>
                <Button
                  onClick={() => {
                    setEdit(false);
                    setSteps(list.steps.join('\n'));
                  }}
                >
                  Cancel
                </Button>
              </Stack>
            </>
          ) : (
            Array.from(list.steps.entries()).map(([i, s]) => (
              <FormControlLabel
                key={i}
                sx={{ m: 0, alignItems: 'start', '& .MuiTypography-root': { pt: 1 } }}
                label={s}
                control={
                  <Checkbox
                    size="small"
                    disabled={!list.editable || save.isPending}
                    checked={list.checked.includes(i)}
                    onChange={(_, on) =>
                      save.mutate({
                        path,
                        data: {
                          revision: list.revision,
                          steps: list.steps.join('\n'),
                          checked: on ? [...list.checked, i] : list.checked.filter(n => n !== i),
                        },
                      })
                    }
                  />
                }
              />
            ))
          )}
        </>
      ) : (
        <Caption>Checklist unavailable. The source changed or is no longer shared.</Caption>
      )}
      <Box>
        {list.editable && !edit && <Button onClick={() => setEdit(true)}>Adapt steps</Button>}
        {open && (
          <Button
            color="inherit"
            disabled={save.isPending}
            onClick={() =>
              save.mutate({
                path: path + '/remove',
                data: { action: 'REMOVE', revision: list.revision },
              })
            }
          >
            Remove checklist
          </Button>
        )}
      </Box>
      <Trouble error={save.error} />
    </Stack>
  );
}

export function SavedChecks({ milestone, open }: { milestone: string; open: boolean }) {
  const lists = useTalent<List[]>('knowledge/milestones/' + milestone);
  if (lists.error)
    return (
      <Alert severity="warning" action={<Button onClick={() => lists.refetch()}>Retry</Button>}>
        Saved checks unavailable.
      </Alert>
    );
  return (
    lists.data?.map(list => (
      <Saved key={list.id + ':' + list.revision} list={list} milestone={milestone} open={open} />
    )) ?? null
  );
}
