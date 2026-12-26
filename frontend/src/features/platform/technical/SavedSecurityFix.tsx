import { Stack, Typography } from '@mui/material';
import { IconSparkles } from '@tabler/icons-react';

import type { ScannerRiskThread } from '../types';
import { when } from './reviews';

export default function SavedSecurityFix({ risk }: { risk: ScannerRiskThread }) {
  const saved = risk.savedFix;
  if (!risk.securityFinding || !saved || risk.currentFindingId !== saved.findingId) return null;
  return (
    <Stack
      spacing={1}
      sx={{ borderLeft: 3, borderColor: 'info.main', pl: 2, overflowWrap: 'anywhere' }}
    >
      <Stack direction="row" alignItems="center" gap={1}>
        <IconSparkles size={18} />
        <Typography component="h2" variant="h4">
          Suggested fix
        </Typography>
      </Stack>
      <Typography>{saved.fix}</Typography>
      <Typography>
        <strong>How to check:</strong> {saved.verification}
      </Typography>
      <Typography color="text.secondary" variant="body2">
        {saved.limitation}
      </Typography>
      <Typography color="text.secondary" variant="caption">
        Codex · Saved {when(saved.savedAt)} · Based on the saved finding only
      </Typography>
    </Stack>
  );
}
