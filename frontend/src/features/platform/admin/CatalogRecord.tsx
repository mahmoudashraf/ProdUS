import { IconBooks } from '@tabler/icons-react';

import type {
  AuditEvent,
  ServiceCategory,
  ServiceModule,
  PackageTemplate,
  CatalogRule,
  CatalogTemplateDefinition,
  AICapabilityConfig,
} from '../types';

import { Facts, More, Missing, Row, Section, date } from './UI';

export function CatalogRecord({
  view,
  id,
  categories,
  services,
  rules,
  templates,
  definitions,
  ai,
  audit,
  loading,
}: {
  view: string;
  id: string;
  categories: ServiceCategory[];
  services: ServiceModule[];
  rules: CatalogRule[];
  templates: PackageTemplate[];
  definitions: CatalogTemplateDefinition[];
  ai: AICapabilityConfig[];
  audit: AuditEvent[];
  loading: boolean;
}) {
  const match = { categories, services, rules, templates, definitions, ai, audit }[view]?.find(
    x => x.id === id
  );
  if (!match) return loading ? null : <Missing />;
  const serviceLink = (s: ServiceModule) => (
    <Row
      key={s.id}
      title={s.name}
      sub={s.stableCode || s.slug}
      href={'?view=services&record=' + encodeURIComponent(s.id)}
      icon={<IconBooks />}
    />
  );
  if ('riskLevel' in match)
    return (
      <Facts
        items={{
          Event: match.action,
          Actor: match.actorEmail || 'Unknown',
          Risk: match.riskLevel,
          Record: match.entityType,
          'Record ID': match.entityId,
          Date: date(match.createdAt),
          Details: match.details,
        }}
      />
    );
  if ('recommendedModule' in match)
    return (
      <>
        <Facts
          items={{
            Rule: match.slug,
            Type: match.ruleType,
            Trigger: match.triggerKey,
            Severity: match.severity,
            Message: match.message,
            Source: match.sourceModule?.name,
            'Human review': match.humanReviewRequired,
            Active: match.active,
            Metadata: match.ruleMetadata,
          }}
        />
        {match.recommendedModule && serviceLink(match.recommendedModule)}
      </>
    );
  if ('capabilityType' in match)
    return (
      <Facts
        items={{
          Capability: match.name,
          Type: match.capabilityType,
          Enabled: match.enabled,
          Description: match.description,
          'Human review': match.humanReviewRequired,
          'Allowed sources': match.allowedSources,
          'Forbidden claims': match.forbiddenClaims,
          Inputs: match.inputContract,
          Outputs: match.outputContract,
        }}
      />
    );
  if ('templateType' in match)
    return (
      <Facts
        items={{
          Template: match.name,
          Type: match.templateType,
          Active: match.active,
          Description: match.description,
          Inputs: match.requiredInputs,
          Content: match.content,
          Output: match.outputContract,
        }}
      />
    );
  if ('modules' in match)
    return (
      <>
        <Facts
          items={{
            Template: match.name,
            Stage: match.targetProductStage,
            Description: match.description,
            Outcome: match.outcomeSummary,
            Audience: match.customerFit,
            Budget: match.budgetRange,
            Timeline: match.timelineRange,
            Active: match.active,
            'Human review': match.humanReviewRequired,
          }}
        />
        <Section title="Included services">
          {match.modules.map(m => (
            <Row
              key={m.id}
              href={'?view=services&record=' + encodeURIComponent(m.serviceModule.id)}
              title={m.serviceModule.name}
              sub={m.phaseName}
              status={m.required ? 'Required' : 'Optional'}
              icon={<IconBooks />}
            />
          ))}
        </Section>
      </>
    );
  if ('visible' in match)
    return (
      <>
        <Facts
          items={{
            Service: match.name,
            Code: match.stableCode || match.slug,
            Category: match.category?.name,
            Description: match.description,
            Outcome: match.ownerOutcome,
            Active: match.active,
            Visible: match.visible,
            'Human review': match.humanReviewRequired,
            Timeline: match.timelineRange,
            Price: match.priceRange,
          }}
        />
        <More title="Delivery requirements">
          <Facts
            items={{
              Inputs: match.requiredInputs,
              Deliverables: match.expectedDeliverables,
              Acceptance: match.acceptanceCriteria,
              Evidence: match.requiredEvidenceTypes,
              Steps: match.workflowSteps,
              Roles: match.suggestedTeamRoles,
            }}
          />
        </More>
        <Section title="Matching rules">
          {rules
            .filter(r => r.recommendedModule?.id === id)
            .map(r => (
              <Row
                key={r.id}
                icon={<IconBooks />}
                title={r.slug}
                status={r.severity}
                href={'?view=rules&record=' + encodeURIComponent(r.id)}
              />
            ))}
          {!rules.some(r => r.recommendedModule?.id === id) && 'No matching rules recorded.'}
        </Section>
      </>
    );
  const included = services.filter(s => s.category?.id === id);
  return (
    <>
      <Facts
        items={{
          Category: match.name,
          Slug: match.slug,
          Active: match.active,
          Description: match.description,
          Order: match.sortOrder,
        }}
      />
      <Section title="Services">
        {included.length ? included.map(serviceLink) : 'No services in this category.'}
      </Section>
    </>
  );
}
