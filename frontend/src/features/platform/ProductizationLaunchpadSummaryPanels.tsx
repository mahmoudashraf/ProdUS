'use client';

import NextLink from 'next/link';
import { useState } from 'react';
import { ArrowForwardOutlined, DeleteOutlineOutlined } from '@mui/icons-material';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from '@mui/material';
import { Surface, formatLabel } from './PlatformComponents';
import JourneyEntry from './journey/JourneyEntry';
import { productWorkspaceRoute } from './ownerWorkspaceModel';
import { PROJECT_START_PLAN_HREF } from './projectStartPlanLinks';
import type { ProductProfile } from './types';

export function LaunchpadHeroPanel({
  nextProduct,
  draftProduct,
  productCount,
  currentDraftTitle,
  draftServices,
  draftTalent,
  draftBusinessGoal,
  hasMeaningfulDraft,
  requirementCount,
  activeWorkspaceCount,
  workspaceCount,
  isDeletingDraft = false,
  onDeleteDraft,
  planCount,
}: {
  nextProduct?: ProductProfile | undefined;
  draftProduct?: ProductProfile | undefined;
  productCount: number;
  currentDraftTitle: string;
  draftServices: number;
  draftTalent: number;
  draftBusinessGoal?: string | undefined;
  hasMeaningfulDraft: boolean;
  requirementCount: number;
  activeWorkspaceCount: number;
  workspaceCount: number;
  isDeletingDraft?: boolean | undefined;
  onDeleteDraft?: (() => Promise<void> | void) | undefined;
  planCount?: number | undefined;
}) {
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const hasProducts = productCount > 0;
  const productToOpen = productCount === 1 ? nextProduct : undefined;
  const draftPlanHref = draftProduct ? `/products/${draftProduct.id}?tab=services&view=plan` : PROJECT_START_PLAN_HREF;
  const confirmDeleteDraft = async () => {
    if (!onDeleteDraft) return;
    await onDeleteDraft();
    setDeleteDialogOpen(false);
  };

  return (
    <Surface>
      <Stack spacing={2.5} sx={{minWidth:0, overflowWrap:'anywhere'}}>
        <Typography variant="h2">{productToOpen?.name || (hasProducts ? 'Which product needs attention?' : 'What are you working on?')}</Typography>
        {productToOpen && <Typography color="text.secondary">{formatLabel(productToOpen.businessStage)} · {productToOpen.summary || 'No brief yet'}</Typography>}
        {productToOpen && <JourneyEntry product={productToOpen.id} summary />}
        <Stack direction={{xs:'column',sm:'row'}} gap={1.5} flexWrap="wrap" alignItems={{sm:'center'}}>
          {!hasProducts && <JourneyEntry summary />}
          {hasProducts && <Button component={NextLink} variant={productToOpen ? 'outlined':'contained'} endIcon={<ArrowForwardOutlined />}
            href={productToOpen ? productWorkspaceRoute(productToOpen.id) : '/dashboard?focus=products'} sx={{minHeight:44}}>
            {productToOpen ? 'Open product' : 'Choose product'}
          </Button>}
          <Button component={NextLink} variant="outlined" href="/products/new" sx={{minHeight:44}}>
            {hasProducts ? 'Create product' : 'I have a product'}
          </Button>
        </Stack>
        {hasMeaningfulDraft && <Stack spacing={1} sx={{borderTop:1,borderColor:'divider',pt:2}}>
          <Typography variant="h5">{currentDraftTitle}</Typography>
          {draftBusinessGoal && <Typography>{draftBusinessGoal}</Typography>}
          <Typography variant="body2">{draftServices} services · {draftTalent} people or teams</Typography>
          <Stack direction="row" gap={1} flexWrap="wrap">
            <Button component={NextLink} href={draftPlanHref}>Review draft plan</Button>
            {onDeleteDraft && <Button color="error" disabled={isDeletingDraft} onClick={() => setDeleteDialogOpen(true)} startIcon={<DeleteOutlineOutlined />}>Delete draft</Button>}
          </Stack>
        </Stack>}
        {hasProducts && <Stack spacing={1.5} sx={{borderTop:1,borderColor:'divider',pt:2}}>
          <JourneyEntry />
          <Stack direction="row" gap={1.5} alignItems="center" flexWrap="wrap">
            <Typography variant="body2" color="text.secondary">{productCount} product{productCount === 1 ? '' : 's'} · {requirementCount} brief{requirementCount === 1 ? '' : 's'} · {planCount || 'No'} saved plan{planCount === 1 ? '' : 's'}</Typography>
            {workspaceCount > 0 && <Button component={NextLink} href="/dashboard?focus=workspaces">{activeWorkspaceCount} active workspaces of {workspaceCount}</Button>}
          </Stack>
        </Stack>}
      </Stack>
      <Dialog
        open={deleteDialogOpen}
        onClose={() => setDeleteDialogOpen(false)}
        fullWidth
        maxWidth="sm"
        BackdropProps={{ sx: { backgroundColor: 'rgba(15, 23, 42, 0.42)', backdropFilter: 'blur(2px)' } }}
        PaperProps={{
          sx: {
            bgcolor: '#ffffff',
            backgroundImage: 'none',
            borderRadius: 3,
            boxShadow: '0 28px 90px rgba(15, 23, 42, 0.28)',
          },
        }}
      >
        <DialogTitle sx={{ fontWeight: 950 }}>Delete draft plan?</DialogTitle>
        <DialogContent>
          <Typography color="text.secondary" sx={{ lineHeight: 1.7 }}>
            This removes the selected services, teams, and product link from the current draft plan. Your product profile, scans, findings, and existing workspaces stay unchanged.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDeleteDialogOpen(false)} disabled={isDeletingDraft}>
            Keep draft
          </Button>
          <Button variant="contained" color="error" onClick={confirmDeleteDraft} disabled={isDeletingDraft}>
            {isDeletingDraft ? 'Deleting...' : 'Delete draft'}
          </Button>
        </DialogActions>
      </Dialog>
    </Surface>
  );
}
