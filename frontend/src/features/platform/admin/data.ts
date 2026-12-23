import { useQuery } from '@tanstack/react-query';

import useAuth from '@/hooks/useAuth';

import { getJson } from '../api';
import type { ScannerAdminHealth, ProductProfile } from '../types';

export function useRecords<T>(key: string, path: string, interval?: number) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [key, 'admin', user?.id],
    queryFn: () => getJson<T>(path),
    retry: false,
    refetchInterval: interval || false,
  });
}
export const useProducts = () => useRecords<ProductProfile[]>('products', '/products');
export const useHealth = () =>
  useRecords<ScannerAdminHealth>('scanner-admin-health', '/scanner/admin/health', 10000);
export const ref = (id?: string) => id?.slice(0, 8) || 'Unlinked';
export const productName = (products: ProductProfile[] | undefined, id?: string) =>
  products?.find(p => p.id === id)?.name || (id ? 'Product ' + ref(id) : 'Unlinked product');
