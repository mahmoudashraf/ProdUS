'use client';
import {
  EditOutlined,
  ShareOutlined,
  FileDownloadOutlined,
  AutoAwesomeOutlined,
} from '@mui/icons-material';
import { Box, Button, Stack, Typography } from '@mui/material';
import NextLink from 'next/link';
import type { ReactNode } from 'react';

import { demoCapabilities } from '@/config/demoCapabilities';

import { severityAccent } from './ownerFindingPresentation';
import {
  productWorkspaceRoute,
  ownerCategoryFromSignal,
  ownerProofLine,
  type OwnerLaunchStatus,
} from './ownerWorkspaceModel';
import OwnerWorkspaceScannerProofAction, {
  type OwnerScannerProofSummary,
} from './OwnerWorkspaceScannerProofAction';
import { Surface, formatLabel } from './PlatformComponents';
import ProductReviewPaths from './ProductReviewPaths';
import ProductWorkLinks from './ProductWorkLinks';
import ProductDecision from './technical/ProductDecision';
import ProductOverview from './technical/ProductOverview';
import { blocker } from './technical/reviews';
import { nextNote } from './technical/reviewNotes';
import { LaunchLink } from './technical/PlanPriority';
import { useReviewNotes } from './technical/useReviewNotes';
import type { ProductProfile, ProjectWorkspace } from './types';

type EvidenceSummaryItem = {
  label: string;
  value: string;
  accent: string;
};

type OwnerRiskSummary = {
  id: string;
  title: string;
  severity?: string | undefined;
  businessRisk?: string | undefined;
  readinessArea?: string | undefined;
  sourceTool?: string | undefined;
  sourceRuleId?: string | null | undefined;
};

type OwnerWorkspaceProductHeroProps = {
  focusWorkspace: ProjectWorkspace | undefined;
  reviewEnabled: boolean;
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
};

export default function OwnerWorkspaceProductHero({
  reviewEnabled,
  focusWorkspace,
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
  const { j, notes, error, reload, partial } = useReviewNotes(product.id, reviewEnabled);
  const work = !j?.closed ? nextNote(notes) : undefined;
  const guard = !!(
    launchStatus.blockerCount ||
    scannerProofSummary.active ||
    scannerProofSummary.unavailable ||
    scannerProofSummary.review?.incomplete ||
    scannerProofSummary.loading ||
    (scannerProofSummary.firstBlocker?.productProfileId === product.id &&
      blocker(scannerProofSummary.firstBlocker)) ||
    scannerProofSummary.currentRisks?.some(r => r.productProfileId === product.id && blocker(r))
  );
  const decision = (
    <ProductDecision
      work={guard ? undefined : work}
      productId={product.id}
      proof={scannerProofSummary}
      launch={launchStatus}
      plan={onPrimaryAction}
      risks={topOwnerRisks}
    />
  );
  return (
    <Surface>
      <Stack spacing={2.5} sx={{ overflowWrap: 'anywhere' }}>
        {j ? (
          <ProductOverview
            key={product.id}
            product={product}
            j={j}
            notes={notes}
            reload={reload}
            guard={guard}
            plan={onPrimaryAction}
            partial={partial}
            fallback={decision}
            reviewEnabled={reviewEnabled}
            launch={
              launchStatus.label === 'Evidence needed'
                ? 'Launch readiness not confirmed'
                : launchStatus.headline
            }
          />
        ) : (
          <>
            <Box>
              <Typography color="text.secondary">{formatLabel(product.businessStage)}</Typography>
              <Typography
                component="h1"
                variant="h2"
                sx={{ fontSize: { xs: 26, sm: 34 }, mt: 0.75 }}
              >
                {product.name}
              </Typography>
              {product.summary && (
                <Typography color="text.secondary" mt={1}>
                  {product.summary}
                </Typography>
              )}
            </Box>
            {decision}
          </>
        )}
        {error && <Button onClick={() => void reload()}>Reload saved work</Button>}
        <LaunchLink j={j} from="product" />
        <ProductReviewPaths
          productId={product.id}
          enabled={reviewEnabled}
          secondary={
            !!(
              work ||
              notes.length ||
              scannerProofSummary.review ||
              scannerProofSummary.openFindings ||
              launchStatus.blockerCount ||
              scannerProofSummary.active ||
              scannerProofSummary.unavailable
            )
          }
          onViewProof={onViewProof}
        />
        <ProductWorkLinks
          {...{
            product,
            focusWorkspace,
            activeWorkspaceCount,
            totalWorkspaceCount,
            onOpenWorkspaces,
            onOpenAiOpportunities,
          }}
        />
        {navigationSlot}
        {topOwnerRisks.length > 0 && (
          <details>
            <summary style={{ cursor: 'pointer' }}>Top risks and sources</summary>
            <Stack spacing={1} mt={1.5}>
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
          </details>
        )}
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Button
            component={NextLink}
            startIcon={<ShareOutlined />}
            href={productWorkspaceRoute(product.id, 'share')}
          >
            Sharing and reports
          </Button>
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
            {isExporting ? 'Exporting...' : 'Export evidence'}
          </Button>
        </Stack>
        <details>
          <summary style={{ cursor: 'pointer' }}>Latest scan and evidence</summary>
          <Stack direction="row" flexWrap="wrap" gap={1}>
            <Button
              component={NextLink}
              href={`/products/${product.id}?tab=overview&view=decision`}
            >
              Launch assessment
            </Button>
            <Button
              component={NextLink}
              href={`/products/${product.id}?tab=overview&view=progress`}
            >
              Progress and reports
            </Button>
          </Stack>
          <OwnerWorkspaceScannerProofAction summary={scannerProofSummary} />
          {evidenceSummaryItems
            .filter(item => item.label !== 'Overall coverage')
            .map(item => (
              <Typography key={item.label} my={1}>
                {item.label}: {item.value}
              </Typography>
            ))}
        </details>
      </Stack>
    </Surface>
  );
}
