import { Alert, Button } from '@mui/material';
import { IconMail, IconMessage, IconBell } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { postJson } from '../api';
import type {
  NotificationDelivery,
  NotificationSummary,
  NotificationDeliveryConfig,
  NotificationDeliveryRun,
  SupportSlaRun,
  SupportRequest,
} from '../types';

import { useRecords } from './data';
import { useAdminPath, Records } from './Records';
import { Confirm, Heading, Missing, Load, Note, Facts, More, date } from './UI';

export function Communication() {
  const { view } = useAdminPath();
  return view === 'alerts' ? (
    <Support />
  ) : view === 'operations' ? (
    <Deliveries />
  ) : (
    <Notifications />
  );
}

function useBatch<T>(url: string) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const batch = useMutation({
    mutationFn: () => postJson<T, object>(url, {}),
    onSettled: () => setOpen(false),
    onSuccess: async () => {
      await Promise.all(
        ['commerce-support-requests', 'notification-summary', 'notification-deliveries'].map(key =>
          client.invalidateQueries({ queryKey: [key] })
        )
      );
    },
  });
  return { open, setOpen, batch };
}
function Support() {
  const q = useRecords<SupportRequest[]>('commerce-support-requests', '/commerce/support-requests');
  const { id, detail, list, overview, overviewLabel, fromOverview } = useAdminPath();
  const r = q.data?.find(i => i.id === id);
  const { batch, open, setOpen } = useBatch<SupportSlaRun>('/commerce/support-requests/sla/run');
  const result = batch.data;
  return (
    <Load sources={{ support: q }}>
      <Heading
        title={id ? r?.title || 'Support request' : 'Support'}
        back={id && !fromOverview ? list : overview}
        label={id && !fromOverview ? 'Support' : overviewLabel}
      />
      {result && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Platform check: {result.scannedCount} checked, {result.updatedCount} updated,{' '}
          {result.escalatedCount} escalated, {result.dueSoonCount} due soon.
        </Alert>
      )}
      {batch.error && (
        <Alert severity="error">Deadline check failed. Refresh support before trying again.</Alert>
      )}
      {id ? (
        r ? (
          <>
            <Note
              title={r.workspace?.name || 'Support request'}
              status={r.slaStatus}
              tone={['OVERDUE', 'ESCALATED'].includes(r.slaStatus) ? 'warning' : 'neutral'}
            >
              {r.description}
            </Note>
            <Facts
              items={{
                Status: r.status,
                Priority: r.priority,
                'Assigned team': r.team?.name,
                'Opened by': r.openedBy?.email,
                Due: date(r.dueOn),
                'Last checked': date(r.lastSlaCheckAt),
                'Last escalation': date(r.escalatedAt),
                Escalations: r.escalationCount,
                Resolution: r.resolution,
                'Resolved at': date(r.resolvedAt),
              }}
            />
          </>
        ) : (
          !q.isLoading && <Missing />
        )
      ) : (
        <Records
          title="Requests"
          filterLabel="Deadline"
          rows={(q.data || []).map(i => ({
            title: i.title,
            sub: [i.workspace?.name, i.status, i.priority].filter(Boolean).join(' · '),
            status: i.slaStatus,
            id: i.id,
            meta: date(i.dueOn),
            icon: <IconMessage />,
            href: detail(i.id),
          }))}
        />
      )}
      {!q.error && q.data && (!id || r) && (
        <Button variant="outlined" sx={{ mt: 2 }} onClick={() => setOpen(true)}>
          Check all deadlines
        </Button>
      )}
      {open && (
        <Confirm
          title="Check all support deadlines?"
          action="Run deadline check"
          onClose={() => setOpen(false)}
          pending={batch.isPending}
          onAccept={() => batch.mutate()}
        >
          This checks open requests across all products and may escalate overdue requests. It will
          not reply to a founder or resolve a request.
        </Confirm>
      )}
    </Load>
  );
}
function Deliveries() {
  const q = useRecords<NotificationDelivery[]>(
    'notification-deliveries',
    '/notifications/deliveries'
  );
  const config = useRecords<NotificationDeliveryConfig>(
    'notification-delivery-config',
    '/notifications/deliveries/config'
  );
  const { id, detail, list, overview, overviewLabel, fromOverview } = useAdminPath();
  const r = q.data?.find(i => i.id === id);
  const c = config.data;
  const { batch, open, setOpen } = useBatch<NotificationDeliveryRun>(
    '/notifications/deliveries/dispatch'
  );
  const result = batch.data;
  return (
    <Load sources={{ deliveries: q, configuration: config }}>
      <Heading
        title={id ? r?.notificationTitle || 'Delivery' : 'Notification deliveries'}
        back={id && !fromOverview ? list : overview}
        label={id && !fromOverview ? 'Deliveries' : overviewLabel}
      />
      {result && (
        <Alert severity={result.failedCount ? 'warning' : 'info'}>
          Last batch: {result.scannedCount} checked, {result.sentCount} dispatched,{' '}
          {result.failedCount} failed, {result.skippedCount} skipped. Dispatch does not confirm
          receipt.
        </Alert>
      )}
      {batch.error && (
        <Alert severity="error">
          Dispatch failed. Check current deliveries before trying again.
        </Alert>
      )}
      {id ? (
        r ? (
          <>
            <Note
              title={r.channel + ' delivery'}
              status={r.status}
              tone={r.status === 'FAILED' ? 'warning' : 'neutral'}
            >
              {r.lastError || r.notificationTitle}
            </Note>
            <Facts
              items={{
                Recipient: r.recipient?.email,
                Provider: r.provider,
                Attempts: r.attemptCount,
                'Last update': date(r.updatedAt),
                Receipt:
                  r.status === 'SENT'
                    ? r.provider === 'audit-log'
                      ? 'Logged only'
                      : 'Not confirmed'
                    : undefined,
                'Next attempt': date(r.nextAttemptAt),
                'Delivered at': date(r.deliveredAt),
                'Message ID': r.providerMessageId,
              }}
            />
            {r.status === 'FAILED' && (
              <Alert severity="info">
                Check the destination and provider. Dispatching pending notifications will not
                resend a failed delivery.
              </Alert>
            )}
          </>
        ) : (
          !q.isLoading && <Missing />
        )
      ) : (
        <>
          <Records
            title="Recent deliveries"
            rows={(q.data || []).map(i => ({
              title: i.notificationTitle,
              sub:
                i.channel + ' · ' + (i.recipient?.email || i.provider || 'Recipient unavailable'),
              status: i.status,
              id: i.id,
              meta: date(i.createdAt),
              icon: <IconMail />,
              href: detail(i.id),
            }))}
          />
          {c && !config.error && (
            <>
              <More title="Delivery settings">
                <Facts
                  items={{
                    Enabled: c.enabled,
                    Scheduler: c.schedulerEnabled,
                    Email: c.emailProviderConfigured ? c.emailProvider : 'Not configured',
                    'Email enabled': c.emailEnabled,
                    Push: c.pushProviderConfigured ? c.pushProvider : 'Not configured',
                    'Push enabled': c.pushEnabled,
                    'Batch size': c.batchSize,
                    'Maximum attempts': c.maxAttempts,
                    'Retry delay (s)': c.retryDelaySeconds,
                  }}
                />
              </More>
              {c.enabled ? (
                <Button
                  variant="outlined"
                  sx={{ mt: 2 }}
                  disabled={!!q.error || q.isLoading}
                  onClick={() => setOpen(true)}
                >
                  Review pending batch
                </Button>
              ) : (
                <Alert severity="info">Delivery is disabled.</Alert>
              )}
            </>
          )}
        </>
      )}
      {open && c && (
        <Confirm
          title="Process pending notifications?"
          action="Send pending batch"
          pending={batch.isPending}
          onClose={() => setOpen(false)}
          onAccept={() => batch.mutate()}
        >
          Up to {c.batchSize} eligible notifications across all products may be sent. Filters do not
          limit this batch. Failed deliveries are not included.
        </Confirm>
      )}
    </Load>
  );
}
function Notifications() {
  const q = useRecords<NotificationSummary>('notification-summary', '/notifications/summary');
  const { id, detail, list, overview, overviewLabel, fromOverview } = useAdminPath();
  const r = q.data?.latest.find(i => i.id === id);
  return (
    <Load sources={{ notifications: q }}>
      <Heading
        title={id ? r?.title || 'Notification' : 'Notifications'}
        back={id && !fromOverview ? list : overview}
        label={id && !fromOverview ? 'Notifications' : overviewLabel}
      />
      {id ? (
        r ? (
          <Facts
            items={{
              Message: r.body,
              Workspace: r.workspace?.name,
              Priority: r.priority,
              Status: r.status,
              Received: date(r.createdAt),
            }}
          />
        ) : (
          !q.isLoading && <Missing />
        )
      ) : (
        <Records
          title="Recent activity"
          rows={(q.data?.latest || []).map(n => ({
            id: n.id,
            title: n.title,
            sub: n.workspace?.name,
            href: detail(n.id),
            status: n.priority,
            meta: date(n.createdAt),
            icon: <IconBell />,
          }))}
          filterLabel="Priority"
        />
      )}
    </Load>
  );
}
