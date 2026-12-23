import { useQuery, useQueries } from '@tanstack/react-query';
import { useContext } from 'react';

import { SupabaseAuthContext } from '@/contexts/SupabaseAuthContext';

import { getJson } from '../api';
import {
  isPlaceholderWorkspace,
  isPlaceholderProduct,
  sortProductsForOwner,
  sortPackagesForOwner,
  sortWorkspacesForOwner,
} from '../displayOrder';
import { apiFor, type Flags, type Journey } from '../journey/journey';
import type {
  ProductProfile,
  ProductizationCart,
  ProjectWorkspace,
  PackageInstance,
  RequirementIntake,
} from '../types';

export function useHomeCapabilities() {
  const user = useContext(SupabaseAuthContext)?.user;
  return useQuery({
    queryKey: ['journey-capabilities', user?.id],
    queryFn: () => getJson<Flags>('/journeys/capabilities'),
    enabled: !!user,
    retry: false,
    staleTime: 60000,
  });
}

// Limit decision reads to the visible products. The inbox uses the same keyed data.
export function useDecisions(products: string[], enabled: boolean) {
  const user = useContext(SupabaseAuthContext)?.user;
  const queries = useQueries({
    queries: products.map(product => ({
      queryKey: ['journey', user?.id, product],
      queryFn: () => getJson<Journey>(apiFor(product)),
      enabled: enabled && !!user,
      gcTime: 0,
      retry: false,
      staleTime: 15000,
    })),
  });
  const decisions = queries.map(({ data: j, isError }, i) =>
    enabled && !isError && j?.flags.enabled && j.product === (products[i] || null) ? j : undefined
  );
  return { queries, decisions };
}

export function useHomeData(view: string) {
  const owner = useContext(SupabaseAuthContext)?.user?.id;
  const portfolio = !view || view === 'records' || view === 'products';
  const products = useQuery({
    queryKey: ['products'],
    queryFn: () => getJson<ProductProfile[]>('/products'),
    enabled: portfolio || view === 'replies',
    retry: false,
  });
  const plans = useQuery({
    queryKey: ['packages'],
    queryFn: () => getJson<PackageInstance[]>('/packages'),
    enabled: portfolio || view === 'replies',
    retry: false,
  });
  const workspaces = useQuery({
    queryKey: ['workspaces'],
    queryFn: () => getJson<ProjectWorkspace[]>('/workspaces'),
    enabled: portfolio || view === 'workspaces',
    retry: false,
  });
  const cart = useQuery({
    queryKey: ['productization-cart'],
    queryFn: () => getJson<ProductizationCart>('/productization-cart/current'),
    retry: false,
    enabled: !view || view === 'records',
  });
  const requirements = useQuery({
    queryKey: ['requirements'],
    queryFn: () => getJson<RequirementIntake[]>('/requirements'),
    retry: false,
    enabled: view === 'records',
  });
  const flags = useHomeCapabilities();
  const packages = sortPackagesForOwner(plans.isError ? [] : plans.data || []);
  const all = sortProductsForOwner(products.isError ? [] : products.data || [], packages);
  const list = all.filter(p => !isPlaceholderProduct(p));
  const spaces = sortWorkspacesForOwner(workspaces.isError ? [] : workspaces.data || []).filter(
    w => !isPlaceholderWorkspace(w)
  );
  const priority = new Map<string, number>();
  for (const workspace of spaces) {
    const id = workspace.packageInstance?.productProfile?.id;
    if (!id) continue;
    if (workspace.status === 'BLOCKED') priority.set(id, 2);
    if (workspace.status === 'MILESTONE_REVIEW' && !priority.has(id)) priority.set(id, 1);
  }
  list.sort((a, b) => (priority.get(b.id) || 0) - (priority.get(a.id) || 0));
  const ids = !view ? list.slice(0, 4).map(p => p.id) : [];
  const {
    queries: reviews,
    decisions: [idea, ...decisions],
  } = useDecisions(
    ['', ...ids],
    !!flags.data?.enabled && (!view || view === 'replies' || view === 'help')
  );
  const queries = [
    { label: 'products', query: products },
    { label: 'saved plans', query: plans },
    { label: 'workspaces', query: workspaces },
    { label: 'draft', query: cart },
    { label: 'requirements', query: requirements },
    { label: 'decision tools', query: flags },
    ...reviews.map((query, i) => ({
      label: i ? 'decision for ' + list[i - 1]?.name : 'private idea',
      query,
      background: i > 0 && list.length > 1,
    })),
  ];
  const errors = queries.filter(item => item.query.isEnabled && item.query.isError);
  return {
    list,
    all,
    packages,
    spaces,
    cart: cart.isError ? undefined : cart.data,
    requirements: requirements.data,
    flags: flags.data,
    idea,
    decisions,
    solo: decisions[0],
    errors,
    owner,
    productsFailed: products.isError,
    loading: queries.some(
      item =>
        item.query.isLoading && item.query.isEnabled && !('background' in item && item.background)
    ),
  };
}
export type HomeData = ReturnType<typeof useHomeData>;
