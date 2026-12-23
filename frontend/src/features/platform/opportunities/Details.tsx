import { Box, Button, Stack, Typography } from '@mui/material';
import Link from 'next/link';
import { IconArrowRight, IconMessages, IconSparkles } from '@tabler/icons-react';
import { ReviewPage, Next, Split } from '../technical/ReviewLayout';
import {
  confidence,
  firstStep,
  lines,
  route,
  shortLabel,
  title,
  text,
  value,
  type Saved,
  type Idea,
} from './model';
import { ExpertLink, Services, type SupportInfo } from './Support';
import type { ServiceModule } from '../types';

export function List({ label, items }: { label: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <Box>
      <Typography variant="h5" mb={0.75}>
        {label}
      </Typography>
      <Stack spacing={0.65}>
        {items.map((s, i) => (
          <Typography color="text.secondary" lineHeight={1.6} key={i}>
            {s}
          </Typography>
        ))}
      </Stack>
    </Box>
  );
}
export function IdeaInfo({ item }: { item: Idea }) {
  return (
    <Typography variant="body2" color="text.secondary">
      {[item.priority, confidence(item.confidence), item.loomaiCapabilityCode]
        .filter(Boolean)
        .join(' · ')}
    </Typography>
  );
}
type Props = {
  ctx: Saved;
  item: Idea;
  code: string;
  support: SupportInfo;
  step?: string | undefined;
  modules: ServiceModule[];
  source?: string;
};
export function Detail({ ctx, item, code, support, step, modules, source }: Props) {
  const id = ctx.product.id;
  const fit = lines([shortLabel(item) || '', item.integrationPattern || '']);
  const missing = lines(ctx.missingEvidence, ctx.aiOpportunityReport?.missingEvidence);
  const workflow = text(item.workflow);
  const next = step || firstStep(item);
  const back =
    source === 'manual' || source === 'details' || source === 'saved' ? source : 'opportunities';
  const actions = (
    <Stack spacing={1.3}>
      <Typography variant="h4">Smallest next step</Typography>
      <Typography color="text.secondary" lineHeight={1.55}>
        {next}
      </Typography>
      <Next href={route(id, 'plan', code)}>
        {step ? 'View saved next step' : 'Plan a first step'}
      </Next>
      {support.advice && (
        <Button
          component={Link}
          href={route(id, 'advice', code)}
          sx={{ alignSelf: 'flex-start' }}
          startIcon={<IconSparkles size={17} />}
        >
          Help me decide
        </Button>
      )}
      <ExpertLink support={support} id={id} code={code} />
    </Stack>
  );
  return (
    <ReviewPage
      parent={route(id, back)}
      back={
        {
          opportunities: 'AI opportunities',
          manual: 'Continue without AI',
          saved: 'Saved opportunities',
          details: 'Analysis & LoomAI fit',
        }[back]
      }
      title={title(item)}
      sub={value(item)}
    >
      <Split
        aside={
          <>
            <List
              label="Why this came up"
              items={
                lines(item.evidenceBasis).length
                  ? lines(item.evidenceBasis)
                  : ['No specific evidence was saved for this opportunity.']
              }
            />
            <Box
              sx={{
                display: { xs: 'none', md: 'block' },
                borderTop: 1,
                borderColor: 'divider',
                pt: 2,
              }}
            >
              {actions}
            </Box>
          </>
        }
      >
        {workflow && workflow !== value(item) && (
          <Stack bgcolor="action.hover" borderRadius="8px" p={2} gap={1}>
            <Stack direction="row" gap={1} alignItems="center">
              <IconMessages size={19} />
              <Typography variant="h5">In practice</Typography>
            </Stack>
            <Typography lineHeight={1.7} whiteSpace="pre-line">
              {workflow}
            </Typography>
          </Stack>
        )}
        {text(item.businessValue) !== value(item) && (
          <List label="Business benefit" items={lines([item.businessValue || ''])} />
        )}
        <List
          label="How LoomAI could help"
          items={fit.length ? fit : ['No integration has been proposed for this opportunity yet.']}
        />
        <Box sx={{ display: { md: 'none' } }}>{actions}</Box>
        <List
          label="What we still need to know"
          items={
            missing.length
              ? missing
              : ['How much time would this save compared with a simpler process?']
          }
        />
        <Box component="details">
          <summary>Services and recommendation details</summary>
          <IdeaInfo item={item} />
          <Services items={item.recommendedServiceModules || []} modules={modules} productId={id} code={code} />
          <Button
            component={Link}
            href={route(id, 'details')}
            endIcon={<IconArrowRight size={16} />}
          >
            Product analysis & LoomAI fit
          </Button>
        </Box>
      </Split>
    </ReviewPage>
  );
}
