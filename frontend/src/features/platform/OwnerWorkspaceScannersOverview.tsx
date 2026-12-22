'use client';

import type { ReactNode } from 'react';
import {
  AutoAwesomeOutlined,
  FolderCopyOutlined,
  PlayArrowOutlined,
  ShieldOutlined,
} from '@mui/icons-material';
import { Box, Button, Stack, Typography } from '@mui/material';
import {
  PastelChip,
  Surface,
  appleColors,
} from './PlatformComponents';
import { shortDateTime } from './ownerProductizationWorkspaceConfig';
import type { ProductScannerSummary, ScannerRiskSummary, ScannerToolCoverage } from './types';

interface ScannerCounts {
  critical?: number;
  high?: number;
  open?: number;
  total?: number;
}

interface OwnerWorkspaceScannersOverviewProps {
  scannerCounts?: ScannerCounts | undefined;
  scannerReadiness: number;
  latestCoveredTools: number;
  totalTools: number;
  latestMappedToolFindings: number;
  scannerToolCoverage: ScannerToolCoverage[];
  scannerSummary?: ProductScannerSummary | undefined;
  riskSummary?: ScannerRiskSummary | undefined;
  storedProofCount: number;
  isFetching?: boolean | undefined;
  onOpenRisks: () => void;
  onOpenProofLibrary: () => void;
  onOpenScannerTools: () => void;
  onOpenReview: () => void;
}

export default function OwnerWorkspaceScannersOverview({
  scannerCounts,
  scannerReadiness,
  latestCoveredTools,
  totalTools,
  latestMappedToolFindings,
  scannerToolCoverage,
  scannerSummary,
  riskSummary,
  storedProofCount,
  isFetching,
  onOpenRisks,
  onOpenProofLibrary,
  onOpenScannerTools,
  onOpenReview,
}: OwnerWorkspaceScannersOverviewProps) {
  const latestRun = scannerSummary?.recentRuns[0];
  const openFindings = scannerCounts?.open || 0;
  const riskCount = (state: string) => riskSummary?.groups.find((group) => group.state === state)?.count || 0;
  const currentOpenRisks = !riskSummary ? openFindings : riskCount('NEW') + riskCount('STILL_OPEN') + riskCount('RETURNED') + riskCount('READY_TO_CHECK') + riskCount('NEEDS_PROOF') + riskCount('INCOMPLETE_CHECK');
  const fixedRisks = riskCount('FIXED_BY_LATEST_SCAN');
  const riskTotal = riskSummary?.total ?? openFindings;
  const priorityFindings = (scannerCounts?.critical || 0) + (scannerCounts?.high || 0);
  const completedSuite = totalTools > 0 && latestCoveredTools === totalTools && scannerSummary?.readinessScore != null;
  const latestLabel = latestRun?.completedAt || latestRun?.startedAt
    ? shortDateTime(latestRun.completedAt || latestRun.startedAt)
    : isFetching
      ? 'Loading latest scan'
      : 'No scan recorded';
  const failedTools = scannerToolCoverage.filter((tool) => tool.latestStatus === 'FAILED').length;
  const activeTools = scannerToolCoverage.filter((tool) => tool.latestStatus === 'RUNNING' || tool.latestStatus === 'QUEUED').length;

  return (
    <Surface sx={{ background: 'linear-gradient(135deg, #ffffff 0%, #f8fbff 55%, #f6fffb 100%)' }}>
      <Stack spacing={2}>
        <Box>
          <Typography variant="h3">{priorityFindings ? priorityFindings + ' high-priority findings' : completedSuite ? 'Latest checks' : 'Checks incomplete'}</Typography>
          <Typography color="text.secondary" sx={{mt:1}}>
            {latestCoveredTools} of {totalTools} automated checks complete{failedTools ? ' · ' + failedTools + ' failed' : ''}{activeTools ? ' · ' + activeTools + ' running' : ''}. {latestLabel}
            {completedSuite && ' · Scan score: ' + scannerReadiness + '%'}
          </Typography>
          <Typography sx={{mt:0.5}}>{currentOpenRisks} known open · {fixedRisks} fixed · {latestMappedToolFindings} mapped to services</Typography>
        </Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: scannerSummary?.ownerReviewEnabled
          ? { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', xl: 'repeat(4, minmax(0, 1fr))' }
          : { xs: '1fr', lg: 'repeat(3, minmax(0, 1fr))' }, gap: 1.25 }}>
          <ScannerJourneyCard
            eyebrow="Decision"
            title="Risks to fix"
            detail="Review current blockers, returned risks, fixed checks, and the scan source behind each one."
            actionLabel="Review risks"
            accent={priorityFindings || riskCount('RETURNED') ? appleColors.red : currentOpenRisks ? appleColors.amber : appleColors.green}
            countLabel={riskTotal ? `${currentOpenRisks} current` : completedSuite ? 'No current risks' : 'Not assessed'}
            icon={<ShieldOutlined />}
            onOpen={onOpenRisks}
          />
          <ScannerJourneyCard
            eyebrow="Run"
            title="Run checks"
            detail="Connect a source, choose checks or retry a failed check."
            actionLabel="Set up checks"
            accent={completedSuite ? appleColors.green : appleColors.blue}
            countLabel={`${latestCoveredTools}/${totalTools} checks`}
            icon={<PlayArrowOutlined />}
            onOpen={onOpenScannerTools}
          />
          <ScannerJourneyCard
            eyebrow="Proof"
            title="Saved evidence"
            detail="Open saved proof, connected sources, exports, and the product source readout in one place."
            actionLabel="Open proof"
            accent={storedProofCount ? appleColors.cyan : appleColors.muted}
            countLabel={`${storedProofCount} proof`}
            icon={<FolderCopyOutlined />}
            onOpen={onOpenProofLibrary}
          />
          {scannerSummary?.ownerReviewEnabled && (
            <ScannerJourneyCard
              eyebrow="Review"
              title={scannerSummary.ownerReviewMode === 'source' ? 'Code readiness review' : 'AI review'}
              detail={scannerSummary.ownerReviewMode === 'source'
                ? 'Choose review areas or reopen a saved code review.'
                : 'Choose what to review with LoomAI or revisit an assessment.'}
              actionLabel="Open reviews"
              accent={appleColors.blue}
              countLabel="Read only"
              icon={<AutoAwesomeOutlined />}
              onOpen={onOpenReview}
            />
          )}
        </Box>
      </Stack>
    </Surface>
  );
}

function ScannerJourneyCard({
  actionLabel,
  accent,
  countLabel,
  detail,
  eyebrow,
  icon,
  onOpen,
  title,
}: {
  actionLabel: string;
  accent: string;
  countLabel: string;
  detail: string;
  eyebrow: string;
  icon: ReactNode;
  onOpen: () => void;
  title: string;
}) {
  return (
    <Box
      sx={{
        p: 1.35,
        borderRadius: 1,
        border: '1px solid',
        borderColor: `${accent}34`,
        bgcolor: '#fff',
        minHeight: 170,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: 1.2,
      }}
    >
      <Stack spacing={1}>
        <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
          <Box sx={{ width: 40, height: 40, borderRadius: 1, bgcolor: `${accent}12`, color: accent, display: 'grid', placeItems: 'center' }}>
            {icon}
          </Box>
          <PastelChip label={countLabel} accent={accent} bg={`${accent}12`} />
        </Stack>
        <Box>
          <Typography variant="caption" color="text.secondary">
            {eyebrow}
          </Typography>
          <Typography variant="h4" sx={{ mt: 0.25 }}>
            {title}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.65, lineHeight: 1.55 }}>
            {detail}
          </Typography>
        </Box>
      </Stack>
      <Button variant="outlined" onClick={onOpen} sx={{ minHeight: 40, alignSelf: 'flex-start' }}>
        {actionLabel}
      </Button>
    </Box>
  );
}
