'use client';

import JourneyEntry from './journey/JourneyEntry';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Stack } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteJson, getJson } from './api';
import { isPlaceholderProduct, isPlaceholderWorkspace, sortPackagesForOwner, sortProductsForOwner, sortWorkspacesForOwner } from './displayOrder';
import {
  PageHeader,
  QueryState,
} from './PlatformComponents';
import {
  LaunchpadActiveWorkspacesPanel,
  LaunchpadDetailNavigation,
  LaunchpadDetailView,
  LaunchpadHeroPanel,
  LaunchpadProductsPanel,
} from './ProductizationLaunchpadPanels';
import { projectStartPlanTitle } from './projectStartPlanModel';
import type { PackageInstance, ProductProfile, ProductizationCart, ProjectWorkspace, RequirementIntake } from './types';

const isLaunchpadDetailView = (value: string | null): value is LaunchpadDetailView =>
  value === 'products' || value === 'workspaces';

export default function ProductizationLaunchpad() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchParamString = searchParams?.toString() || '';
  const focusParam = searchParams?.get('focus') || null;
  const detailView = isLaunchpadDetailView(focusParam) ? focusParam : null;

  const products = useQuery({ queryKey: ['products'], queryFn: () => getJson<ProductProfile[]>('/products') });
  const requirements = useQuery({ queryKey: ['requirements'], queryFn: () => getJson<RequirementIntake[]>('/requirements') });
  const packages = useQuery({ queryKey: ['packages'], queryFn: () => getJson<PackageInstance[]>('/packages') });
  const workspaces = useQuery({ queryKey: ['workspaces'], queryFn: () => getJson<ProjectWorkspace[]>('/workspaces') });
  const cart = useQuery({ queryKey: ['productization-cart'], queryFn: () => getJson<ProductizationCart>('/productization-cart/current') });
  const deleteDraftMutation = useMutation({
    mutationFn: () => deleteJson<ProductizationCart>('/productization-cart/current'),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['productization-cart'] });
    },
  });
  const packageList = sortPackagesForOwner(packages.data || []);
  const productList = sortProductsForOwner(products.data || [], packageList);
  const ownerProductList = productList.filter((product) => !isPlaceholderProduct(product));
  const workspaceList = sortWorkspacesForOwner(workspaces.data || []);
  const ownerWorkspaceList = workspaceList.filter((workspace) => !isPlaceholderWorkspace(workspace));
  const activeWorkspaces = ownerWorkspaceList.filter((workspace) => workspace.status !== 'CLOSED' && workspace.status !== 'DELIVERED');
  const draftServices = cart.data?.serviceItems.length || 0;
  const draftTalent = cart.data?.talentItems.length || 0;
  const cartProduct = cart.data?.productProfile;
  const cartHasPlaceholderProduct = cartProduct ? isPlaceholderProduct(cartProduct) : false;
  const selectedProduct = cartProduct && !isPlaceholderProduct(cartProduct) ? cartProduct : undefined;
  const nextProduct = ownerProductList[0];
  const hasMeaningfulDraft = Boolean(
    cart.data?.status === 'DRAFT' && !cartHasPlaceholderProduct && (
      draftServices > 0 ||
      draftTalent > 0 ||
      cart.data?.businessGoal?.trim()
    )
  );
  const currentDraftTitle = cartProduct && !isPlaceholderProduct(cartProduct)
    ? projectStartPlanTitle(cart.data?.title, cartProduct.name)
    : 'Draft plan';

  const openHub = () => {
    const next = new URLSearchParams(searchParamString);
    next.delete('focus');
    next.delete('clearSelectedProduct');
    const suffix = next.toString();
    router.push(suffix ? `${pathname || '/dashboard'}?${suffix}` : pathname || '/dashboard', { scroll: false });
  };

  return (
    <>
      <PageHeader
        title="Home"
        description=""
        action={<JourneyEntry inbox />}
      />
      <QueryState
        isLoading={[products, requirements, packages, workspaces, cart].some((query) => query.isLoading)}
        error={[products, requirements, packages, workspaces, cart, deleteDraftMutation].find((query) => query.error)?.error}
      />

      {!products.isLoading && !products.isError && !cart.isLoading && <Stack spacing={2.5}>
        {detailView ? (
          <>
            <LaunchpadDetailNavigation
              currentLabel={detailView === 'products' ? 'Products' : 'Workspaces'}
              onOpenHub={openHub}
            />
            {detailView === 'products' ? (
              <LaunchpadProductsPanel productList={ownerProductList} packageList={packageList} />
            ) : (
              <LaunchpadActiveWorkspacesPanel activeWorkspaces={activeWorkspaces} />
            )}
          </>
        ) : (
          <>
            <LaunchpadHeroPanel
              nextProduct={nextProduct}
              draftProduct={selectedProduct}
              productCount={ownerProductList.length}
              currentDraftTitle={currentDraftTitle}
              draftServices={draftServices}
              draftTalent={draftTalent}
              draftBusinessGoal={cart.data?.businessGoal}
              hasMeaningfulDraft={hasMeaningfulDraft}
              requirementCount={requirements.data?.length || 0}
              activeWorkspaceCount={activeWorkspaces.length}
              workspaceCount={ownerWorkspaceList.length}
              isDeletingDraft={deleteDraftMutation.isPending}
              onDeleteDraft={async () => {
                await deleteDraftMutation.mutateAsync();
              }}
              planCount={packageList.length}
            />

          </>
        )}
      </Stack>}
    </>
  );
}
