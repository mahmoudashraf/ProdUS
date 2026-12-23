import Link from 'next/link';
import { Box, Button, Typography } from '@mui/material';
import { IconBookmark, IconBulb, IconClock } from '@tabler/icons-react';
import { ReviewPage, Split, Next, Row } from '../technical/ReviewLayout';
import { useSearchParams } from 'next/navigation';
import { route, date, title, value, itemKey, savedItems } from './model';
import { ExpertLink } from './Support';
import type { HomeProps as Props } from './Home';
export function Library({ ctx, review, enabled, support, view }: Props & { view: string }) {
  const id = ctx.product.id;
  const list = savedItems(ctx);
  const search = useSearchParams();
  const entry = search?.get('entry');
  const entries = review.notes.history;
  const earlier = entries.find(v => v.id === entry);
  const history = view === 'history';
  const manual = view === 'manual';
  return (
    <ReviewPage
      parent={route(id, entry ? 'history' : 'opportunities')}
      back={entry ? 'Previous analyses' : 'AI opportunities'}
      title={
        entry
          ? 'Earlier suggestions'
          : history
            ? 'Previous analyses'
            : manual
              ? 'Continue without AI'
              : 'Saved opportunities'
      }
    >
      <Split
        aside={
          <>
            {history ? (
              <Typography color="text.secondary">
                The last ten analysis summaries stay in this browser tab. Only your approved list is
                saved to your product.
              </Typography>
            ) : (
              <ExpertLink id={id} support={support} />
            )}
            {enabled && (
              <Button component={Link} href={route(id, 'refresh')}>
                Find more opportunities
              </Button>
            )}
          </>
        }
      >
        {history ? (
          entry ? (
            earlier ? (
              <>
                <Typography variant="h4">{earlier.goal}</Typography>
                <Typography>{date(earlier.when)} · Read only</Typography>
                {earlier.items.map((x, i) => (
                  <Box key={i}>
                    <Typography fontWeight={600}>{x.name}</Typography>
                    <Typography color="text.secondary">{x.value}</Typography>
                  </Box>
                ))}
                {earlier.extras.map((s, i) => (
                  <Typography key={i}>{s}</Typography>
                ))}
                {earlier.id === review.result?.intent.id && review.valid ? (
                  <Next href={route(id, 'refresh-review')}>Review suggestions</Next>
                ) : (
                  <Typography>
                    Review the current brief before using earlier suggestions. This summary cannot
                    replace your saved list.
                  </Typography>
                )}
              </>
            ) : (
              <Typography>This summary is no longer in this tab.</Typography>
            )
          ) : (
            <Box>
              {ctx.hasAcceptedContext && (
                <Row
                  title="Saved analysis"
                  hint={date(ctx.ownerApprovedAt)}
                  icon={<IconBookmark />}
                  href={route(id, 'details', undefined, 'history')}
                />
              )}
              {entries.map(x => (
                <Row
                  icon={<IconClock />}
                  key={x.id}
                  title={x.goal}
                  hint={date(x.when)}
                  href={route(id, 'history') + '&entry=' + encodeURIComponent(x.id)}
                />
              ))}
              {!entries.length && (
                <Typography color="text.secondary">No earlier summaries in this tab.</Typography>
              )}
            </Box>
          )
        ) : (
          <>
            {manual && (
              <>
                <Typography>
                  Which task takes the most time? Consider a simpler process before adding AI.
                </Typography>
                <Next href={route(id, 'plan')}>Plan a step myself</Next>
              </>
            )}
            <Box>
              {list.map((x, i) => (
                <Row
                  key={i}
                  title={title(x)}
                  hint={value(x)}
                  icon={<IconBulb />}
                  href={route(id, 'opportunity', itemKey(x, i, list), view)}
                />
              ))}
            </Box>
          </>
        )}
      </Split>
    </ReviewPage>
  );
}
