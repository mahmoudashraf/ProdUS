import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { demoCapabilities } from '@/config/demoCapabilities';
import {
  initialDraft,
  safeUrl,
  request,
  routes,
  coverage,
  matches,
  linkState,
  reportDetail,
} from '../sharing/model';
import Reader from '../sharing/Reader';
import { FullReport, ReportSummary } from '../sharing/Reports';
import { LinkDetails } from '../OwnerShareLinksListPanel';
import type {
  LaunchReadinessReport,
  ProductProfile,
  PublicProductShare,
  ProductShareLink,
  ProjectWorkspace,
} from '../types';
jest.mock('../api', () => ({ getJson: jest.fn(), postJson: jest.fn(), deleteJson: jest.fn() }));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));
jest.mock('@/config/demoCapabilities', () => ({ demoCapabilities: { publicLinks: true } }));
const product = { id: 'p', name: 'Market' } as ProductProfile;
const r = routes(product, new URLSearchParams(), []);
const saved = {
  id: 'a',
  productId: 'p',
  summary: 'Not ready. Scan score: 50/100. 2 open findings.',
  shipConfidenceScore: 50,
  statusLabel: 'Not ready',
  sourceSnapshotJson: '{"checksCompleted":true}',
} as LaunchReadinessReport;
const link = {
  id: 'l',
  productId: 'p',
  title: 'Update',
  active: true,
  visibleSections: ['PRODUCT_SUMMARY'],
  audience: 'PUBLIC_SUMMARY',
} as ProductShareLink;
const data = {
  productId: 'p',
  productName: 'Market',
  businessStage: 'MVP',
  visibleSections: ['PRODUCT_SUMMARY'],
  audience: 'PUBLIC_SUMMARY',
  frozen: true,
  teamSummary: { title: 'Hidden', summary: 'private data', items: [], count: 1 },
  selectedServices: [],
  viewerAction: { label: 'Contact', url: 'https://example.org' },
} as PublicProductShare;
afterEach(() => {
  demoCapabilities.publicLinks = true;
});
test('private report history and findings remain available without public sharing', () => {
  demoCapabilities.publicLinks = false;
  const item = {
    ...saved, createdAt: '2026-12-23T12:00:00Z', readyItems: [], riskItems: [],
    selectedServices: [], proofCollected: [], proofMissing: [],
  };
  render(<FullReport r={r} productId="p" item={item} older={false} />);
  expect(screen.getByRole('link', { name: /Saved snapshots/ })).toHaveAttribute(
    'href', r.to('history', { viaReport: 'yes' })
  );
  expect(screen.getByRole('link', { name: /View current findings/ }).getAttribute('href')).toContain('show=Open');
  expect(screen.queryByText('Choose what to share')).toBeNull();
});
test('simple introductions share only the product, without any stale report scope', () => {
  const draft = {
    ...initialDraft,
    expiry: 'none',
    visibleSections: ['PRODUCT_SUMMARY', 'LAUNCH_STATUS'],
  } as typeof initialDraft;
  expect(request(draft, 'Public')).toEqual({
    ownerNote: '',
    title: 'Public',
    audience: 'PUBLIC_SUMMARY',
    visibleSections: ['PRODUCT_SUMMARY'],
  });
  expect(request(draft, 'Public', saved)).toMatchObject({
    reportId: 'a',
    visibleSections: draft.visibleSections,
  });
  expect(() => request({ ...draft, expiry: 'custom', date: '2000-01-01' }, 'A')).toThrow('future');
  expect(() => request({ ...draft, viewerActionLabel: 'Missing URL' }, 'A')).toThrow('destination');
  expect(
    request(
      {
        ...draft,
        audience: 'INTERNAL_ONLY',
        viewerActionLabel: 'Hidden',
        viewerActionUrl: 'https://example.org',
      },
      'A'
    )
  ).not.toHaveProperty('viewerActionUrl');
});
test('no unsafe or misleading contact destinations', () => {
  for (const value of [
    '//example.test',
    '/\\example.test',
    'https://name@host.test',
    'javascript:alert(1)',
    'https:bad',
    '/\n/example.test',
  ])
    expect(safeUrl(value)).toBe(false);
  for (const value of ['/help', 'mailto:owner@example.org', 'https://example.org'])
    expect(safeUrl(value)).toBe(true);
});
test('scope and coverage do not cross workspaces or products', () => {
  expect(matches(saved, 'p', '')).toBe(true);
  expect(matches(saved, 'p', 'w')).toBe(false);
  expect(matches(saved, 'x', '')).toBe(false);
  expect(
    routes(product, new URLSearchParams('space=w'), [
      { id: 'w', packageInstance: { productProfile: { id: 'other' } } } as ProjectWorkspace,
    ]).space
  ).toBeUndefined();
  expect(coverage({ ...saved, sourceSnapshotJson: '{}' })).toBeUndefined();
  expect(coverage({ ...saved, sourceSnapshotJson: '{"checksCompleted":false}' })).toBe(false);
  expect(reportDetail(saved.statusLabel, saved.summary, 50)).toBe('2 open findings.');
  expect(linkState({ ...link, expiresAt: '1990-01-01' })).toBe('Expired');
  expect(linkState({ ...link, revokedAt: '1990-01-01' })).toBe('Revoked');
});
test('owner preview is inert; recipients see the same permitted sections and historical context', () => {
  const page = {
    ...data,
    source: {
      id: 'a',
      createdAt: '2026-12-15',
      version: 1,
      historical: true,
      workspaceName: 'Pilot',
    },
  };
  const { rerender } = render(<Reader data={page} preview />);
  expect(screen.queryByText('private data')).toBeNull();
  expect(screen.getByText(/Earlier snapshot/)).toBeInTheDocument();
  expect(screen.queryByRole('link')).toBeNull();
  rerender(<Reader data={page} />);
  expect(screen.getByRole('link', { name: 'Contact' })).toHaveAttribute(
    'href',
    'https://example.org'
  );
  rerender(<Reader data={{ ...page, audience: 'INTERNAL_ONLY' }} preview />);
  expect(screen.queryByText('Contact')).toBeNull();
  expect(screen.getByText('Internal only')).toBeInTheDocument();
});
test('read-only demo keeps reports but cannot create, copy or revoke links', () => {
  demoCapabilities.publicLinks = false;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ReportSummary r={r} item={saved} />
      <LinkDetails r={r} link={link} queryKey={['test']} view="ready" />
    </QueryClientProvider>
  );
  expect(screen.getByText('Read full report')).toBeInTheDocument();
  expect(screen.queryByText(/Choose what to share|Copy link|Revoke|Preview and copy/)).toBeNull();
});
test('no report can be mistaken for a successful check', () => {
  render(<ReportSummary r={r} item={null} />);
  expect(screen.getByText('Prepare first report')).toHaveAttribute('href', r.to('generate'));
  expect(screen.getByText('Share just the product summary')).toHaveAttribute(
    'href',
    r.to('create')
  );
});
