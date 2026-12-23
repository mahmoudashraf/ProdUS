import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  IconButton,
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import Link from 'next/link';
import { IconPaperclip, IconX, IconSparkles } from '@tabler/icons-react';
import { ReviewPage, Split, Focus, Next } from '../technical/ReviewLayout';
import { goals, route, text, type Saved } from './model';
import type { Review } from './useAnalysis';

export function Discover({ review, ctx }: { review: Review; ctx: Saved }) {
  const { analyze, uploads, goal, note, choose, describe, attach, valid } = review;
  const { id, name, summary } = ctx.product;
  const home = route(id);
  if (analyze.isPending)
    return (
      <ReviewPage title="Finding opportunities" parent={home} back="AI opportunities">
        <Split
          aside={
            <>
              <Typography variant="h4">Review scope</Typography>
              <Typography>{goal}</Typography>
              <Typography>
                Product brief · {uploads.filter(f => f.shared).length} shared files
              </Typography>
            </>
          }
        >
          <Focus
            title="Preparing your suggestions"
            kicker={
              <>
                <IconSparkles size={18} />
                Analysis in progress
              </>
            }
          >
            <LinearProgress aria-label="Analysis in progress" />
            <Typography>
              Your saved opportunities are still available. Keep this tab open while the analysis
              runs.
            </Typography>
          </Focus>
          <Button component={Link} href={home}>
            Return to opportunities
          </Button>
        </Split>
      </ReviewPage>
    );
  return (
    <ReviewPage
      parent={home}
      back="AI opportunities"
      title={ctx.hasAcceptedContext ? 'Find more opportunities' : 'Find opportunities'}
      sub="What would you like to improve?"
    >
      <Split
        aside={
          <>
            <Typography variant="h4">Product brief</Typography>
            <Typography fontWeight={600}>{name}</Typography>
            <Typography color="text.secondary">
              {text(summary) || 'No description yet. Include a customer workflow in your notes.'}
            </Typography>
            <Typography variant="h5">What gets reviewed</Typography>
            <Typography color="text.secondary">
              Your brief, goal, notes and selected files. No technical review starts here.
            </Typography>
            <Button component={Link} href={route(id, 'manual')}>
              Continue without AI
            </Button>
          </>
        }
      >
        {analyze.isError && (
          <Alert severity="warning">
            Analysis failed. Your saved opportunities are unchanged. Check your inputs and retry.
          </Alert>
        )}
        {valid && (
          <Alert
            severity="info"
            action={
              <Button component={Link} href={route(id, 'refresh-review')}>
                Review
              </Button>
            }
          >
            A new analysis replaces the pending review, not your saved list.
          </Alert>
        )}
        <TextField label="Business goal" select value={goal} onChange={e => choose(e.target.value)}>
          {goals.map(g => (
            <MenuItem key={g} value={g}>
              {g}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          multiline
          minRows={2}
          label="Workflow notes (optional)"
          placeholder="Which tasks take the most time?"
          value={note}
          onChange={e => describe(e.target.value)}
        />
        <Box>
          <Button component="label" variant="outlined" startIcon={<IconPaperclip size={17} />}>
            Attach files
            <input
              type="file"
              hidden
              multiple
              onChange={e => {
                const files = Array.from(e.target.files || []);
                attach([...uploads, ...files.map(file => ({ file, shared: false }))]);
                e.target.value = '';
              }}
            />
          </Button>
          {uploads.length > 0 && (
            <Typography mt={1.3} variant="body2">
              All attachments go to ProdUS. Check only the files you want to share with AI.
            </Typography>
          )}
          {uploads.map(({ file, shared }, i) => (
            <Stack
              key={i}
              direction="row"
              alignItems="center"
              justifyContent="space-between"
              gap={1}
            >
              <FormControlLabel
                sx={{ minWidth: 0 }}
                control={
                  <Checkbox
                    checked={shared}
                    onChange={e =>
                      attach(
                        uploads.map((v, n) => (i === n ? { ...v, shared: e.target.checked } : v))
                      )
                    }
                  />
                }
                label={'Share ' + file.name + ' with AI'}
              />
              <IconButton
                aria-label={'Remove ' + file.name}
                onClick={() => attach(uploads.filter((_, n) => n !== i))}
              >
                <IconX size={18} />
              </IconButton>
            </Stack>
          ))}
        </Box>
        <Typography color="text.secondary">
          Your saved opportunities stay as they are until you approve changes.
        </Typography>
        <Button
          variant="contained"
          data-testid="refresh-ai-opportunities"
          sx={{ alignSelf: { sm: 'flex-start' }, minHeight: 44 }}
          onClick={() => analyze.mutate()}
          disabled={review.accept.isPending}
        >
          {analyze.isError ? 'Retry analysis' : 'Analyze opportunities'}
        </Button>
      </Split>
    </ReviewPage>
  );
}
export function Unavailable({ id, retry, reason }: { id: string; retry: boolean; reason: string }) {
  return (
    <ReviewPage parent={route(id)} back="AI opportunities" title="AI opportunities">
      <Focus kicker="Your saved list is unchanged" title={reason} tone="warning">
        {retry ? (
          <Next href={route(id, 'refresh')}>Review inputs and retry</Next>
        ) : (
          <Next href={route(id, 'manual')}>Continue without AI</Next>
        )}
      </Focus>
    </ReviewPage>
  );
}
