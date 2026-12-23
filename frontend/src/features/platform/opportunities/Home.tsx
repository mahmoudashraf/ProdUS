import Link from 'next/link';
import { Box, Button, Stack, Typography } from '@mui/material';
import {
  IconArrowRight,
  IconBookmark,
  IconBulb,
  IconHistory,
  IconPlus,
  IconSparkles,
  IconReportAnalytics,
  IconGitCompare,
} from '@tabler/icons-react';
import { ReviewPage, Split, Focus, Next, Row } from '../technical/ReviewLayout';
import { route, date, title, value, itemKey, savedItems, type Saved, isUsable } from './model';
import { size, type Review } from './useAnalysis';
import { ExpertLink, type SupportInfo } from './Support';

export type HomeProps = { ctx: Saved; review: Review; enabled: boolean; support: SupportInfo };
function Pending({ review, id }: { review: Review; id: string }) {
  const { pending, analyze, all, valid, accept } = review;
  const n = size(all);
  const label = analyze.isPending
    ? 'Analysis in progress'
    : accept.isPending
      ? 'Saving changes'
      : analyze.isError
        ? 'Analysis failed'
        : !valid
          ? 'Review analysis status'
          : n
            ? 'Review ' + n + ' suggestion' + (n === 1 ? '' : 's')
            : 'No new suggestions';
  if (!pending && !analyze.isPending && !analyze.isError && !accept.isPending) return null;
  return (
    <Box
      sx={{
        color: 'secondary.dark',
        bgcolor: 'secondary.light',
        px: 1.3,
        borderRadius: '8px',
        '& a': { borderTop: 0 },
        '& span': { color: 'inherit' },
      }}
    >
      <Row
        href={route(id, analyze.isPending || analyze.isError ? 'refresh' : 'refresh-review')}
        title={label}
        hint={
          valid && n > 0 && !analyze.isPending && !accept.isPending ? 'Not yet saved' : undefined
        }
        icon={<IconGitCompare size={19} />}
      />
    </Box>
  );
}
export function Home({ ctx, review, enabled, support }: HomeProps) {
  const { id, name } = ctx.product;
  const items = savedItems(ctx);
  const lead = items[0];
  const { pending, analyze } = review;
  const start = enabled && !analyze.isPending && !review.accept.isPending;
  const key = lead ? itemKey(lead, 0, items) : '';
  const status = <Pending review={review} id={id} />;
  const manual = (
    <Button component={Link} href={route(id, 'manual')} sx={{ alignSelf: 'flex-start' }}>
      Continue without AI
    </Button>
  );
  const latest = pending && isUsable(pending.result) ? pending.when : review.notes.history[0]?.when;
  return (
    <ReviewPage
      parent={'/products/' + id}
      back="Product Details"
      title="AI opportunities"
      action={
        start && lead ? (
          <Button
            variant="outlined"
            component={Link}
            href={route(id, 'refresh')}
            startIcon={<IconPlus size={16} />}
          >
            Find more
          </Button>
        ) : null
      }
    >
      <Split
        aside={
          <>
            <Typography variant="h4">
              {lead || ctx.hasAcceptedContext || latest ? 'Latest analysis' : 'Starting point'}
            </Typography>
            <Typography color="text.secondary">
              {latest
                ? date(latest) + ' · ' + (pending?.goal || review.notes.history[0]?.goal)
                : ctx.hasAcceptedContext
                  ? 'Last saved: ' + date(ctx.ownerApprovedAt)
                  : 'Product brief · ' + name}
            </Typography>
            <Box sx={{ display: { xs: 'none', md: 'block' } }}>{status}</Box>
            {lead && !pending && !analyze.isPending && !analyze.isError && (
              <Typography color="text.secondary">No suggestions waiting</Typography>
            )}
            {ctx.hasAcceptedContext && (
              <Row
                title="Analysis & LoomAI fit"
                icon={<IconReportAnalytics size={19} />}
                hint="Services, next steps and evidence"
                href={route(id, 'details')}
              />
            )}
            {(review.notes.history.length > 0 || ctx.hasAcceptedContext) && (
              <Row
                title="Previous analyses"
                icon={<IconHistory size={19} />}
                href={route(id, 'history')}
                hint="Compare earlier suggestions"
              />
            )}
            {!enabled && (
              <Typography color="text.secondary">
                New AI analysis is off. Your saved work is still available.
              </Typography>
            )}
            {lead && support.advice ? (
              <Stack gap={1}>
                <Typography variant="h4">Worth building?</Typography>
                <Typography color="text.secondary">
                  Compare this opportunity with a simpler option before spending money.
                </Typography>
                <Button
                  component={Link}
                  href={route(id, 'advice', key)}
                  endIcon={<IconArrowRight size={17} />}
                  sx={{ alignSelf: 'flex-start' }}
                >
                  Help me decide
                </Button>
              </Stack>
            ) : (
              <>
                {manual}
                <ExpertLink id={id} support={support} />
              </>
            )}
          </>
        }
      >
        {(pending || analyze.isPending || analyze.isError) && (
          <Box sx={{ display: { md: 'none' } }}>{status}</Box>
        )}
        {lead ? (
          <>
            <Focus
              kicker={
                <>
                  <IconBookmark size={18} />
                  Saved opportunity
                </>
              }
              title={title(lead)}
              tone="success"
            >
              {value(lead) && <Typography lineHeight={1.65}>{value(lead)}</Typography>}
              <Next href={route(id, 'opportunity', key)}>Explore opportunity</Next>
            </Focus>
            {items.length > 1 && (
              <>
                <Typography variant="h4">Also saved</Typography>
                <Box>
                  {items.slice(1, 4).map((idea, i) => (
                    <Row
                      key={i}
                      icon={<IconBulb size={20} />}
                      title={title(idea)}
                      hint={value(idea)}
                      href={route(id, 'opportunity', itemKey(idea, i + 1, items))}
                    />
                  ))}
                  {items.length > 4 && (
                    <Button component={Link} href={route(id, 'saved')}>
                      See all {items.length} opportunities
                    </Button>
                  )}
                </Box>
              </>
            )}
          </>
        ) : (
          <>
            <Focus
              kicker={
                <>
                  <IconSparkles size={18} />
                  {name}
                </>
              }
              title="Where could AI save your team time?"
              tone="success"
            >
              <Typography>
                Start with a task your customers or staff repeat. Your product brief is enough for a
                first look.
              </Typography>
              {start && !pending ? (
                <Next href={route(id, 'refresh')}>Find opportunities</Next>
              ) : !enabled ? (
                <Next href={route(id, 'plan')}>Plan a first step</Next>
              ) : null}
            </Focus>
            <Typography variant="h4">An example, not a recommendation</Typography>
            <Typography color="text.secondary">
              AI could draft answers to common questions for staff to approve. A few saved replies
              might work just as well.
            </Typography>
          </>
        )}
      </Split>
    </ReviewPage>
  );
}
