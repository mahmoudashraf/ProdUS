'use client';

import NextLink from 'next/link';
import { ArrowForwardOutlined } from '@mui/icons-material';
import { Box, Button, Stack, Typography } from '@mui/material';
import {
  DotLabel,
  EmptyState,
  PastelChip,
  SectionTitle,
  StatusChip,
  Surface,
  appleColors,
  formatLabel,
} from './PlatformComponents';
import type { PackageInstance, ProductProfile, ProjectWorkspace } from './types';

export function LaunchpadProductsPanel({
  productList,
  packageList,
}: {
  productList: ProductProfile[];
  packageList: PackageInstance[];
}) {
  return (
    <Surface>
      <SectionTitle title="Products In Motion" action={<Button component={NextLink} href="/products" variant="text" endIcon={<ArrowForwardOutlined />}>View all</Button>} />
      {productList.length ? (
        <Stack spacing={0}>
          {productList.slice(0, 5).map((product, index) => {
            const plan = packageList.find((item) => item.productProfile?.id === product.id);
            return (
              <Box
                key={product.id}
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'minmax(0,1.3fr) 1fr auto' },
                  gap: 2,
                  alignItems: 'center',
                  py: 2,
                  borderTop: index === 0 ? 0 : '1px solid',
                  borderColor: 'divider',
                }}
              >
                <Box>
                  <Typography variant="h4">{product.name}</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.4, lineHeight: 1.55 }}>
                    {product.summary || 'No product summary yet.'}
                  </Typography>
                </Box>
                <Stack spacing={0.75}>
                  <DotLabel label={formatLabel(product.businessStage)} color={appleColors.purple} />
                  <Typography variant="body2" color="text.secondary">{plan?.name || 'No service plan yet'}</Typography>
                </Stack>
                <Button component={NextLink} href={`/products/${product.id}`} variant="outlined" endIcon={<ArrowForwardOutlined />} sx={{ minHeight: 40 }}>
                  Open
                </Button>
              </Box>
            );
          })}
        </Stack>
      ) : (
        <EmptyState label="Create your first product profile to start planning." />
      )}
    </Surface>
  );
}

export function LaunchpadActiveWorkspacesPanel({
  activeWorkspaces,
}: {
  activeWorkspaces: ProjectWorkspace[];
}) {
  return (
    <Surface>
      <SectionTitle title="Active Workspaces" action={<PastelChip label={`${activeWorkspaces.length} active`} accent={appleColors.green} bg="#e7f8ee" />} />
      {activeWorkspaces.length ? (
        <Stack spacing={1.4}>
          {activeWorkspaces.map((workspace) => (
            <Box key={workspace.id} sx={{ pb: 1.4, borderBottom: '1px solid', borderColor: 'divider' }}>
              <Typography sx={{ fontWeight: 900 }}>{workspace.name}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.4 }}>
                {workspace.packageInstance?.productProfile?.name || workspace.packageInstance?.name || 'Product workspace'}
              </Typography>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1 }}>
                <StatusChip label={workspace.status} />
                {workspace.packageInstance?.productProfile?.id && <Button component={NextLink}
                  href={'/products/'+workspace.packageInstance.productProfile.id+'?tab=workspaces&workspace='+workspace.id}>Open workspace</Button>}
              </Stack>
            </Box>
          ))}
          {activeWorkspaces.some(w => !w.packageInstance?.productProfile?.id) &&
            <Button component={NextLink} href="/workspaces">View unlinked workspaces</Button>}
        </Stack>
      ) : (
        <Typography color="text.secondary" sx={{ lineHeight: 1.7 }}>
          Open a product to start a workspace or view finished work.
        </Typography>
      )}
    </Surface>
  );
}
