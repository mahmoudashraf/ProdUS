'use client';
import PlatformAssistantCard from './PlatformAssistantCard';
import { appleColors } from './PlatformComponents';
import type { AdminReadiness, AIRecommendation, LoomAIStatus } from './types';
export function AdminAiOperationsBriefPanel({
  loomAIStatus,
  readiness,
  recommendations,
}: {
  loomAIStatus?: LoomAIStatus | undefined;
  readiness?: AdminReadiness | undefined;
  recommendations: AIRecommendation[];
}) {
  return (
    <PlatformAssistantCard
      title="AI Operations Brief"
      description="Summarize LoomAI readiness, scanner gates, provider traces, fallback risk, and production-readiness follow-up."
      prompt={`Review ProdUS AI and scanner operations readiness for admins. LoomAI configured: ${loomAIStatus?.configured ? 'yes' : 'no'}, environment: ${loomAIStatus?.environment || 'unknown'}, live read actions: ${loomAIStatus?.activeReadActions?.length || 0}, knowledge sync configured: ${loomAIStatus?.knowledgeSyncConfigured ? 'yes' : 'no'}, production gate status: ${readiness?.overallStatus || 'unknown'}, latest recommendation events: ${
        recommendations
          .slice(0, 5)
          .map(
            item =>
              `${item.recommendationType} via ${item.providerName || 'unknown'}${item.fallback ? ' fallback' : ''}`
          )
          .join('; ') || 'none'
      }. Explain operational risks, missing integration proof, fallback implications, and what the admin should inspect next. Do not expose secrets or runtime internals beyond high-level status.`}
      conversationId="admin-ai-operations-brief"
      context={{ pageType: 'admin-scanner-ops' }}
      disabled={!loomAIStatus}
      accent={
        readiness?.overallStatus === 'BLOCKED'
          ? appleColors.red
          : readiness?.overallStatus === 'WARN'
            ? appleColors.amber
            : appleColors.purple
      }
      cta="Summarize Ops"
    />
  );
}
