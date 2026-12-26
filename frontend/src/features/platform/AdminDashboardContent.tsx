'use client';
import { IconButton, Tooltip, Box, Stack, Typography } from '@mui/material';
import {
  IconBell,
  IconClock,
  IconMail,
  IconMessage,
  IconRefresh,
  IconScan,
  IconSparkles,
} from '@tabler/icons-react';

import { Communication } from './admin/Communication';
import { useHealth, useProducts, useRecords, productName } from './admin/data';
import Portfolio from './admin/Portfolio';
import { problems } from './admin/queue';
import { Records, useAdminPath } from './admin/Records';
import { Heading, Note, Load, Row, Section, Next, date, human } from './admin/UI';
import type {
  AIRecommendation,
  NotificationSummary,
  NotificationDelivery,
  SupportRequest,
} from './types';

export default function AdminDashboardContent() {
  const { view } = useAdminPath();
  if (['pipeline', 'ai', 'teams'].includes(view)) return <Portfolio />;
  if (['operations', 'notifications', 'alerts'].includes(view)) return <Communication />;
  return <Overview />;
}
const icons = {
  scan: <IconScan />,
  support: <IconMessage />,
  ai: <IconSparkles />,
  delivery: <IconMail />,
};
function Overview() {
  const { view, get } = useAdminPath();
  const health = useHealth(),
    products = useProducts();
  const support = useRecords<SupportRequest[]>(
    'commerce-support-requests',
    '/commerce/support-requests'
  );
  const events = useRecords<AIRecommendation[]>('ai-recommendations', '/ai/recommendations');
  const notifications = useRecords<NotificationSummary>(
    'notification-summary',
    '/notifications/summary'
  );
  const deliveries = useRecords<NotificationDelivery[]>(
    'notification-deliveries',
    '/notifications/deliveries'
  );
  const sources = {
    scans: health,
    products,
    support,
    suggestions: events,
    notifications,
    deliveries,
  };
  const queries = Object.values(sources);
  const incomplete = queries.some(q => q.error);
  const loading = queries.some(q => q.isLoading);
  const issues = problems(
    health.error ? undefined : health.data,
    products.data,
    support.error ? [] : support.data || [],
    deliveries.error ? [] : deliveries.data || [],
    events.error ? [] : events.data || []
  );
  const [top, ...rest] = issues;
  const active =
    health.data?.recentJobs.filter(
      j => j.scanRun?.comparisonBaseRunId && ['QUEUED', 'RUNNING'].includes(j.scanRun.status)
    ) || [];
  const refresh = (
    <Tooltip title="Refresh">
      <IconButton
        aria-label="Refresh"
        sx={{ width: 44, height: 44 }}
        onClick={() => queries.forEach(q => q.refetch())}
        disabled={queries.some(q => q.isFetching)}
      >
        <IconRefresh size={21} />
      </IconButton>
    </Tooltip>
  );
  const rows = issues.map(e => ({ ...e, id: e.href, icon: icons[e.area], group: human(e.area) }));
  if (view === 'issues')
    return (
      <Load sources={sources}>
        <Heading title="Recent issues" />
        <Records
          title="All issues"
          filterLabel="Area"
          rows={rows.map(r => ({
            ...r,
            href: r.href.replace(
              'from=overview',
              'from=issues&queuePage=' +
                encodeURIComponent(get('page')) +
                '&area=' +
                encodeURIComponent(get('filter'))
            ),
          }))}
          empty={incomplete ? 'Some sources could not load.' : 'No recent issues.'}
        />
      </Load>
    );
  return (
    <Load sources={sources}>
      <Heading title="What needs attention?" back="" action={refresh} />
      {top ? (
        <Note
          title={top.title}
          status={human(top.area) + ' · ' + top.status}
          tone="warning"
          action={<Next href={top.href}>{top.action}</Next>}
        >
          {top.reason}
          <Box sx={{ mt: 1, fontSize: 13, color: 'text.secondary' }}>{top.sub}</Box>
        </Note>
      ) : !loading && !incomplete && !active.length ? (
        <Note title="No issues in recent records" tone="success" status="Checked">
          No urgent support requests or recent failures in the records available.
        </Note>
      ) : null}
      {!!rest.length && (
        <Section
          title="Also needs attention"
          action={
            rest.length > 4 ? (
              <Next href="/dashboard?view=issues">All issues ({issues.length})</Next>
            ) : null
          }
        >
          {rows.slice(1, 5).map(e => (
            <Row key={e.href} {...e} />
          ))}
        </Section>
      )}
      {!!active.length && (
        <Section title="Follow-up reviews in progress">
          {active.slice(0, 3).map(j => (
            <Row
              key={j.id}
              href={'/admin/scanners?view=runs&from=overview&record=' + encodeURIComponent(j.id)}
              title={productName(products.data, j.productProfileId)}
              sub={'Compared with ' + j.scanRun?.comparisonBaseRunId?.slice(0, 8)}
              status={j.scanRun?.status}
              icon={<IconClock />}
            />
          ))}
        </Section>
      )}
      <Section title="Recent activity">
        {notifications.data?.latest.slice(0, 3).map(n => (
          <Row
            key={n.id}
            href={'/dashboard?view=notifications&from=overview&record=' + encodeURIComponent(n.id)}
            title={n.title}
            sub={n.workspace?.name}
            meta={date(n.createdAt)}
            icon={<IconBell />}
          />
        ))}
        {notifications.data && !notifications.data.latest.length && (
          <Typography color="text.secondary">No recent notifications.</Typography>
        )}
      </Section>
      <Stack
        direction="row"
        alignItems="center"
        spacing={1}
        sx={{ mt: 3, color: 'text.secondary' }}
      >
        <Typography variant="caption">
          Recent history includes up to 12 scanner jobs, 12 imports and 100 deliveries.
        </Typography>
      </Stack>
    </Load>
  );
}
