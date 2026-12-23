'use client';
import { demoCapabilities } from '@/config/demoCapabilities';


import { ChevronRightOutlined, KeyboardBackspaceOutlined } from '@mui/icons-material';
import { Box, Button, Stack, Typography } from '@mui/material';

import {
  OwnerWorkspaceJourneyNav,
  WorkspaceBreadcrumbs,
  type JourneyStepItem,
} from './OwnerWorkspaceJourneyNav';
import { WorkspaceTab, workspaceTabs } from './ownerWorkspaceModel';
import { Surface, appleColors } from './PlatformComponents';

const primaryProductTabs = workspaceTabs;

export default function OwnerWorkspaceNavigationPanel({
  currentAreaLabel,
  currentDetailLabel,
  currentJourneyValue,
  currentJourneyItems,
  productName,
  showProductAreaNavigation = true,
  workspaceDetailOpen,
  workspaceTab,
  onAreaChange,
  onAreaHub,
  onDetailChange,
}: {
  currentAreaLabel: string;
  currentDetailLabel: string;
  currentJourneyValue?: string;
  currentJourneyItems: JourneyStepItem<string>[];
  productName?: string | undefined;
  showProductAreaNavigation?: boolean | undefined;
  workspaceDetailOpen: boolean;
  workspaceTab: WorkspaceTab;
  onAreaChange: (tab: WorkspaceTab) => void;
  onAreaHub: (tab: WorkspaceTab) => void;
  onDetailChange: (value: string) => void;
}) {
  const isReview = workspaceTab==='findings' && workspaceDetailOpen && currentJourneyValue === 'review';
  const isOverviewHome = workspaceTab === 'overview' && !workspaceDetailOpen;
  const isAiAreaHome = workspaceTab === 'ai' && !workspaceDetailOpen;
  const hasCustomAreaHub = (workspaceTab === 'share' && !demoCapabilities.publicLinks) ||
    (workspaceTab === 'findings' || workspaceTab === 'workspaces') && !workspaceDetailOpen;
  const visibleJourneyItems = isAiAreaHome
      ? currentJourneyItems.filter(item => item.value !== 'refresh-review' && (demoCapabilities.opportunityRefresh || item.value !== 'refresh'))
      : currentJourneyItems;
  const breadcrumbItems = [
    { label: 'Product Details', onClick: () => onAreaChange('overview') },
    ...(workspaceTab === 'overview'
      ? []
      : [{ label: currentAreaLabel, onClick: () => onAreaHub(workspaceTab) }]),
    { label: currentDetailLabel },
  ];

  return (
    <>
      {!showProductAreaNavigation && !workspaceDetailOpen && !isOverviewHome && workspaceTab !== 'workspaces' &&
        <Button startIcon={<KeyboardBackspaceOutlined />} onClick={() => onAreaChange('overview')} sx={{alignSelf:'flex-start'}}>Product Details</Button>}
      {showProductAreaNavigation && (
        <ProductAreaNavigation workspaceTab={workspaceTab} onAreaChange={onAreaChange} />
      )}

      {productName && workspaceTab !== 'workspaces' &&
        (isReview ? (
          <Stack component="nav" direction="row" gap={1} flexWrap="wrap" aria-label="Review navigation">
            <Button startIcon={<KeyboardBackspaceOutlined />} onClick={()=>onAreaChange('overview')}>Product Details</Button>
            <Button onClick={()=>onAreaHub('findings')}>All scanners</Button>
          </Stack>
        ) : workspaceDetailOpen ? (
          <WorkspaceBreadcrumbs items={breadcrumbItems} />
        ) : !isOverviewHome && !hasCustomAreaHub ? (
          <OwnerWorkspaceJourneyNav
            label={`${currentAreaLabel} home`}
            value={null}
            items={visibleJourneyItems}
            onChange={onDetailChange}
          />
        ) : null)}
    </>
  );
}

export function ProductAreaNavigation({
  label = 'Product navigation',
  variant = 'surface',
  workspaceTab,
  onAreaChange,
}: {
  label?: string | undefined;
  variant?: 'surface' | 'inline' | undefined;
  workspaceTab: WorkspaceTab;
  onAreaChange: (tab: WorkspaceTab) => void;
}) {
  const content = (
    <Stack component="details" spacing={0.75}>
      <Typography component="summary" sx={{cursor:'pointer',display:'list-item',py:1,fontWeight:600}}>
        {label}
      </Typography>
      <Box
        aria-label="Product area navigation"
        component="nav"
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: 'repeat(2, minmax(0, 1fr))',
            sm: 'repeat(3, minmax(0, 1fr))',
            lg: `repeat(${primaryProductTabs.length - 1}, minmax(0, 1fr))`,
          },
          gap: 0.75,
          minWidth: 0,
        }}
      >
        {primaryProductTabs.filter(tab => tab.value !== workspaceTab).map(tab => {
          const isProductHome = tab.value === 'overview';
          const showBackIcon = isProductHome && workspaceTab !== 'overview';
          return (
            <Button
              key={tab.value}
              data-testid={`owner-workspace-area-${tab.value}`}
              variant="outlined"
              onClick={() => onAreaChange(tab.value)}
              startIcon={showBackIcon ? <KeyboardBackspaceOutlined /> : undefined}
              endIcon={!showBackIcon ? <ChevronRightOutlined /> : undefined}
              sx={{
                minHeight: 44,
                justifyContent: 'space-between',
                borderRadius: 1,
                px: 1,
                color: appleColors.muted,
                bgcolor: '#fff',
                borderColor: appleColors.line,
                fontWeight: 850,
                textTransform: 'none',
                whiteSpace: 'normal',
                textAlign: 'left',
                '& .MuiButton-startIcon': { mr: 0.5 },
                '& .MuiButton-endIcon': { ml: 0.5 },
                '&:hover': {
                  bgcolor: '#fbfdff',
                  borderColor: appleColors.blue,
                },
              }}
            >
              {tab.label}
            </Button>
          );
        })}
      </Box>
    </Stack>
  );

  if (variant === 'inline') {
    return (
      <Box
        sx={{
          mt: 1.5,
          pt: 1.25,
          borderTop: '1px solid',
          borderColor: appleColors.line,
          display: { xs: 'block', lg: 'none' },
          minWidth: 0,
        }}
      >
        {content}
      </Box>
    );
  }

  return (
    <Surface
      sx={{
        p: { xs: 1, md: 1 },
        boxShadow: 'none',
        display: { xs: 'block', lg: 'none' },
        zIndex: 2,
        overflow: 'hidden',
      }}
    >
      {content}
    </Surface>
  );
}
