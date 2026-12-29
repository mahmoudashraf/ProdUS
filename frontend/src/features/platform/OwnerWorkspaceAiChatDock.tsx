'use client';

import { Button } from '@mui/material';
import { IconMessageCircle } from '@tabler/icons-react';
import { skipToken, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { useContext, useMemo, useState } from 'react';

import { privateEngageEnabled } from '@/config/demoCapabilities';
import { SupabaseAuthContext } from '@/contexts/SupabaseAuthContext';

import { getJson } from './api';
import { apiFor, type Journey } from './journey/journey';
import { LoomAIMaxModeAssistant } from './LoomAIMaxModeAssistant';
import { openWidgetAssistant, type WidgetStatus } from './loomAIMaxModeWidgetRuntime';
import { type Saved, savedItems, findItem } from './opportunities/model';
import { useSupport } from './opportunities/Support';
import OwnerWorkspaceFixedChatDock from './OwnerWorkspaceFixedChatDock';
import type { WorkspaceTab } from './ownerWorkspaceModel';
import type { ProductProfile } from './types';

type OwnerWorkspaceAiChatDockProps = {
  currentAreaLabel: string;
  currentDetailLabel: string;
  launchStatus: {
    blockerCount: number;
    confidence: string;
    improvementCount: number;
    label: string;
  };
  product?: ProductProfile | undefined;
  totalChecks: number;
  completedChecks: number;
  workspaceTab: WorkspaceTab;
};

const starterPrompts = [
  'What should I do next?',
  'Explain the launch blockers',
  'Where does LoomAI fit?',
  'What proof is missing?',
];

const opportunityPrompts = [
  'Would a simpler option work?',
  'What should I check first?',
  'How could LoomAI help?',
];
export default function OwnerWorkspaceAiChatDock(props: OwnerWorkspaceAiChatDockProps) {
  if (!props.product?.id) return null;
  if (privateEngageEnabled()) return <ProductChat {...props} id={props.product.id} />;
  return <WorkspaceChat {...props} id={props.product.id} />;
}

function ProductChat({ id, ...props }: OwnerWorkspaceAiChatDockProps & { id: string }) {
  const user = useContext(SupabaseAuthContext)?.user;
  const { data, isPending } = useQuery({
    queryKey: ['journey', user?.id, id],
    queryFn: () => getJson<Journey>(apiFor(id)),
    enabled: user?.role === 'PRODUCT_OWNER',
    retry: false,
    staleTime: 30000,
    gcTime: 0,
  });
  if (user?.role === 'PRODUCT_OWNER' && isPending) return null;
  if (
    user?.role === 'PRODUCT_OWNER' &&
    data?.product === id &&
    (data.repositoryChat || data.hasConversation)
  )
    return (
      <Button
        href="/engage"
        variant="contained"
        startIcon={<IconMessageCircle size={20} />}
        sx={{ position: 'fixed', right: 16, bottom: 16, zIndex: t => t.zIndex.appBar }}
      >
        Ask LoomAI
      </Button>
    );
  return <WorkspaceChat {...props} id={id} />;
}

function WorkspaceChat({ id, ...props }: OwnerWorkspaceAiChatDockProps & { id: string }) {
  return props.workspaceTab === 'ai' ? <OpportunityChat {...props} id={id} /> : <Dock {...props} />;
}
function OpportunityChat({ id, ...props }: OwnerWorkspaceAiChatDockProps & { id: string }) {
  const support = useSupport(id);
  const key = useSearchParams()?.get('opportunity');
  const { data } = useQuery<Saved>({
    queryKey: ['product-ai-opportunities', id],
    queryFn: skipToken,
    enabled: false,
  });
  const current = data?.product.id === id && key ? findItem(savedItems(data), key) : undefined;
  if (!support.advice) return null;
  return <Dock {...props} opportunity={current} />;
}
function Dock({
  completedChecks,
  currentAreaLabel,
  currentDetailLabel,
  launchStatus,
  product,
  totalChecks,
  workspaceTab,
  opportunity,
}: OwnerWorkspaceAiChatDockProps & {
  opportunity?: import('./types').AiOpportunityUseCase | undefined;
}) {
  const [fullChatStatus, setFullChatStatus] = useState<WidgetStatus>('idle');
  const prompts = workspaceTab === 'ai' ? opportunityPrompts : starterPrompts;
  const requestContext = useMemo(
    () => ({
      pageType: 'product-workspace-fixed-chat',
      productId: product?.id,
      productName: product?.name,
      productUrl: product?.productUrl,
      repositoryUrl: product?.repositoryUrl,
      workspaceArea: workspaceTab,
      ...(opportunity
        ? {
            opportunityTitle: opportunity.title,
            workflow: opportunity.workflow,
            benefit: opportunity.userValue || opportunity.businessValue,
            loomaiFit: opportunity.loomaiCapability,
          }
        : {}),
      currentAreaLabel,
      currentDetailLabel,
      launchVerdict: launchStatus.label,
      launchConfidence: launchStatus.confidence,
      launchBlockers: launchStatus.blockerCount,
      launchImprovements: launchStatus.improvementCount,
      scannerChecksCompleted: completedChecks,
      scannerChecksTotal: totalChecks,
      aiPolicy:
        'Answer from read-only ProdUS product, launch, service, scanner, workspace, and evidence context. Do not create or mutate records from chat.',
    }),
    [
      completedChecks,
      currentAreaLabel,
      currentDetailLabel,
      launchStatus.blockerCount,
      launchStatus.confidence,
      launchStatus.improvementCount,
      launchStatus.label,
      product?.id,
      product?.name,
      product?.productUrl,
      product?.repositoryUrl,
      totalChecks,
      workspaceTab,
      opportunity,
    ]
  );

  if (!product?.id) return null;

  const conversationId = `product-workspace-${product.id}`;

  return (
    <>
      <LoomAIMaxModeAssistant
        disabled={false}
        requestContext={requestContext}
        conversationId={conversationId}
        mode="thinker"
        position="product_workspace_fixed_chat"
        title="Ask about this product"
        eyebrow="Fixed chat · read-only context"
        description="Ask ProdUS AI about this product, blockers, services, scanner proof, AI opportunities, and the next owner decision. Chat can read context but cannot update records."
        companionDock={false}
        onStatusChange={setFullChatStatus}
        renderCard={false}
        showLauncher={false}
        starterPrompts={prompts}
      />
      <OwnerWorkspaceFixedChatDock
        conversationId={conversationId}
        requestContext={requestContext}
        mode="thinker"
        position="product_workspace_fixed_chat"
        starterPrompts={prompts}
        fullChatStatus={fullChatStatus}
        onOpenFullChat={openWidgetAssistant}
      />
    </>
  );
}
