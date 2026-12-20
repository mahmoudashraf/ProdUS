'use client';

import CodeOutlined from '@mui/icons-material/CodeOutlined';
import { Box, Button, Checkbox, FormControlLabel, Stack, Typography } from '@mui/material';
import { useState } from 'react';

import ReviewAreas from './ReviewAreas';
import { defaultAreas, type ReviewArea, type ReviewSelection, type ReviewSource } from './reviewModel';

export default function SourceReviewForm({
  source,
  scanId,
  snapshot,
  pending,
  onStart,
  showSource = true,
  maxAreas = 2,
}: {
  source: ReviewSource;
  scanId: string | null;
  snapshot: string;
  pending: boolean;
  onStart: (selection: ReviewSelection) => void;
  showSource?: boolean;
  maxAreas?: number;
}) {
  const repositoryId = source.repositoryId;
  const [selected, setSelected] = useState<string[]>(repositoryId ? [repositoryId] : []);
  const [approved, setApproved] = useState(false);
  const [areas, setAreas] = useState<ReviewArea[]>(() => defaultAreas.slice(0, maxAreas));
  const valid = !!selected.length && (!repositoryId || (areas.length > 0 && areas.length <= maxAreas));
  const [requestId, setRequestId] = useState('');
  const all = selected.length === source.files.length;
  const change = (ids: string[]) => {
    setSelected(ids);
    setApproved(false);
    setRequestId('');
  };

  return (
    <Stack
      spacing={showSource ? 2 : 1.5}
      sx={{ overflowWrap: 'anywhere' }}
      component="form"
      onSubmit={event => {
        event.preventDefault();
        if (!approved || !valid || pending) return;
        const key = requestId || crypto.randomUUID();
        setRequestId(key);
        onStart({
          scanId,
          requestId: key,
          evidenceIds: selected,
          approveReadOnlyReview: true,
          approvedCodexSnapshot: snapshot,
          approvedSourceRevision: source.revision,
          ...(repositoryId ? { approveNativeCheckout: true as const, reviewAreas: areas } : {}),
        });
      }}
    >
      {showSource && (
        <Box>
          <Typography variant="h5">{source.repository}</Typography>
          <Typography variant="body2" color="text.secondary">
            Commit {source.revision}
          </Typography>
        </Box>
      )}
      {repositoryId ? (
        <Stack spacing={1}>
          <ReviewAreas areas={areas} max={maxAreas} disabled={pending} onChange={next => {
            setAreas(next);
            setApproved(false);
            setRequestId('');
          }} />
          <Typography color="text.secondary" variant="body2">
            ProdUS gives Codex an isolated local checkout of the complete approved repository
            revision. Codex can read and search files throughout the review with its native
            read-only tools. It can run local inspection commands, but cannot write to the repository.
          </Typography>
          <Typography color="text.secondary" variant="body2">
            The LoomAI manager sets the scope of each approved check and receives findings and file
            references. Your review allowance and time limits still apply.
          </Typography>
        </Stack>
      ) : (
        <Box>
          <FormControlLabel
            control={
              <Checkbox
                checked={all}
                indeterminate={!all && !!selected.length}
                disabled={pending}
                onChange={() => change(all ? [] : source.files.map(f => f.id))}
              />
            }
            label={`All files in this snapshot (${source.files.length})`}
          />
          <Box sx={{ maxHeight: 300, overflowY: 'auto', borderBlock: 1, borderColor: 'divider' }}>
            {source.files.map(file => {
              const checked = selected.includes(file.id);
              return (
                <Stack
                  key={file.id}
                  component="label"
                  direction="row"
                  alignItems="center"
                  sx={{
                    cursor: 'pointer',
                    py: 0.75,
                    pr: 1,
                    bgcolor: checked ? 'action.selected' : undefined,
                    '&:hover': { bgcolor: 'action.hover' },
                    '& + &': { borderTop: 1, borderColor: 'divider' },
                  }}
                >
                  <Checkbox
                    checked={checked}
                    disabled={pending}
                    onChange={() =>
                      change(
                        checked ? selected.filter(id => id !== file.id) : [...selected, file.id]
                      )
                    }
                  />
                  <Box sx={{ minWidth: 0 }}>
                    <Typography fontWeight={600}>{file.path.split('/').pop()}</Typography>
                    {file.path.includes('/') && (
                      <Typography variant="body2" color="text.secondary">
                        {file.path.slice(0, file.path.lastIndexOf('/'))}
                      </Typography>
                    )}
                  </Box>
                </Stack>
              );
            })}
          </Box>
        </Box>
      )}
      <Typography color="text.secondary">
        {repositoryId ? (
          <>
            File paths and contents Codex inspects may be sent to OpenAI for analysis. Redaction is
            not guaranteed. <strong>Remove sensitive material before approval.</strong>
          </>
        ) : (
          <>
            Codex sends the selected code to OpenAI for performance and reliability checks only.
            LoomAI receives findings and file references and can request follow-up checks in the
            same conversation. No code is run or changed.
          </>
        )}
      </Typography>
      <FormControlLabel
        control={
          <Checkbox
            checked={approved}
            disabled={pending || !valid}
            onChange={event => setApproved(event.target.checked)}
          />
        }
        label={
          repositoryId
            ? 'I approve a read-only review of the entire repository at this commit with OpenAI and LoomAI.'
            : 'I approve this review of the selected files with OpenAI and LoomAI.'
        }
      />
      <Button
        type="submit"
        variant="contained"
        startIcon={<CodeOutlined />}
        disabled={!approved || !valid || pending}
        sx={{ alignSelf: { sm: 'flex-start' }, minHeight: 44 }}
      >
        {pending ? 'Starting review…' : repositoryId ? 'Review repository' : 'Review selected code'}
      </Button>
    </Stack>
  );
}
