'use client';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import {
  IconAlertTriangle,
  IconChecklist,
  IconClipboardCheck,
  IconClock,
  IconFileDescription,
  IconHistory,
  IconPlus,
  IconScan,
  IconSparkles,
} from '@tabler/icons-react';
import Link from 'next/link';
import { ReviewPage, Split, Focus, Next, Row } from './technical/ReviewLayout';
import { FindingRow } from './technical/Findings';
import {
  blocker,
  fixed,
  open,
  isActive,
  latestReview,
  runTitle,
  type ReviewLinks,
} from './technical/reviews';
import useCodeAccess from './technical/useCodeAccess';
import type { ProductScannerSummary, ScannerRiskThread as Risk, ProjectWorkspace } from './types';

export default function OwnerWorkspaceScannersOverview({
  summary,
  links,
  risks,
  spaces,
  unavailable,
}: {
  summary: ProductScannerSummary;
  links: ReviewLinks;
  risks: Risk[];
  spaces: ProjectWorkspace[];
  unavailable: boolean;
}) {
  const {
    first,
    options,
    reconnect,
    lostPrivate,
    unavailable: offline,
    repos,
  } = useCodeAccess(summary.product.id, !!summary.ownerReviewEnabled, true);
  const latest = summary.recentRuns[0];
  const live = summary.recentRuns.filter(isActive);
  const reports = summary.ownerReviewEnabled
    ? options.data?.recent.filter(item => item.archived || item.expiresAt > Date.now()) || []
    : [];
  const pending = reports.find(r => r.started && !r.outcome && !r.archived);
  const top = risks.find(open);
  const opened = risks.filter(open).length;
  const urgent = risks.filter(blocker).length;
  const review = latestReview(summary);
  const incomplete = latest && review?.incomplete;
  const missing =
    unavailable || (!risks.length && !!(summary.counts?.open || summary.findings.length));
  const empty = !latest && !risks.length && !missing;
  const next = summary.ownerReviewEnabled && first ? links.ai : links.setup;
  const reviewLink =
    links.ai + (reconnect ? '&connect=' + (lostPrivate ? 'private' : 'github') : '');
  const title = review
    ? review.context
    : first
      ? [first.name, first.branch, first.revision?.slice(0, 7)].filter(Boolean).join(' · ')
      : summary.product.name;
  const current = live[0];
  const sample = risks.filter(r => open(r) && r !== top).slice(0, 2);
  const lastReport = reports[0];
  const change = risks.filter(r => r.currentState === 'RETURNED').length;
  const restricted =
    summary.ownerReviewEnabled && (offline || repos.isError || reconnect || lostPrivate);
  const aside = (
    <>
      <Typography variant="h4" component="h2">
        {latest ? 'Latest checks' : 'Review options'}
      </Typography>
      {latest && (
        <Box>
          <Typography fontWeight={600}>
            {latest.runtimeTargetUrl || latest.containerImageRef || runTitle(latest, summary)}
          </Typography>
          <Typography mt={1} color={incomplete ? 'warning.dark' : 'text.primary'}>
            {review?.label}
          </Typography>
          <Button component={Link} href={links.run(latest.id)} sx={{ px: 0 }}>
            Review details
          </Button>
        </Box>
      )}
      {!missing && risks.length > 0 && (
        <Typography variant="body2">
          {opened} open · {risks.filter(fixed).length} fixed
          {change ? ' · ' + change + ' returned' : ''}
        </Typography>
      )}
      <Box>
        {summary.ownerReviewEnabled && (
          <Row
            href={links.ai}
            icon={<IconSparkles size={19} />}
            title="Code & AI reviews"
            hint={
              first
                ? first.name + ' · ' + first.branch
                : reports.length
                  ? reports.length + ' saved · Review code or findings'
                  : 'GitHub and optional second opinions'
            }
          />
        )}
        <Row
          href={links.coverage}
          icon={<IconClipboardCheck size={19} />}
          title="Checks & evidence"
          hint="Scanner coverage and reports"
        />
        <Row
          href={links.history}
          icon={<IconHistory size={19} />}
          title="Review history"
          hint="Earlier results and changes"
        />
        <Row
          href={links.evidence}
          icon={<IconFileDescription size={19} />}
          title="Evidence library"
          hint="Sources, saved files and exports"
        />
        <Row
          href={links.settings}
          icon={<IconScan size={19} />}
          title="Review settings"
          hint="Sources, imports and schedules"
        />
      </Box>
    </>
  );
  return (
    <ReviewPage
      parent={links.product}
      back="Product Details"
      title="Technical reviews"
      sub={title}
      action={
        (!empty || next === links.ai || lastReport) &&
        !current && (
          <Button
            component={Link}
            variant="outlined"
            startIcon={<IconPlus size={17} />}
            href={links.setup}
          >
            {empty ? 'Automated checks' : 'New review'}
          </Button>
        )
      }
    >
      {restricted && (
        <Alert
          severity="warning"
          action={
            <Button component={Link} href={reviewLink}>
              {reconnect || lostPrivate ? 'Reconnect' : 'Check access'}
            </Button>
          }
        >
          {reconnect || lostPrivate
            ? 'GitHub access needs attention.'
            : 'Repository status unavailable.'}{' '}
          Saved reports stay available.
        </Alert>
      )}
      <Split aside={aside}>
        {current ? (
          <Focus
            kicker={
              <>
                <IconClock size={18} />
                Review in progress
              </>
            }
            title={
              current.status === 'QUEUED'
                ? 'Waiting to start'
                : 'Checking ' + runTitle(current, summary)
            }
          >
            <Typography>Results can change until the checks finish.</Typography>
            <Next href={links.history}>Follow progress</Next>
          </Focus>
        ) : pending ? (
          <Focus
            kicker={
              <>
                <IconSparkles size={18} />
                AI review in progress
              </>
            }
            title="Your review is still running"
          >
            <Next href={links.aiReport(pending.ref)}>Follow AI review</Next>
          </Focus>
        ) : null}
        {incomplete && (
          <Alert
            severity="warning"
            action={
              <Button component={Link} href={links.run(latest.id)}>
                Details
              </Button>
            }
          >
            Latest review{' '}
            {latest.status === 'FAILED'
              ? 'failed'
              : latest.status === 'CANCELED'
                ? 'was cancelled'
                : 'is incomplete'}
            . Missing checks do not confirm fixes.
          </Alert>
        )}
        {top && !unavailable ? (
          <Focus
            tone={urgent ? 'error' : undefined}
            kicker={
              <>
                <IconAlertTriangle size={18} />
                {urgent
                  ? urgent + ' launch blocker' + (urgent === 1 ? '' : 's')
                  : 'Next improvement'}
              </>
            }
            title={top.title}
          >
            {(top.businessRisk || top.description) && (
              <Typography
                sx={{
                  display: '-webkit-box',
                  WebkitLineClamp: 3,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}
              >
                {top.businessRisk || top.description}
              </Typography>
            )}
            {current || pending ? (
              <Button component={Link} href={links.finding(top.id)}>
                Open finding
              </Button>
            ) : (
              <Next href={links.finding(top.id) + '&origin=home'}>
                {urgent ? 'Review blocker' : 'Review finding'}
              </Next>
            )}
          </Focus>
        ) : missing ? (
          <Alert
            severity="info"
            action={
              <Button component={Link} href={links.groups}>
                Saved results
              </Button>
            }
          >
            Check individual reports while current findings are unavailable.
          </Alert>
        ) : (
          !current &&
          !pending && (
            <Focus
              kicker={
                <>
                  <IconChecklist size={18} />
                  {empty
                    ? lastReport
                      ? 'Saved AI review'
                      : 'Not reviewed yet'
                    : 'Latest findings'}
                </>
              }
              title={
                empty
                  ? lastReport
                    ? 'Open your last AI review'
                    : 'What could get in the way of launch?'
                  : incomplete
                    ? 'Review the missing checks'
                    : 'No open findings in the recorded checks'
              }
            >
              <Typography>
                {empty
                  ? lastReport
                    ? 'AI advice is separate from verified checks.'
                    : 'Choose which parts of your product to review. Nothing runs until you confirm.'
                  : 'Coverage applies only to the sources and checks that ran.'}
              </Typography>
              <Next
                href={empty ? (lastReport ? links.aiReport(lastReport.ref) : next) : links.coverage}
              >
                {empty
                  ? lastReport
                    ? 'Open report'
                    : next === links.ai
                      ? 'Review connected code'
                      : 'Choose checks'
                  : 'Check coverage'}
              </Next>
            </Focus>
          )
        )}

        {!empty && risks.length > 0 && (
          <>
            <Stack
              direction="row"
              alignItems="center"
              flexWrap="wrap"
              justifyContent="space-between"
            >
              <Typography component="h2" variant="h4">
                Findings
              </Typography>
              <Button component={Link} href={links.list()}>
                {unavailable ? 'View findings' : 'View all ' + risks.length}
              </Button>
            </Stack>
            <Box>
              {(sample.length ? sample : risks.filter(r => !open(r)).slice(0, 2)).map(r => (
                <FindingRow
                  key={r.id}
                  risk={r}
                  href={links.finding(r.id) + '&origin=home'}
                  spaces={spaces}
                  compact
                />
              ))}
            </Box>
          </>
        )}
      </Split>
    </ReviewPage>
  );
}
