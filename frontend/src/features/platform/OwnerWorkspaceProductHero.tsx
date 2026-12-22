'use client';
import { demoCapabilities } from '@/config/demoCapabilities';

import NextLink from 'next/link';
import type { ReactNode } from 'react';
import {
  EditOutlined,
  FileDownloadOutlined,
  AutoAwesomeOutlined,
  ArrowForwardOutlined,
} from '@mui/icons-material';
import { Box, Button, Stack, Typography } from '@mui/material';
import { Surface, formatLabel } from './PlatformComponents';
import JourneyEntry from './journey/JourneyEntry';
import OwnerWorkspaceScannerProofAction, {
  type OwnerScannerProofSummary,
} from './OwnerWorkspaceScannerProofAction';
import {
  ownerCategoryFromSignal,
  ownerProofLine,
  type OwnerLaunchStatus,
} from './ownerWorkspaceModel';
import { severityAccent } from './ownerFindingPresentation';
import type { ProductProfile } from './types';

interface EvidenceSummaryItem {
  label: string;
  value: string;
  accent: string;
}

interface OwnerRiskSummary {
  id: string;
  title: string;
  severity?: string | undefined;
  businessRisk?: string | undefined;
  readinessArea?: string | undefined;
  sourceTool?: string | undefined;
  sourceRuleId?: string | null | undefined;
}

interface OwnerWorkspaceProductHeroProps {
  product: ProductProfile;
  launchStatus: OwnerLaunchStatus;
  topOwnerRisks: OwnerRiskSummary[];
  evidenceSummaryItems: EvidenceSummaryItem[];
  scannerProofSummary: OwnerScannerProofSummary;
  onPrimaryAction: () => void;
  onEditProfile: () => void;
  onRefreshBrief: () => void;
  onViewProof: () => void;
  onExportReport: () => void;
  onOpenAiOpportunities: () => void;
  onOpenWorkspaces: () => void;
  navigationSlot?: ReactNode | undefined;
  isExporting?: boolean;
  activeWorkspaceCount: number;
  totalWorkspaceCount: number;
}

export default function OwnerWorkspaceProductHero({
  product,
  launchStatus,
  topOwnerRisks,
  evidenceSummaryItems,
  scannerProofSummary,
  onPrimaryAction,
  onEditProfile,
  onRefreshBrief,
  onViewProof,
  onExportReport,
  onOpenAiOpportunities,
  onOpenWorkspaces,
  navigationSlot,
  isExporting,
  activeWorkspaceCount,
  totalWorkspaceCount,
}: OwnerWorkspaceProductHeroProps) {
  return (
    <Surface>
      <Stack spacing={2.5} sx={{ overflowWrap: 'anywhere' }}>
        <Box>
          <Typography color="text.secondary">{formatLabel(product.businessStage)}</Typography>
          <Typography variant="h2">{product.name}</Typography>
          {product.summary && (
            <Typography color="text.secondary" mt={1}>
              {product.summary}
            </Typography>
          )}
        </Box>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'repeat(2,minmax(0,1fr))' },
            gap: 3,
            py: 2,
            borderBlock: 1,
            borderColor: 'divider',
          }}
        >
          <Stack spacing={1.5}>
            <Typography variant="h4">Your next decision</Typography>
            <JourneyEntry product={product.id} summary />
          </Stack>
          <Stack spacing={1.25} alignItems="flex-start">
            <Typography
              variant="h4"
              color={
                launchStatus.label === 'Evidence needed' ? 'text.primary' : launchStatus.accent
              }
            >
              {launchStatus.headline}
            </Typography>
            <Typography>{launchStatus.reason}</Typography>
            <Typography variant="body2" color="text.secondary">
              {scannerProofSummary.completedChecks} of {scannerProofSummary.totalChecks} checks
              completed
              {scannerProofSummary.totalChecks > 0 &&
                scannerProofSummary.completedChecks === scannerProofSummary.totalChecks &&
                launchStatus.label !== 'Evidence needed' &&
                ' · Scan score: ' + launchStatus.score + '%'}
            </Typography>
            <Stack spacing={1}>
              {topOwnerRisks.slice(0, 3).length
                ? topOwnerRisks.slice(0, 3).map(risk => {
                    const category = ownerCategoryFromSignal(
                      risk.sourceTool,
                      risk.readinessArea,
                      risk.title
                    );
                    return (
                      <Box
                        key={risk.id}
                        sx={{
                          display: 'grid',
                          gridTemplateColumns: 'auto minmax(0, 1fr)',
                          gap: 1,
                          alignItems: 'flex-start',
                        }}
                      >
                        <Box
                          sx={{
                            width: 9,
                            height: 9,
                            borderRadius: '50%',
                            bgcolor: severityAccent(risk.severity),
                            mt: 0.65,
                          }}
                        />
                        <Box sx={{ minWidth: 0 }}>
                          <Typography variant="body2" sx={{ fontWeight: 900, lineHeight: 1.35 }}>
                            {risk.title}
                          </Typography>
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ display: 'block', mt: 0.25 }}
                          >
                            {ownerProofLine({
                              ...(risk.sourceTool ? { sourceTool: risk.sourceTool } : {}),
                              ...(risk.sourceRuleId ? { sourceRuleId: risk.sourceRuleId } : {}),
                              category,
                            })}
                          </Typography>
                        </Box>
                      </Box>
                    );
                  })
                : null}
            </Stack>
            <Stack direction="row" gap={1} flexWrap="wrap">
              <Button variant="outlined" onClick={onViewProof} endIcon={<ArrowForwardOutlined />}>
                Go to scanners
              </Button>
              <Button onClick={onPrimaryAction}>
                {topOwnerRisks.length ? 'Plan fixes' : 'Browse services'}
              </Button>
            </Stack>
          </Stack>
        </Box>
        <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.25} flexWrap="wrap">
          <Button variant="outlined" onClick={onOpenWorkspaces} endIcon={<ArrowForwardOutlined />}>
            Workspaces
            {totalWorkspaceCount
              ? ' · ' + activeWorkspaceCount + ' active of ' + totalWorkspaceCount
              : ''}
          </Button>
          <Button
            variant="outlined"
            onClick={onOpenAiOpportunities}
            endIcon={<ArrowForwardOutlined />}
          >
            AI opportunities
          </Button>
        </Stack>
        {navigationSlot}
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Button startIcon={<EditOutlined />} onClick={onEditProfile}>
            {demoCapabilities.profileEditing ? 'Edit profile' : 'Product profile'}
          </Button>
          {demoCapabilities.productAnalysis && (
            <Button startIcon={<AutoAwesomeOutlined />} onClick={onRefreshBrief}>
              Refresh brief
            </Button>
          )}
          <Button
            startIcon={<FileDownloadOutlined />}
            disabled={!!isExporting}
            onClick={onExportReport}
          >
            {isExporting ? 'Exporting...' : 'Export report'}
          </Button>
        </Stack>
        <details>
          <summary style={{ cursor: 'pointer' }}>Latest scan and evidence</summary>
          <Stack direction="row" flexWrap="wrap" gap={1}>
            <Button
              component={NextLink}
              href={`/products/${product.id}?tab=overview&view=decision`}
            >
              Launch decision
            </Button>
            <Button
              component={NextLink}
              href={`/products/${product.id}?tab=overview&view=progress`}
            >
              Progress and reports
            </Button>
          </Stack>
          <OwnerWorkspaceScannerProofAction summary={scannerProofSummary} />
          {evidenceSummaryItems.map(item => (
            <Typography key={item.label} my={1}>
              {item.label}: {item.value}
            </Typography>
          ))}
        </details>
      </Stack>
    </Surface>
  );
}
