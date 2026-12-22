'use client';
import { demoCapabilities } from '@/config/demoCapabilities';


import {
  AutoAwesomeOutlined,
  CheckCircleOutlineOutlined,
  CloudDoneOutlined,
  ArrowForwardOutlined,
  PsychologyOutlined,
  RuleOutlined,
} from '@mui/icons-material';
import { Box, Button, Stack, Typography } from '@mui/material';
import { PastelChip, Surface, appleColors, formatLabel } from './PlatformComponents';
import {
  aiOpportunityResultStatusLabel,
  collectAiServiceRecommendations,
  hasLiveAiOpportunityResult,
  ownerFacingAiText,
  selectableNextSteps,
  selectableScannerFocus,
} from './ownerProductAiOpportunityModel';
import type { ReactNode } from 'react';
import type {
  AiAssistedProductAnalysisResponse,
  ProductAiOpportunityContextResponse,
  ProductProfile,
} from './types';

interface OwnerProductAiOpportunityHomeProps {
  context: ProductAiOpportunityContextResponse | undefined;
  latestAnalysis: AiAssistedProductAnalysisResponse | null;
  onRefresh: () => void;
  onReviewResult: () => void;
  onViewDetails: () => void;
  product: ProductProfile;
  selectedItemCount: number;
}

const dateLabel = (value?: string) => {
  if (!value) return 'Not accepted yet';
  return new Intl.DateTimeFormat('en', {
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    month: 'short',
  }).format(new Date(value));
};

const listOrFallback = (items: string[] | undefined, fallback: string) =>
  items && items.length ? items : [fallback];

const shortChipLabel = (item: string) =>
  item.length > 44 ? `${item.slice(0, 41).trim()}...` : item;

export default function OwnerProductAiOpportunityHome({
  context,
  latestAnalysis,
  onRefresh,
  onReviewResult,
  onViewDetails,
  product,
  selectedItemCount,
}: OwnerProductAiOpportunityHomeProps) {
  const acceptedUseCases = context?.aiOpportunityReport?.useCases ?? [];
  const acceptedServices = context?.recommendedServiceModules ?? [];
  const acceptedScannerFocus = context?.scannerFocusAreas ?? [];
  const acceptedNextSteps = context?.suggestedNextSteps ?? [];
  const hasContext = !!context?.hasAcceptedContext;
  const newUseCases = latestAnalysis?.aiOpportunityReport?.useCases ?? [];
  const newServices = latestAnalysis ? collectAiServiceRecommendations(latestAnalysis) : [];
  const newScannerFocus = latestAnalysis ? selectableScannerFocus(latestAnalysis) : [];
  const newNextSteps = latestAnalysis ? selectableNextSteps(latestAnalysis) : [];
  const latestLive = hasLiveAiOpportunityResult(latestAnalysis);
  const latestLoomAiOverview = latestAnalysis?.loomaiIntegrationOverview?.live
    ? latestAnalysis.loomaiIntegrationOverview
    : undefined;
  const activeLoomAiOverview = latestLoomAiOverview || context?.loomaiIntegrationOverview;
  const activeLoomAiUseCases = latestAnalysis?.aiOpportunityReport?.live
    ? (latestAnalysis.aiOpportunityReport.useCases ?? [])
    : acceptedUseCases;
  const loomAiCapabilities = activeLoomAiOverview?.capabilities?.length
    ? activeLoomAiOverview.capabilities
    : (activeLoomAiUseCases
        .map(useCase => useCase.loomaiCapability || useCase.loomaiCapabilityCode)
        .filter(Boolean) as string[]);
  const loomAiDecisions = activeLoomAiOverview?.ownerDecisions?.length
    ? activeLoomAiOverview.ownerDecisions
    : latestLoomAiOverview
      ? newNextSteps
      : acceptedNextSteps;
  const loomAiStateLabel = latestLoomAiOverview ? 'New AI result' : hasContext ? 'Saved with opportunities' : 'Needs analysis';
  const loomAiOwnerSummary =
    ownerFacingAiText(activeLoomAiOverview?.recommendedStartingPoint) ||
    ownerFacingAiText(activeLoomAiOverview?.summary);
  const detailItemCount = acceptedServices.length + acceptedScannerFocus.length + acceptedNextSteps.length;

  return (
    <Stack spacing={2}>
      <Surface sx={{ background: 'linear-gradient(135deg, #ffffff 0%, #f6fbff 100%)' }}>
        <Stack
          direction={{ xs: 'column', lg: 'row' }}
          spacing={2}
          justifyContent="space-between"
          alignItems={{ lg: 'flex-start' }}
        >
          <Stack spacing={1.75} sx={{ minWidth: 0 }}>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <PsychologyOutlined sx={{ color: appleColors.purple }} />
              <Typography variant="h3">AI opportunities</Typography>
              <PastelChip
                label={hasContext ? 'Accepted context' : 'Needs first acceptance'}
                accent={hasContext ? appleColors.green : appleColors.amber}
                bg={hasContext ? '#e7f8ee' : '#fff4dc'}
              />
            </Stack>
            <Typography color="text.secondary" sx={{ maxWidth: 860, lineHeight: 1.65 }}>
              {hasContext
                ? context?.aiCreationSummary ||
                  context?.aiOpportunityReport?.summary ||
                  product.aiCreationSummary ||
                  'These are the AI opportunities currently saved for this product.'
                : 'No opportunities have been saved for this product yet.'}
            </Typography>
          </Stack>
          <Stack
            direction={{ xs: 'column', sm: 'row', lg: 'column' }}
            spacing={1}
            sx={{ minWidth: { lg: 220 } }}
          >
            {demoCapabilities.opportunityRefresh && <Button
              variant="contained"
              startIcon={<AutoAwesomeOutlined />}
              onClick={onRefresh}
              sx={{ minHeight: 44, whiteSpace: 'normal' }}
            >
              Refresh analysis
            </Button>}
            <Button
              variant="outlined"
              endIcon={<ArrowForwardOutlined />}
              onClick={onViewDetails}
              sx={{ minHeight: 44, whiteSpace: 'normal' }}
            >
              Opportunity details
            </Button>
          </Stack>
        </Stack>
        <Box sx={{ mt: 1.75 }}>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: '1fr',
                sm: 'repeat(2, minmax(0, 1fr))',
                lg: 'repeat(4, minmax(0, 1fr))',
              },
              gap: 1,
            }}
          >
            <HomeMetric
              icon={<AutoAwesomeOutlined />}
              label="Accepted opportunities"
              value={acceptedUseCases.length}
              detail={hasContext ? 'Saved to this product' : 'Waiting for owner approval'}
              accent={appleColors.purple}
            />
            <HomeMetric
              icon={<CheckCircleOutlineOutlined />}
              label="Services shaped"
              value={acceptedServices.length}
              detail="Saved service ideas"
              accent={appleColors.green}
            />
            <HomeMetric
              icon={<RuleOutlined />}
              label="Checks to watch"
              value={acceptedScannerFocus.length}
              detail="Launch checks to watch"
              accent={appleColors.amber}
            />
            <HomeMetric
              icon={<CloudDoneOutlined />}
              label="AI files used"
              value={context?.aiSourceAttachmentCount ?? product.aiSourceAttachmentCount ?? 0}
              detail={dateLabel(context?.ownerApprovedAt)}
              accent={appleColors.cyan}
            />
          </Box>
        </Box>
      </Surface>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', xl: 'minmax(0, 1.15fr) minmax(320px, 0.85fr)' },
          gap: 2,
        }}
      >
        <Surface>
          <Stack spacing={1.5}>
            <SectionHeading
              title="Current accepted opportunities"
              subtitle={
                hasContext
                  ? 'What this product is already using from AI analysis.'
                  : 'Nothing accepted yet.'
              }
            />
            {hasContext && acceptedUseCases.length ? (
              <Box sx={{ display: 'grid', gap: 1 }}>
                {acceptedUseCases.slice(0, 3).map((useCase, index) => (
                  <HomeListItem
                    key={`${useCase.title || 'opportunity'}-${index}`}
                    title={useCase.title || `Opportunity ${index + 1}`}
                    detail={
                      useCase.userValue ||
                      useCase.businessValue ||
                      useCase.workflow ||
                      'Saved product-specific AI opportunity.'
                    }
                    meta={[
                      useCase.priority ? formatLabel(useCase.priority) : 'Saved',
                      useCase.loomaiCapability || useCase.loomaiCapabilityCode || '',
                    ].filter(Boolean)}
                  />
                ))}
              </Box>
            ) : (
              <Box
                sx={{
                  p: 1.5,
                  border: '1px dashed',
                  borderColor: appleColors.line,
                  borderRadius: 1,
                  bgcolor: '#f8fafc',
                }}
              >
                <Typography color="text.secondary" sx={{ lineHeight: 1.6 }}>
                  After the owner accepts an AI opportunity result, the saved opportunities will
                  appear here.
                </Typography>
              </Box>
            )}
            {acceptedUseCases.length > 3 && (
              <Button
                variant="text"
                endIcon={<ArrowForwardOutlined />}
                onClick={onViewDetails}
                sx={{ alignSelf: 'flex-start', minHeight: 36 }}
              >
                Review all opportunities
              </Button>
            )}
          </Stack>
        </Surface>

        <Surface>
          <Stack spacing={1.5}>
            <Box>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Typography variant="h4">LoomAI fit</Typography>
                <PastelChip
                  label={loomAiStateLabel}
                  accent={latestLoomAiOverview ? appleColors.green : hasContext ? appleColors.cyan : appleColors.amber}
                  bg={latestLoomAiOverview ? '#e7f8ee' : hasContext ? '#e4f9fd' : '#fff4dc'}
                />
              </Stack>
              <Typography color="text.secondary" sx={{ mt: 0.5, lineHeight: 1.55 }}>
                {loomAiOwnerSummary ||
                  (hasContext
                    ? 'Saved LoomAI fit needs a fresh analysis to replace an older provider diagnostic.'
                    : 'Recommended fit, decisions, and delivery path will appear inside the AI opportunities result.')}
              </Typography>
            </Box>
            <CompactList
              title="Capabilities"
              items={listOrFallback(loomAiCapabilities.slice(0, 3), 'No accepted LoomAI capabilities yet.')}
            />
            <CompactList
              title="Owner decisions"
              items={listOrFallback(
                loomAiDecisions.slice(0, 3),
                'Accept an analysis result to see the owner decisions.'
              )}
            />
            <Button
              variant="text"
              endIcon={<ArrowForwardOutlined />}
              onClick={onViewDetails}
              sx={{ alignSelf: 'flex-start', minHeight: 36 }}
            >
              See fit details
            </Button>
          </Stack>
        </Surface>
      </Box>

      {latestAnalysis ? (
        <Surface
          sx={{
            borderColor: latestLive ? `${appleColors.purple}55` : `${appleColors.red}55`,
            background: latestLive ? '#fbfaff' : '#fff8f9',
          }}
        >
          <Stack spacing={1.25}>
            <SectionHeading
              title={latestLive ? 'New AI result waiting' : 'Latest AI result failed'}
              subtitle={
                latestLive
                  ? 'Open refresh analysis to review and accept only the items that should update this product.'
                  : 'Open refresh analysis to see the failed AI result and rerun with clearer context.'
              }
            />
            <PastelChip
              label={aiOpportunityResultStatusLabel(latestAnalysis)}
              accent={latestLive ? appleColors.green : appleColors.red}
              bg={latestLive ? '#e7f8ee' : '#ffecef'}
            />
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: 'repeat(4, minmax(0, 1fr))' },
                gap: 1,
              }}
            >
              <HomeMetric
                icon={<AutoAwesomeOutlined />}
                label="New opportunities"
                value={newUseCases.length}
                detail="Found in latest refresh"
                accent={appleColors.purple}
              />
              <HomeMetric
                icon={<CheckCircleOutlineOutlined />}
                label="New services"
                value={newServices.length}
                detail="Suggested services"
                accent={appleColors.green}
              />
              <HomeMetric
                icon={<RuleOutlined />}
                label="New checks"
                value={newScannerFocus.length}
                detail={`${newNextSteps.length} next steps`}
                accent={appleColors.amber}
              />
              <HomeMetric
                icon={<CloudDoneOutlined />}
                label="Selected to save"
                value={selectedItemCount}
                detail="Owner-approved changes"
                accent={appleColors.cyan}
              />
            </Box>
            <Button
              variant="outlined"
              endIcon={<ArrowForwardOutlined />}
              onClick={onReviewResult}
              sx={{ alignSelf: 'flex-start', minHeight: 40 }}
            >
              Review AI result
            </Button>
          </Stack>
        </Surface>
      ) : (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
            gap: 2,
          }}
        >
          <ActionRouteCard
            accent={appleColors.cyan}
            detail={`${detailItemCount} saved item${detailItemCount === 1 ? '' : 's'} across services, checks, and owner steps can be reviewed without crowding this home.`}
            label="Review saved details"
            onClick={onViewDetails}
          />
          {demoCapabilities.opportunityRefresh && <ActionRouteCard
            accent={appleColors.purple}
            detail="Rerun AI when the product direction, customer proof, repo, or pitch changes."
            label="Refresh analysis"
            onClick={onRefresh}
          />}
        </Box>
      )}
    </Stack>
  );
}

function HomeMetric({
  accent,
  detail,
  icon,
  label,
  value,
}: {
  accent: string;
  detail: string;
  icon: ReactNode;
  label: string;
  value: number;
}) {
  return (
    <Box
      sx={{
        p: 1.4,
        border: '1px solid',
        borderColor: `${accent}2f`,
        borderRadius: 1,
        bgcolor: '#fff',
        minHeight: 112,
      }}
    >
      <Stack spacing={1}>
        <Stack direction="row" spacing={1} alignItems="center">
          <Box sx={{ color: accent, display: 'grid', placeItems: 'center' }}>{icon}</Box>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 900 }}>
            {label}
          </Typography>
        </Stack>
        <Typography variant="h3" sx={{ color: accent }}>
          {value}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {detail}
        </Typography>
      </Stack>
    </Box>
  );
}

function SectionHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <Box>
      <Typography variant="h4">{title}</Typography>
      <Typography color="text.secondary" sx={{ mt: 0.5, lineHeight: 1.55 }}>
        {subtitle}
      </Typography>
    </Box>
  );
}

function HomeListItem({ detail, meta, title }: { detail: string; meta: string[]; title: string }) {
  return (
    <Box
      sx={{
        p: 1.35,
        border: '1px solid',
        borderColor: appleColors.line,
        borderRadius: 1,
        bgcolor: '#fff',
        minWidth: 0,
      }}
    >
      <Stack spacing={0.75} sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 950, overflowWrap: 'anywhere' }}>
          {title}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.5 }}>
          {detail}
        </Typography>
        {meta.length > 0 && (
          <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ minWidth: 0 }}>
            {meta.map(item => (
              <PastelChip
                key={item}
                label={shortChipLabel(item)}
                accent={appleColors.purple}
                bg="#f1efff"
              />
            ))}
          </Stack>
        )}
      </Stack>
    </Box>
  );
}

function CompactList({ items, title }: { items: string[]; title: string }) {
  return (
    <Stack spacing={0.75}>
      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 900 }}>
        {title}
      </Typography>
      <Box component="ul" sx={{ m: 0, pl: 2.2 }}>
        {items.slice(0, 4).map((item, index) => (
          <Typography
            key={`${item}-${index}`}
            component="li"
            variant="body2"
            sx={{ mb: 0.65, lineHeight: 1.5 }}
          >
            {item}
          </Typography>
        ))}
      </Box>
    </Stack>
  );
}

function ActionRouteCard({
  accent,
  detail,
  label,
  onClick,
}: {
  accent: string;
  detail: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      variant="outlined"
      onClick={onClick}
      sx={{
        justifyContent: 'space-between',
        alignItems: 'stretch',
        textAlign: 'left',
        whiteSpace: 'normal',
        minHeight: 112,
        borderRadius: 1,
        borderColor: `${accent}45`,
        bgcolor: '#fff',
        color: appleColors.ink,
        p: 1.5,
        '&:hover': {
          borderColor: accent,
          bgcolor: `${accent}08`,
        },
      }}
    >
      <Stack spacing={0.65} sx={{ minWidth: 0, flex: 1 }}>
        <Typography variant="body2" sx={{ fontWeight: 950 }}>
          {label}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.45 }}>
          {detail}
        </Typography>
      </Stack>
      <ArrowForwardOutlined sx={{ color: accent, flexShrink: 0, ml: 1 }} />
    </Button>
  );
}
