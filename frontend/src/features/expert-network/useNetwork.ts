'use client';
import { useQuery } from '@tanstack/react-query';

import useAuth from '@/hooks/useAuth';

import { getJson } from '../platform/api';
import type { Brief, Flags } from '../platform/journey/journey';

import { networkApi } from './api';

export function useRequests() {
  const { user } = useAuth();
  const flags = useQuery({
    queryKey: ['journey-capabilities', user?.id],
    queryFn: () => getJson<Flags>('/journeys/capabilities'),
    enabled: !!user,
    staleTime: 60000,
    retry: false,
  });
  const enabled = !!flags.data?.enabled && !!flags.data.help;
  const inbox = useQuery({
    queryKey: ['journey-inbox', user?.id],
    queryFn: () => getJson<Brief[]>('/journeys/inbox'),
    enabled: enabled && !!user,
    retry: false,
    gcTime: 0,
    staleTime: 10000,
  });
  return { flags, enabled, inbox };
}
export function useThreads() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['network', 'conversations', user?.id],
    queryFn: networkApi.conversations,
    enabled: !!user,
    retry: false,
    staleTime: 10000,
    refetchInterval: 30000,
  });
}
export function useTeams() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['network', 'my-teams', user?.id],
    queryFn: networkApi.myTeams,
    enabled: !!user,
    retry: false,
  });
}
