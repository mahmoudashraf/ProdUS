import { Box, Button, Typography } from '@mui/material';
import Link from 'next/link';
import { IconBulb } from '@tabler/icons-react';
import { ReviewPage, Split, Row } from '../technical/ReviewLayout';
import {
  date,
  route,
  confidence,
  lines,
  itemKey,
  shortLabel,
  title,
  savedItems,
  text,
  type Saved,
} from './model';
import { List } from './Details';
import { Services } from './Support';
import type { ServiceModule } from '../types';
export function Report({
  ctx,
  modules,
  fromHistory,
}: {
  ctx: Saved;
  modules: ServiceModule[];
  fromHistory: boolean;
}) {
  const id = ctx.product.id;
  const items = savedItems(ctx);
  const report = ctx.aiOpportunityReport;
  const fit = ctx.loomaiIntegrationOverview;
  const services = Array.from(
    new Map(
      [
        ...(ctx.recommendedServiceModules || []),
        ...(report?.recommendedServiceModules || []),
        ...(fit?.recommendedServiceModules || []),
      ].map(s => [s.moduleCode || s.moduleName, s])
    ).values()
  );
  return (
    <ReviewPage
      back={fromHistory ? 'Previous analyses' : 'AI opportunities'}
      parent={route(id, fromHistory ? 'history' : 'opportunities')}
      title="Analysis & LoomAI fit"
      sub={text(report?.summary) || text(ctx.aiCreationSummary)}
    >
      <Split
        aside={
          <>
            <Typography variant="h4">Saved analysis</Typography>
            <Typography color="text.secondary">
              {date(ctx.ownerApprovedAt)} · {ctx.aiSourceAttachmentCount || 0} attached files
            </Typography>
            <Typography>
              {[
                ctx.analysisProvider || report?.provider || fit?.provider,
                report?.opportunityScore != null
                  ? 'Opportunity score: ' + report.opportunityScore
                  : null,
                confidence(report?.confidence),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Typography>
            <List
              label="Sources"
              items={lines(ctx.sourceInsights, report?.sourceInsights, fit?.sourceInsights)}
            />
            <List label="Assumptions" items={lines(ctx.assumptions, report?.assumptions)} />
            <List
              label="What we still need to know"
              items={lines(ctx.missingEvidence, report?.missingEvidence)}
            />
            <List
              label="Checks to consider"
              items={lines(ctx.scannerFocusAreas, report?.scannerFocusAreas)}
            />
          </>
        }
      >
        <List label="Why this could help" items={lines([report?.strategicRationale || ''])} />
        <List
          label="How LoomAI could help"
          items={lines(
            [fit?.summary || '', fit?.recommendedStartingPoint || ''],
            fit?.capabilities
          )}
        />
        {!text(fit?.summary) && !fit?.capabilities?.length && (
          <Typography>No product-wide LoomAI recommendation saved.</Typography>
        )}
        <List label="Your decisions" items={lines(fit?.ownerDecisions)} />
        <List label="Risks" items={lines(fit?.risks)} />
        <List
          label="Next steps"
          items={lines(
            ctx.suggestedNextSteps,
            report?.suggestedNextSteps,
            fit?.implementationSteps
          )}
        />
        {items.length > 0 && (
          <Box>
            {items.map((x, i) => (
              <Row
                key={i}
                icon={<IconBulb size={18} />}
                title={title(x)}
                hint={shortLabel(x)}
                href={route(id, 'opportunity', itemKey(x, i, items), 'details')}
              />
            ))}
          </Box>
        )}
        <Box component="details">
          <summary>Recommended services ({services.length})</summary>
          <Services items={services} modules={modules} productId={id} />
          <List
            label="Additional suggestions"
            items={lines(report?.recommendedServices).filter(
              s => !services.some(m => m.moduleName === s || m.moduleCode === s)
            )}
          />
          <Button component={Link} href={'/products/' + id + '?tab=services&view=browse'}>
            Browse services
          </Button>
        </Box>
      </Split>
    </ReviewPage>
  );
}
