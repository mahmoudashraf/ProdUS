import { Button, Stack, Typography } from '@mui/material';
import { IconClipboardCheck, IconFlag, IconUserPlus } from '@tabler/icons-react';
import Link from 'next/link';
import { last, pathFor, type Journey } from '../journey/journey';
import { noteHeading, taskSummary, type Note } from './reviewNotes';
import { reviewsFor } from './reviews';
import { Row } from './ReviewLayout';

export function WorkPriority({
  note,
  product,
  onPlan,
}: {
  note: Note;
  product: string;
  onPlan?: () => void;
}) {
  const href = reviewsFor(product).note(note.id) + '&origin=' + (onPlan ? 'product' : 'plan');
  return (
    <Stack
      gap={1.2}
      sx={{
        p: { xs: 1.8, md: 2.5 },
        minWidth: 0,
        border: 1,
        borderLeft: 4,
        borderColor: 'divider',
        borderLeftColor: 'success.main',
        borderRadius: '7px',
        overflowWrap: 'anywhere',
      }}
    >
      <Stack direction="row" gap={1} alignItems="center" color="success.dark">
        <IconClipboardCheck size={19} />
        <Typography variant="body2" fontWeight={700}>
          {onPlan ? 'Next in your action plan' : 'Agreed work'}
        </Typography>
      </Stack>
      <Stack direction={{ xs: 'column', md: 'row' }} gap={2} alignItems={{ md: 'center' }}>
        <Stack flex={1} minWidth={0} gap={0.8}>
          <Typography
            component="h2"
            variant="h3"
            sx={{ fontSize: { xs: 19, md: 22 }, lineHeight: 1.3 }}
          >
            {noteHeading(note)}
          </Typography>
          <Typography color="text.secondary">{taskSummary(note)}</Typography>
        </Stack>
        {onPlan ? (
          <Button variant="contained" onClick={onPlan} sx={{ minHeight: 44 }}>
            Open action plan
          </Button>
        ) : (
          <Button variant="contained" component={Link} href={href} sx={{ minHeight: 44 }}>
            Open finding
          </Button>
        )}
      </Stack>
      {onPlan && (
        <Stack direction="row" flexWrap="wrap" gap={1}>
          <Button component={Link} href={href}>
            Review finding
          </Button>
          <Button
            component={Link}
            href={href + '&task=help'}
            startIcon={<IconUserPlus size={17} />}
          >
            Get expert help
          </Button>
          <Button component={Link} href={reviewsFor(product).list()}>
            All findings
          </Button>
        </Stack>
      )}
    </Stack>
  );
}

export function LaunchLink({ j, from }: { j: Journey | undefined; from: 'product' | 'plan' }) {
  if (!j?.id || !j.product || !last(j, 'goal') || j.closed) return null;
  const scope = j.releaseScope;
  const checks = j.outstanding?.length;
  const blocked = scope?.blockers;
  const label = j.scopeChanged
    ? 'Review changed scope'
    : !j.recovery?.confirmed
      ? 'Recovery not confirmed for this version'
      : j.readiness?.proceed
        ? 'Ready for your decision'
        : 'Recovery confirmed';
  return (
    <Row
      icon={<IconFlag size={20} />}
      title="Launch decision"
      href={pathFor(j.product) + '?step=decision&from=' + from}
      hint={[
        label,
        blocked && blocked + ' open blocker' + (blocked === 1 ? '' : 's'),
        checks && checks + ' check' + (checks === 1 ? '' : 's') + ' left',
        scope?.revisions.map(r => r.slice(0, 7)).join(', '),
      ]
        .filter(Boolean)
        .join(' · ')}
    />
  );
}
