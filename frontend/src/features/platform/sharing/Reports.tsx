import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import {
  IconBook,
  IconCalendar,
  IconFileText,
  IconHistory,
  IconRefresh,
} from '@tabler/icons-react';
import Link from 'next/link';

import { demoCapabilities } from '@/config/demoCapabilities';

import { paths } from '../delivery/model';
import { reviewsFor } from '../technical/reviews';
import { Focus, Next, ReviewPage, Row } from '../technical/ReviewLayout';
import type { LaunchReadinessReport } from '../types';

import { coverage, dateText, reportDetail, type Route } from './model';

export function ReportSummary({
  r,
  item,
  full = false,
  older = false,
}: {
  r: Route;
  item: LaunchReadinessReport | null;
  full?: boolean;
  older?: boolean;
}) {
  const viaReport = full ? 'yes' : '';
  const edit = r.to('create', { viaReport });
  const save = r.to('generate', { viaReport });
  if (!item)
    return (
      <Focus
        kicker={
          <>
            <IconFileText size={17} />
            {r.report}
          </>
        }
        title={r.space ? 'No workspace report yet' : 'No product report yet'}
      >
        <Typography>
          Save a dated summary of what’s been checked and what’s still unknown. This won’t run a
          review or share anything.
        </Typography>
        <Stack direction={{ xs: 'column', sm: 'row' }} gap={1}>
          <Next href={save}>Prepare first report</Next>
          {!r.space && demoCapabilities.publicLinks && (
            <Button component={Link} href={edit}>
              Share just the product summary
            </Button>
          )}
        </Stack>
      </Focus>
    );
  const checked = coverage(item);
  const unknown = checked === undefined;
  const label = unknown
    ? 'Check coverage not recorded'
    : checked
      ? item.statusLabel
      : 'Checks incomplete';
  const summary = unknown
    ? 'This older report does not say which checks ran. Use a new report for a launch decision.'
    : reportDetail(item.statusLabel, item.summary, item.shipConfidenceScore);
  return (
    <Stack gap={2}>
      {older && (
        <Alert
          severity="warning"
          action={
            <Button component={Link} href={r.to('report', { snapshot: '', shareFrom: '' })}>
              Latest report
            </Button>
          }
        >
          Earlier snapshot. Newer results are available.
        </Alert>
      )}
      <Focus
        kicker={
          <>
            <IconCalendar size={17} />
            {r.report} · {dateText(item.createdAt)} · v{item.reportVersion}
          </>
        }
        title={label}
        tone={
          unknown || !checked ? 'warning' : item.statusLabel === 'Not ready' ? 'error' : undefined
        }
      >
        <Typography sx={{ maxWidth: 660 }}>
          {summary}
          {checked && Number.isFinite(item.shipConfidenceScore)
            ? ' Scan score: ' + item.shipConfidenceScore + '/100.'
            : ''}
        </Typography>
        {!full && !unknown && item.nextOwnerDecision && (
          <Typography sx={{ maxWidth: 660 }} fontWeight={600}>
            {item.nextOwnerDecision}
          </Typography>
        )}
        {r.space && (
          <Typography variant="body2">
            This report covers {r.name} only, not the whole product.
          </Typography>
        )}
        <Stack direction={{ xs: 'column', sm: 'row' }} gap={1} flexWrap="wrap">
          {demoCapabilities.publicLinks && <Next href={edit}>Choose what to share</Next>}
          {!full ? (
            <Button
              component={Link}
              variant={demoCapabilities.publicLinks ? 'text' : 'contained'}
              startIcon={<IconBook size={17} />}
              href={r.to('report')}
            >
              Read full report
            </Button>
          ) : (
            !older && (
              <Button startIcon={<IconRefresh size={17} />} component={Link} href={save}>
                New snapshot
              </Button>
            )
          )}
        </Stack>
      </Focus>
    </Stack>
  );
}
export function FullReport({
  r,
  productId,
  item,
  older,
}: {
  r: Route;
  productId: string;
  item: LaunchReadinessReport | null;
  older: boolean;
}) {
  const w = paths(productId, r.spaceId);
  const handoff = r.space && r.from === 'handoff',
    ready = r.space && r.from === 'readiness',
    history = r.from === 'history';
  const back = handoff
    ? 'Handoff'
    : ready
      ? 'Readiness and reports'
      : history
        ? 'Saved snapshots'
        : 'Sharing and reports';
  const parent = handoff
    ? w.finish
    : ready
      ? w.proof('readiness')
      : history
        ? r.to('history', { snapshot: '' })
        : r.home;
  return (
    <ReviewPage
      title={r.report}
      back={back}
      parent={parent}
      sub={r.name}
      action={
        <Button component={Link} href={r.to('reports', { viaReport: 'yes' })}>
          Change report
        </Button>
      }
    >
      <ReportSummary r={r} item={item} older={older} full />
      {item && (
        <>
          {coverage(item) !== undefined && item.nextOwnerDecision && (
            <Box>
              <Typography variant="h4">
                {older ? 'Next decision at the time' : 'Next decision'}
              </Typography>
              <Typography mt={1}>{item.nextOwnerDecision}</Typography>
            </Box>
          )}
          <Box>
            {(
              [
                ['What looks supported', item.readyItems],
                ['Diagnosis notes', item.riskItems],
                ['Services in this report', item.selectedServices],
                ['Evidence collected', item.proofCollected],
                ['Missing evidence', item.proofMissing],
              ] as const
            ).map(([label, list]) => (
              <Box
                component="details"
                key={label}
                sx={{ borderTop: 1, borderColor: 'divider', py: 0.75 }}
              >
                <summary>
                  {label} ({list.length})
                </summary>
                {list.length ? (
                  <ul>
                    {list.map(t => (
                      <li key={t}>
                        <Typography>{t}</Typography>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Typography>Nothing recorded in this report.</Typography>
                )}
              </Box>
            ))}
          </Box>
          <Box>
            <Row
              title="View current findings"
              href={r.space ? w.findings : reviewsFor(productId).list('Open')}
              icon={<IconFileText />}
              hint={r.space ? 'Assigned to this workspace' : 'Across this product'}
            />
            <Row
              title="Saved snapshots"
              href={r.to('history', { viaReport: 'yes' })}
              icon={<IconHistory />}
              hint={r.name}
            />
          </Box>
        </>
      )}
    </ReviewPage>
  );
}
