'use client';

import { Box, Typography } from '@mui/material';

export default function OwnerWorkspaceInternalPageHeader({
  areaLabel,
  detailLabel,
  detailText,
  productName,
}: {
  areaLabel: string;
  detailLabel: string;
  detailText?: string | undefined;
  productName?: string | undefined;
}) {
  return (
    <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
      <Typography variant="subtitle2" color="text.secondary">
        {[productName, detailLabel !== areaLabel ? areaLabel : null].filter(Boolean).join(' · ')}
      </Typography>
      <Typography component="h1" variant="h2" sx={{ mt: 0.5 }}>
        {detailLabel}
      </Typography>
      {detailText && (
        <Typography color="text.secondary" sx={{ mt: 0.75, lineHeight: 1.6, maxWidth: 820 }}>
          {detailText}
        </Typography>
      )}
    </Box>
  );
}
