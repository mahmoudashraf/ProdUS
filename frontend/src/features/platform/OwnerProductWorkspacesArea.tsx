'use client';

import { Alert, Box, Button, LinearProgress, Stack, TextField, Typography } from '@mui/material';
import { IconPlus } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';

import useAuth from '@/hooks/useAuth';
import { UserRole } from '@/types/auth';

import { postJson } from './api';
import OwnerProductDeliveryWorkspace from './OwnerProductDeliveryWorkspace';
import type { WorkspaceTab } from './ownerWorkspaceModel';
import { errorMessageFromUnknown } from './platformTheme';
import { ReviewPage, Focus } from './technical/ReviewLayout';
import type { ProductProfile, ProjectWorkspace } from './types';
import WorkspaceScope from './WorkspaceScope';

export default function OwnerProductWorkspacesArea({
  isLoading,
  retry,
  selectedProduct: product,
  workspaceTab,
  workspaces,
}: {
  isLoading?: boolean;
  retry: (() => void) | undefined;
  selectedProduct?: ProductProfile | undefined;
  workspaceTab: WorkspaceTab;
  workspaces: ProjectWorkspace[];
}) {
  const params = useSearchParams();
  const { hasRole } = useAuth();
  if (workspaceTab !== 'workspaces' || !product) return null;
  const current = params?.get('workspace');
  const root = '/products/' + encodeURIComponent(product.id);
  const list = root + '?tab=workspaces';
  const create = list + '&create=workspace';
  const canCreate = hasRole([UserRole.ADMIN, UserRole.PRODUCT_OWNER]);
  const workspace = workspaces.find(
    item => item.id === current && item.packageInstance?.productProfile?.id === product.id
  );
  if (!retry && !isLoading) {
    if (workspace)
      return (
        <OwnerProductDeliveryWorkspace
          key={workspace.id}
          listHref={list}
          product={product}
          workspace={workspace}
        />
      );
    if (!current && canCreate && params?.get('create') === 'workspace')
      return <Create key={product.id} product={product} list={list} />;
  }
  return (
    <ReviewPage
      title="Workspaces"
      back={current ? 'Workspaces' : 'Product Details'}
      parent={current ? list : root}
      action={
        canCreate && !current && !retry && !isLoading ? (
          <Button
            component={Link}
            href={create}
            startIcon={<IconPlus size={18} />}
            variant="contained"
            sx={{ minHeight: 44 }}
          >
            Create workspace
          </Button>
        ) : null
      }
    >
      {retry ? (
        <Alert severity="warning" action={<Button onClick={retry}>Retry</Button>}>
          Workspaces are unavailable.
        </Alert>
      ) : isLoading ? (
        <LinearProgress aria-label="Loading workspaces" />
      ) : current ? (
        <Alert severity="info">This workspace is no longer available for {product.name}.</Alert>
      ) : workspaces.length ? (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'repeat(2,minmax(0,1fr))' },
            gap: 2,
          }}
        >
          {workspaces.map(item => (
            <WorkspaceScope key={item.id} workspace={item} list={list} />
          ))}
        </Box>
      ) : (
        <Focus kicker={product.name} title="No workspaces yet">
          <Typography>
            Start with a name. Add services, findings and people as the work takes shape.
          </Typography>
        </Focus>
      )}
    </ReviewPage>
  );
}

function Create({ product, list }: { product: ProductProfile; list: string }) {
  const [name, set] = useState('');
  const client = useQueryClient();
  const router = useRouter();
  const create = useMutation({
    retry: false,
    mutationFn: async () => {
      const w = await postJson<ProjectWorkspace, object>('/workspaces', {
        name: name.trim(),
        productProfileId: product.id,
        status: 'ACTIVE_DELIVERY',
      });
      if (!w?.id || w.packageInstance?.productProfile?.id !== product.id)
        throw Error('Creation not confirmed. Check your workspaces before retrying.');
      return w;
    },
    onSuccess: async w => {
      await client.invalidateQueries({ queryKey: ['workspaces'] });
      router.replace(list + '&workspace=' + encodeURIComponent(w.id));
    },
  });
  return (
    <ReviewPage title="Create workspace" parent={list} back="Workspaces" sub={product.name}>
      <Stack
        component="form"
        spacing={2}
        maxWidth={565}
        onSubmit={e => {
          e.preventDefault();
          if (name.trim() && !create.isPending && !create.isSuccess) create.mutate();
        }}
      >
        <TextField
          autoFocus
          label="Workspace name"
          placeholder="e.g. Booking pilot"
          value={name}
          onChange={e => set(e.target.value)}
          required
        />
        <Typography color="text.secondary">
          Start empty. You can add services and invite people later.
        </Typography>
        {create.error && <Alert severity="error">{errorMessageFromUnknown(create.error)}</Alert>}
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Button
            type="submit"
            variant="contained"
            disabled={!name.trim() || create.isPending || create.isSuccess}
          >
            Create workspace
          </Button>
          <Button component={Link} href={list} disabled={create.isPending}>
            Cancel
          </Button>
        </Stack>
      </Stack>
    </ReviewPage>
  );
}
