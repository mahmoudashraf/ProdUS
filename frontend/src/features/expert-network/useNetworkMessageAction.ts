'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';

import { networkApi } from './api';
import type { ConversationCreatePayload } from './types';

export function useNetworkMessageAction() {
  const router = useRouter();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (payload: ConversationCreatePayload) => networkApi.createConversation(payload),
    onSuccess: thread => {
      void client.invalidateQueries({ queryKey: ['network', 'conversations'] });
      router.push('/expert-network/messages?thread=' + thread.id);
    },
  });
}
