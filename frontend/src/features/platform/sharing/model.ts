import type { ShareJourneyView } from '../ownerWorkspaceJourneyConfig';
import type { ShareExpiryMode } from '../ownerWorkspaceShareOptions';
import type {
  LaunchReadinessReport,
  ProductShareLink,
  ProductShareLinkRequest,
  ProductShareSection,
  ProductShareAudience,
  PublicProductShare,
  ProjectWorkspace,
  ProductProfile,
} from '../types';

export type Draft = {
  title: string;
  audience: ProductShareAudience;
  visibleSections: ProductShareSection[];
  expiry: ShareExpiryMode;
  date: string;
  ownerNote: string;
  viewerActionLabel: string;
  viewerActionUrl: string;
};
export const initialDraft: Draft = {
  title: '',
  audience: 'PUBLIC_SUMMARY',
  visibleSections: ['PRODUCT_SUMMARY'],
  expiry: '7',
  date: '',
  ownerNote: '',
  viewerActionLabel: '',
  viewerActionUrl: '',
};
export type Preview = { page: PublicProductShare; version: string };
export function dateText(value?: string) {
  const date = new Date(value || '');
  return Number.isFinite(date.getTime())
    ? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : 'Date unavailable';
}
export function linkState(link: ProductShareLink) {
  if (link.revokedAt) return 'Revoked';
  if (link.expiresAt && Date.parse(link.expiresAt) <= Date.now()) return 'Expired';
  if (!link.active) return link.expiresAt ? 'Expired' : 'Inactive';
  return 'Active';
}
export function safeUrl(input: string) {
  const value = input.trim();
  if (value.includes('\\') || Array.from(value).some(c => c.charCodeAt(0) < 32)) return false;
  if (value.startsWith('/')) return !value.startsWith('//');
  try {
    if (!/^(https?:\/\/|mailto:)/i.test(value)) return false;
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol)
      ? !!url.hostname && !url.username && !url.password
      : url.protocol === 'mailto:' && url.pathname.includes('@');
  } catch {
    return false;
  }
}
export function dateOnly(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}
export function request(
  d: Draft,
  label: string,
  report?: LaunchReadinessReport | null
): ProductShareLinkRequest {
  const action = d.viewerActionLabel.trim(),
    url = d.viewerActionUrl.trim();
  const contact = d.audience !== 'INTERNAL_ONLY' && !!(action || url);
  if (contact && (!action || !safeUrl(url)))
    throw Error('In link settings, add both a button label and a valid destination.');
  const payload: ProductShareLinkRequest = {
    title: d.title.trim() || label.slice(0, 255),
    audience: d.audience,
    visibleSections: report ? d.visibleSections : ['PRODUCT_SUMMARY'],
    ownerNote: d.ownerNote.trim(),
    ...(contact ? { viewerActionLabel: action, viewerActionUrl: url } : {}),
    ...(report ? { reportId: report.id } : {}),
  };
  if (d.expiry !== 'none') {
    const expires = new Date();
    if (d.expiry === 'custom') {
      if (!d.date || d.date <= dateOnly(expires) || !Number.isFinite(Date.parse(d.date)))
        throw Error('Choose a future expiry date.');
      payload.expiresAt = d.date + 'T23:59:59';
    } else {
      expires.setDate(expires.getDate() + Number(d.expiry));
      payload.expiresAt = dateOnly(expires) + 'T23:59:59';
    }
  }
  return payload;
}

export function reportDetail(status: string, summary: string, score?: number | null) {
  const detail = summary.startsWith(status + '. ') ? summary.slice(status.length + 2) : summary;
  const prefix = 'Scan score: ' + score + '/100. ';
  return detail.startsWith(prefix) ? detail.slice(prefix.length) : detail;
}
export function coverage(r: LaunchReadinessReport) {
  try {
    const value = JSON.parse(r.sourceSnapshotJson || '{}')?.checksCompleted;
    return typeof value === 'boolean' ? value : undefined;
  } catch {
    return undefined;
  }
}
export function matches(r: LaunchReadinessReport, product: string, space: string) {
  return !!r.id && r.productId === product && (r.workspaceId || '') === space;
}
export type Route = ReturnType<typeof routes>;
export function routes(
  product: ProductProfile,
  params: URLSearchParams,
  spaces: ProjectWorkspace[]
) {
  const base = '/products/' + encodeURIComponent(product.id);
  const spaceId = params.get('space') || '';
  const space = spaces.find(
    w => w.id === spaceId && w.packageInstance?.productProfile?.id === product.id
  );
  const snapshot = params.get('snapshot') || '';
  const from = params.get('shareFrom');
  function to(view?: ShareJourneyView, fields: Record<string, string> = {}) {
    const q = new URLSearchParams({ tab: 'share' });
    if (view) q.set('view', view);
    const keep = {
      space: spaceId,
      snapshot,
      shareFrom: from || '',
      viaReport: params.get('viaReport') || '',
      ...fields,
    };
    for (const [k, v] of Object.entries(keep)) if (v) q.set(k, v);
    return base + '?' + q;
  }
  return {
    base,
    productId: product.id,
    space,
    spaceId,
    snapshot,
    from,
    to,
    linkId: params.get('linkId') || '',
    home: base + '?tab=share',
    name: space?.name || product.name,
    report: space ? 'Workspace report' : 'Product report',
    viaReport: params.get('viaReport') === 'yes',
    path: '/products/' + product.id + '/share-links',
    reportBase:
      '/productization-engine/' +
      (spaceId ? 'workspaces/' + encodeURIComponent(spaceId) : 'products/' + product.id) +
      '/launch-readiness-report',
    history:
      '/productization-engine/products/' +
      product.id +
      '/launch-readiness-report/history' +
      (spaceId ? '?workspaceId=' + encodeURIComponent(spaceId) : ''),
  };
}
