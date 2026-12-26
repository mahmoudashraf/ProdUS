'use client';

import { Stack, Typography } from '@mui/material';
import type { ComponentProps } from 'react';

import type { OwnerServiceDecisionRisk } from './OwnerServiceDecisionBridgePanel';
import { Surface, appleColors } from './PlatformComponents';
import StudioAssistantCard, { type StudioAssistantContext } from './StudioAssistantCard';
import type {
  ProductProfile,
  ProductizationCartServiceItem,
  ServiceCategory,
  ServiceModule,
} from './types';

type AssistantActionProps = Pick<
  ComponentProps<typeof StudioAssistantCard>,
  'onConfirmAction' | 'actionDisabledReason'
>;

export type OwnerServiceRiskSummary = OwnerServiceDecisionRisk;

type OwnerServicesRecommendationPanelProps = {
  chosen?: ServiceModule | undefined;
  product?: ProductProfile | undefined;
  categories: ServiceCategory[];
  catalogModules: ServiceModule[];
  recommendedServices: ServiceModule[];
  cartServiceItems: ProductizationCartServiceItem[];
  cartServiceIds: ReadonlySet<string>;
  blockerCount: number;
  improvementCount: number;
  mappedServiceNames: string[];
  ownerRisks: OwnerServiceRiskSummary[];
  cartStartPromptFacts: string;
  assistantContext: StudioAssistantContext;
  assistantActions: AssistantActionProps;
  isAddingService: boolean;
  isRemovingService: boolean;
  onAddService: (serviceModule: ServiceModule, categoryName?: string) => void;
  onRemoveService: (cartItemId: string) => void;
};

export default function OwnerServicesRecommendationPanel({
  chosen,
  product,
  catalogModules,
  recommendedServices,
  cartServiceItems,
  cartServiceIds,
  blockerCount,
  improvementCount,
  mappedServiceNames,
  ownerRisks,
  assistantContext,
  assistantActions,
}: OwnerServicesRecommendationPanelProps) {
  const primaryService =
    catalogModules.find(module => mappedServiceNames.includes(module.name)) ||
    recommendedServices.find(service => !cartServiceIds.has(service.id)) ||
    cartServiceItems[0]?.serviceModule ||
    recommendedServices[0];
  const priorityServices = Array.from(
    new Map(
      [
        chosen,
        primaryService,
        ...catalogModules.filter(module => mappedServiceNames.includes(module.name)),
        ...recommendedServices,
        ...cartServiceItems.map(item => item.serviceModule),
      ]
        .filter((service): service is ServiceModule => Boolean(service))
        .map(service => [service.id, service])
    ).values()
  ).slice(0, 6);
  const availableServiceNames =
    priorityServices
      .map(service => `${service.name}${service.stableCode ? ` (${service.stableCode})` : ''}`)
      .join(', ') || 'none visible';
  const selectedServiceNames =
    cartServiceItems
      .map(
        item =>
          `${item.serviceModule.name}${item.serviceModule.stableCode ? ` (${item.serviceModule.stableCode})` : ''}`
      )
      .join(', ') || 'none';
  const mappedServiceSummary = mappedServiceNames.join(', ') || 'none';
  const startGaps = assistantContext.startReadiness?.gaps || [];
  const blockerGapSummary =
    startGaps
      .filter(gap => gap.severity === 'BLOCKER')
      .map(
        gap =>
          `${gap.title}${gap.serviceModuleCode ? ` (${gap.serviceModuleCode})` : ''}: ${gap.description || 'needs owner review'}`
      )
      .join('; ') || 'none';
  const recommendedGapSummary =
    startGaps
      .filter(gap => gap.severity !== 'BLOCKER')
      .map(
        gap =>
          `${gap.title}${gap.serviceModuleCode ? ` (${gap.serviceModuleCode})` : ''}: ${gap.description || 'can follow blockers'}`
      )
      .join('; ') || 'none';
  const serviceSelectorPrompt = `
Write a short review-only owner decision note for ${product?.name || 'the selected product'}.
Do not create a product, prepare an action, or ask for action parameters.
Use the page facts below as the owner-specific source of truth.
Also search indexed ProdUS safe knowledge in service-module, service-dependency, and package-template for the listed service names, stable codes, blocker gaps, and launch-hardening package fit. Do not answer only from page facts when matching indexed service records are available.
Specific service the owner asked about: ${chosen?.name || 'no preference'}. Explain whether it fits and give a lower-cost alternative if appropriate. Never invent a price or say a service has been added.
Available choices: ${availableServiceNames}.
Already selected work: ${selectedServiceNames}.
Scanner/readiness mapped work: ${mappedServiceSummary}.
Launch blockers: ${blockerCount}; improvements: ${improvementCount}.
Required gaps before delivery starts: ${blockerGapSummary}.
Later recommended gaps: ${recommendedGapSummary}.
Return exactly three plain sections:
Add now: the blocker work or missing required services to handle first.
Keep or revisit: selected services that still help and why.
Defer: work that can wait until blockers are resolved.
Use practical startup/MVP language and mention the blocker, scanner proof, or plan gap behind each decision.
When indexed safe knowledge is used, cite the matching source titles or stable codes in the response and return source basis metadata.
`.trim();

  return (
    <Surface>
      <Stack spacing={2}>
        <Typography component="h1" variant="h2">
          Ask LoomAI about services
        </Typography>
        <Typography>{chosen?.name || product?.name}</Typography>
        <StudioAssistantCard
          title="Service recommendations"
          description="Get a second opinion on what to do now, what to keep, and what can wait."
          prompt={serviceSelectorPrompt}
          conversationId={'studio-services-' + (product?.id || 'none')}
          context={{
            ...assistantContext,
            vectorSpace: 'service-module',
            vectorSpaces: ['service-module', 'service-dependency', 'package-template'],
          }}
          disabled={!product}
          {...assistantActions}
          accent={appleColors.cyan}
          cta="Ask LoomAI"
        />
        <details>
          <summary>Services and evidence for this question</summary>
          <Typography>Available: {availableServiceNames}</Typography>
          <Typography>Mapped to findings: {mappedServiceSummary}</Typography>
          <Typography>In your draft: {selectedServiceNames}</Typography>
          {ownerRisks.map(risk => (
            <Stack key={risk.id} mt={1}>
              <Typography fontWeight={600}>{risk.title}</Typography>
              <Typography>{risk.impact}</Typography>
              <Typography variant="body2">{risk.proof}</Typography>
            </Stack>
          ))}
        </details>
      </Stack>
    </Surface>
  );
}
