import type {
  AIRecommendation,
  NotificationDelivery,
  ScannerAdminHealth,
  SupportRequest,
  ProductProfile,
} from '../types';

import { productName, ref } from './data';
import { human } from './presentation';

export function problems(
  health: ScannerAdminHealth | undefined,
  products: ProductProfile[] | undefined,
  support: SupportRequest[],
  deliveries: NotificationDelivery[],
  events: AIRecommendation[]
) {
  const issues: {
    title: string;
    sub: string;
    status: string;
    href: string;
    action: string;
    area: 'scan' | 'support' | 'ai' | 'delivery';
    reason: string;
    priority: number;
  }[] = [];
  const link = (path: string, id: string) =>
    path + '&from=overview&record=' + encodeURIComponent(id);
  for (const job of health?.recentJobs || []) {
    const run = job.scanRun;
    if ((run?.status || job.status) !== 'FAILED') continue;
    if (
      run &&
      health?.recentJobs.some(
        j =>
          j.scanRun?.comparisonBaseRunId === run.id &&
          j.scanRun.depth === run.depth &&
          j.scanRun.scanSourceId === run.scanSourceId &&
          ['QUEUED', 'RUNNING', 'COMPLETED'].includes(j.scanRun.status)
      )
    )
      continue;
    const name = productName(products, run?.productProfileId || job.productProfileId);
    issues.push({
      title: name + ' review failed',
      area: 'scan',
      priority: 1,
      sub: 'Run ' + ref(job.scanRunId) + ' · ' + human(run?.depth),
      reason:
        run?.failureSummary ||
        job.failureSummary ||
        'The review could not finish. Check the run before trying again.',
      status: 'FAILED',
      action: 'Review failure',
      href: link('/admin/scanners?view=runs', job.id),
    });
  }
  for (const item of health?.recentImports || []) {
    if (item.status === 'FAILED')
      issues.push({
        title: 'Report import failed',
        area: 'scan',
        priority: 3,
        sub: productName(products, item.productProfileId) + ' · ' + human(item.provider),
        reason: item.errorSummary || 'The report must be resent from its original source.',
        status: item.status,
        action: 'Review import',
        href: link('/admin/scanners?view=runs', 'import:' + item.id),
      });
  }
  for (const r of support) {
    if (['RESOLVED', 'CANCELLED'].includes(r.status) || r.slaStatus === 'RESOLVED') continue;
    if (r.priority !== 'URGENT' && !['OVERDUE', 'DUE_SOON', 'ESCALATED'].includes(r.slaStatus))
      continue;
    issues.push({
      title: r.title,
      area: 'support',
      priority: r.slaStatus === 'ESCALATED' ? 0 : r.slaStatus === 'DUE_SOON' ? 5 : 2,
      sub: (r.workspace?.name || r.team?.name || 'Support') + ' · Request ' + ref(r.id),
      reason: r.description || 'Check the response deadline and who is handling this request.',
      status: r.slaStatus === 'ON_TRACK' ? r.priority : r.slaStatus,
      action: 'Review request',
      href: link('/dashboard?view=alerts', r.id),
    });
  }
  for (const d of deliveries) {
    if (d.status === 'FAILED')
      issues.push({
        title: d.notificationTitle + ' was not delivered',
        area: 'delivery',
        priority: 3,
        sub: human(d.channel) + ' · Delivery ' + ref(d.id),
        reason: d.lastError || 'Check the recipient and delivery provider.',
        status: d.status,
        action: 'Review delivery',
        href: link('/dashboard?view=operations', d.id),
      });
  }
  // The audit endpoint is historical. Surface only the latest decision per source and type.
  const seen = new Set<string>();
  for (const e of [...events].sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || '')
  )) {
    const key = [e.sourceEntityType, e.sourceEntityId || e.id, e.recommendationType].join(':');
    if (seen.has(key)) continue;
    seen.add(key);
    if (e.fallback)
      issues.push({
        title: 'AI suggestion unavailable',
        area: 'ai',
        priority: 4,
        sub: [
          products?.find(p => p.id === e.sourceEntityId)?.name,
          human(e.recommendationType),
          'Event ' + ref(e.id),
        ]
          .filter(Boolean)
          .join(' · '),
        reason: e.fallbackReason || 'A fallback was recorded instead of an AI answer.',
        status: 'Fallback',
        action: 'Review suggestion',
        href: link('/admin/recommendations?view=events', e.id),
      });
  }
  return issues.sort((a, b) => a.priority - b.priority);
}
