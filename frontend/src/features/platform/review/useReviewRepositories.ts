import { useQuery } from '@tanstack/react-query';

import { getJson } from '../api';

import { repositoriesPath, type ReviewRepositories } from './reviewModel';

export default function useReviewRepositories(productId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['review-repositories', productId],
    queryFn: () =>
      getJson<ReviewRepositories>(repositoriesPath + '?' + new URLSearchParams({ productId })),
    enabled,
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
}
