'use client';

import AutoAwesomeOutlined from '@mui/icons-material/AutoAwesomeOutlined';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useState } from 'react';

import { dateLabel, type EvidenceChoice, type ReviewSelection } from './reviewModel';

export default function ReviewSelectionForm({
  ownerEvidence,
  syntheticReview,
  codexSnapshot,
  choices,
  initialScanId,
  initialEvidence = '',
  pending,
  onStart,
}: {
  syntheticReview: boolean;
  ownerEvidence: boolean;
  codexSnapshot: string | null;
  choices: EvidenceChoice[];
  initialScanId: string;
  initialEvidence?: string;
  pending: boolean;
  onStart: (selection: ReviewSelection) => void;
}) {
  const [scan, setScan] = useState(() =>
    choices.some(item => item.scanId === initialScanId) ? initialScanId : (choices[0]?.scanId ?? '')
  );
  const [selected, setSelected] = useState<string[]>(() =>
    initialEvidence && choices.some(c => c.scanId === scan && c.evidenceId === initialEvidence)
      ? [initialEvidence]
      : []
  );
  const [approved, setApproved] = useState(false);
  const [requestId, setRequestId] = useState('');
  const scans = [...new Map(choices.map(item => [item.scanId, item.scanDate])).entries()];
  const items = choices.filter(item => item.scanId === scan);
  const change = (ids: string[]) => {
    setSelected(ids);
    setApproved(false);
    setRequestId('');
  };
  const canStart =
    approved &&
    selected.length > 0 &&
    selected.length <= 32 &&
    !pending &&
    selected.every(id => items.some(item => item.evidenceId === id));

  if (!choices.length)
    return (
      <Alert severity="info">
        No eligible evidence yet. A completed scan needs at least one finding with visible, linked
        evidence.
      </Alert>
    );

  return (
    <Stack
      spacing={2}
      component="form"
      onSubmit={event => {
        event.preventDefault();
        if (!canStart) return;
        const key = requestId || crypto.randomUUID();
        setRequestId(key);
        onStart({
          requestId: key,
          scanId: scan,
          evidenceIds: selected,
          approveReadOnlyReview: true,
          ...(ownerEvidence ? { approveOwnerEvidence: true, approveSecurityGuidance: true } : {}),
          ...(syntheticReview ? { approveSyntheticReview: true } : {}),
          ...(codexSnapshot ? { approvedCodexSnapshot: codexSnapshot } : {}),
        });
      }}
    >
      <TextField
        select
        size="small"
        label="Completed scan"
        value={scan}
        disabled={pending}
        onChange={event => {
          setScan(event.target.value);
          change([]);
        }}
      >
        {scans.map(([id, date], index) => (
          <MenuItem key={id} value={id}>
            {dateLabel(date)} · Scan {scans.length - index}
          </MenuItem>
        ))}
      </TextField>
      <Box>
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="baseline"
          flexWrap="wrap"
          gap={1}
          mb={1}
        >
          <Typography variant="h5">Choose findings</Typography>
          <Typography color="text.secondary" variant="body2" aria-live="polite">
            {selected.length} of {items.length} selected{items.length > 32 ? ' (limit 32)' : ''}
          </Typography>
        </Stack>
        <Box sx={{ maxHeight: 340, overflowY: 'auto', borderBlock: 1, borderColor: 'divider' }}>
          {items.map(item => {
            const checked = selected.includes(item.evidenceId);
            return (
              <Stack
                key={item.evidenceId}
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
                  disabled={pending || (!checked && selected.length === 32)}
                  onChange={() =>
                    change(
                      checked
                        ? selected.filter(id => id !== item.evidenceId)
                        : [...selected, item.evidenceId]
                    )
                  }
                />
                <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                  <Typography fontWeight={600}>{item.title}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {item.severity.toLowerCase()} severity · {item.confidence.toLowerCase()}{' '}
                    confidence
                  </Typography>
                </Box>
              </Stack>
            );
          })}
        </Box>
      </Box>
      {codexSnapshot ? (
        <Box sx={{ overflowWrap: 'anywhere' }}>
          <Typography fontWeight={600}>Test snapshot {codexSnapshot.slice(0, 12)}</Typography>
          <Typography color="text.secondary">
            Codex sends the approved test documents to OpenAI in one conversation: README.md,
            RELEASE.md, ROLLBACK.md and TESTING.md, where present. LoomAI selects follow-ups and
            receives the observations. No source code is run or changed.
          </Typography>
        </Box>
      ) : (
        <Typography color="text.secondary">
          {ownerEvidence
            ? 'OpenAI and LoomAI prioritize your selection and review one finding in detail. They use evidence type, status, severity, confidence, redaction status and file size when relevant. For a security finding, Codex also uses its category to suggest a fix and how to check it.'
            : syntheticReview
              ? 'This pilot uses only redacted test findings. ProdUS sends the selected evidence type, severity and confidence to OpenAI for prioritization. LoomAI manages the review.'
              : 'LoomAI receives the selected evidence types, severity, confidence and redaction status.'}{' '}
          No source code, files or finding descriptions are shared. The review won&apos;t change
          your findings.
        </Typography>
      )}
      <FormControlLabel
        control={
          <Checkbox
            checked={approved}
            disabled={!selected.length || pending}
            onChange={event => setApproved(event.target.checked)}
          />
        }
        label={
          codexSnapshot
            ? 'I approve this document snapshot for a multi-turn review with Codex and LoomAI.'
            : ownerEvidence
              ? 'I approve a read-only review of these findings with OpenAI and LoomAI.'
              : syntheticReview
                ? 'I approve one read-only review of this test data with OpenAI and LoomAI.'
                : 'I approve one read-only review of this selection.'
        }
      />
      <Button
        type="submit"
        variant="contained"
        disabled={!canStart}
        startIcon={<AutoAwesomeOutlined />}
        sx={{ alignSelf: { sm: 'flex-start' }, minHeight: 44 }}
      >
        {pending ? 'Starting review…' : 'Start AI review'}
      </Button>
    </Stack>
  );
}
