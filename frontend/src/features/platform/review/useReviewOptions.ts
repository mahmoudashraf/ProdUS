import { useQuery } from '@tanstack/react-query';

import { getJson } from '../api';

import { reviewPath, type ReviewOptions, type ReviewRepository } from './reviewModel';

export default function useReviewOptions(
  productId: string,
  enabled: boolean,
  repository?: ReviewRepository
) {
  const params = new URLSearchParams({ productId });
  const queryKey = ['review-options', productId];
  if (repository) {
    params.set('repositoryId', repository.id);
    queryKey.push(repository.id, repository.revision);
  }
  return useQuery({
    queryKey,
    queryFn: () => getJson<ReviewOptions>(reviewPath + '?' + params),
    enabled,
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
}
