import { useQuery } from '@tanstack/react-query';
import { usePathname, useSearchParams } from 'next/navigation';

import { getJson } from '@/features/platform/api';
import { sortWorkspacesForOwner } from '@/features/platform/displayOrder';
import { useHomeCapabilities } from '@/features/platform/home/useHomeData';
import type {
  ProductizationCart,
  ProductProfile,
  ProjectWorkspace,
} from '@/features/platform/types';

export function useOwnerLocation() {
  const pathname = (usePathname() || '').replace(/\/$/, '') || '/';
  const params = useSearchParams();
  const dashboard = pathname === '/dashboard' || pathname === '/';
  const focus = dashboard ? params?.get('focus') : null;
  const route = pathname.match(/^\/products\/([^/]+)(?:\/journey)?$/)?.[1];
  const catalog = ['/catalog', '/services'].includes(pathname);
  const plan = pathname === '/owner/project-cart';
  const draft = useQuery({
    queryKey: ['productization-cart'],
    enabled: plan,
    queryFn: () => getJson<ProductizationCart>('/productization-cart/current'),
    retry: false,
  });
  const id =
    route && route !== 'new'
      ? route
      : catalog
        ? params?.get('productId')
        : plan
          ? draft.data?.productProfile?.id
          : '';
  const requested = id && /^[a-z0-9_-]+$/i.test(id) ? id : '';
  const products = useQuery({
    queryKey: ['products'],
    queryFn: () => getJson<ProductProfile[]>('/products'),
    enabled: !!requested,
    staleTime: 30000,
    retry: false,
  });
  const spaces = useQuery({
    queryKey: ['workspaces'],
    queryFn: () => getJson<ProjectWorkspace[]>('/workspaces'),
    enabled: !!requested,
    staleTime: 30000,
    retry: false,
  });
  const productName = products.data?.find(p => p.id === requested)?.name;
  const productId = products.isSuccess && !productName ? '' : requested;
  const workspaces = sortWorkspacesForOwner(
    (spaces.data || []).filter(w => w.packageInstance?.productProfile?.id === productId)
  );
  const flags = useHomeCapabilities();
  const tab =
    route && params?.get('from') === 'note'
      ? 'findings'
      : plan || catalog || (route && params?.get('from') === 'services')
        ? 'services'
        : params?.get('tab') || 'overview';
  const workspace = tab === 'workspaces' ? params?.get('workspace') : null;
  const replies =
    focus === 'replies' || pathname === '/journey/inbox' || params?.get('from') === 'replies';
  const help =
    focus === 'help' ||
    catalog ||
    /^\/(teams|solo-experts|experts)(\/|$)/.test(pathname) ||
    params?.get('from') === 'find-help';
  const records =
    focus === 'records' ||
    focus === 'workspaces' ||
    plan ||
    pathname === '/owner/requirements' ||
    pathname.startsWith('/packages');
  return {
    pathname,
    dashboard,
    focus,
    productId,
    productName,
    tab,
    workspaces,
    workspace,
    canReply: !!flags.data?.enabled && flags.data.help,
    active: replies ? 'Replies' : help ? 'Find help' : records ? 'Saved work' : 'Home',
    location:
      pathname === '/products' || focus === 'products'
        ? 'Products'
        : pathname === '/products/new'
          ? 'Add product'
          : pathname === '/journey' && !replies && !help
            ? 'Private idea'
            : null,
  };
}
export type OwnerLocation = ReturnType<typeof useOwnerLocation>;
