'use client';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import { IconArrowsExchange, IconLink } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { demoCapabilities } from '@/config/demoCapabilities';
import useAuth from '@/hooks/useAuth';

import { getJson } from './api';
import OwnerShareLinkCreatePanel from './OwnerShareLinkCreatePanel';
import { LinkList, LinkDetails } from './OwnerShareLinksListPanel';
import OwnerSharePreviewRulesPanel from './OwnerSharePreviewRulesPanel';
import type { ShareJourneyView } from './ownerWorkspaceJourneyConfig';
import type { WorkspaceTab } from './ownerWorkspaceModel';
import Decision from './sharing/Decision';
import { initialDraft, linkState, matches, routes, type Route } from './sharing/model';
import { Generate, History, ReportPicker } from './sharing/ReportLibrary';
import { FullReport, ReportSummary } from './sharing/Reports';
import { ReviewPage } from './technical/ReviewLayout';
import type {
  LaunchReadinessReport,
  ProductProfile,
  ProductShareLink,
  ProductShareLinkRequest,
  ProjectWorkspace,
} from './types';

type Props = {
  workspaceTab: WorkspaceTab;
  detailOpen: boolean;
  view: ShareJourneyView;
  selectedProduct: ProductProfile | undefined;
  spaces: ProjectWorkspace[];
  loadingSpaces: boolean;
  retrySpaces: (() => void) | undefined;
};
export default function OwnerWorkspaceShareArea(p: Props) {
  const search = useSearchParams(),
    { user } = useAuth();
  const product = p.selectedProduct;
  if (p.workspaceTab !== 'share' || !product || !user) return null;
  const r = routes(product, new URLSearchParams(search?.toString()), p.spaces);
  if (!['PRODUCT_OWNER', 'ADMIN'].includes(user.role))
    return (
      <ReviewPage parent={r.base} back="Product Details" title="Sharing and reports">
        <Typography>Only the owner can manage these links.</Typography>
      </ReviewPage>
    );
  if (r.spaceId && !r.space)
    return (
      <ReviewPage parent={r.home} back="Sharing and reports" title="Workspace report">
        {p.loadingSpaces ? (
          'Loading workspace…'
        ) : p.retrySpaces ? (
          <Retry run={p.retrySpaces} label="Workspaces" />
        ) : (
          <Typography>This workspace is not available for this product.</Typography>
        )}
      </ReviewPage>
    );
  return (
    <Share
      key={[user.id, product.id, r.spaceId, r.snapshot].join(':')}
      {...p}
      r={r}
      product={product}
      owner={user.id}
    />
  );
}
function Retry({ run, label }: { run: () => void; label: string }) {
  return (
    <Alert severity="warning" action={<Button onClick={run}>Retry</Button>}>
      {label === 'Report' ? 'Report unavailable. Your saved reports and links haven’t changed.' : label + ' unavailable'}
    </Alert>
  );
}
function Share({
  r,
  product,
  owner,
  spaces,
  loadingSpaces,
  retrySpaces,
  detailOpen,
  view,
}: Props & { r: Route; product: ProductProfile; owner: string }) {
  const router = useRouter();
  const [created, setCreated] = useState('');
  const [draft, setDraft] = useState(initialDraft);
  const [payload, prepare] = useState<ProductShareLinkRequest | null>(null);
  const screen = detailOpen ? view : 'home';
  const readOnly = !demoCapabilities.publicLinks;
  const queryKey = ['product-share-links', product.id, owner];
  const links = useQuery({
    queryKey,
    queryFn: async () => {
      const items = await getJson<ProductShareLink[]>(r.path);
      if (!Array.isArray(items) || items.some(x => x.productId !== product.id)) throw Error();
      return items;
    },
    retry: false,
    gcTime: 0,
  });
  const latest = useQuery({
    queryKey: r.spaceId
      ? ['productization-engine', 'workspace-launch-readiness-report', r.spaceId]
      : ['productization-engine', product.id, 'launch-readiness-report'],
    queryFn: async () =>
      (await getJson<LaunchReadinessReport | null>(r.reportBase + '/latest')) || null,
    enabled: !!r.spaceId,
    retry: false,
  });
  const history = useQuery({
    queryKey: ['share-history', product.id, r.spaceId, owner],
    queryFn: async () => {
      const items = await getJson<LaunchReadinessReport[]>(r.history);
      if (!Array.isArray(items) || items.some(item => !matches(item, product.id, r.spaceId)))
        throw Error();
      return items;
    },
    enabled: !readOnly && (screen === 'history' || !!r.snapshot),
    retry: false,
  });
  const list = links.data || [];
  const recent = list.find(x => linkState(x) === 'Active' && x.audience !== 'INTERNAL_ONLY');
  const retryLinks = links.isError ? (
    <Retry run={() => void links.refetch()} label="Links" />
  ) : links.isLoading ? (
    <Typography>Loading links…</Typography>
  ) : null;
  const notice = readOnly ? (
    <Alert severity="info">
      Public sharing is read-only in this demo. You can still review reports and download a saved
      decision.
    </Alert>
  ) : null;
  const parent = { parent: r.home, back: 'Sharing and reports' };
  if (screen === 'links')
    return (
      <ReviewPage {...parent} title="Shared links" sub={product.name}>
        {notice}
        {retryLinks || <LinkList links={list} r={r} />}
      </ReviewPage>
    );
  if (['details', 'revoke', 'recipient', 'ready'].includes(screen)) {
    const link = list.find(x => x.id === r.linkId);
    return retryLinks || !link ? (
      <ReviewPage parent={r.to('links')} back="Shared links" title="Link details">
        {retryLinks || 'Link unavailable'}
      </ReviewPage>
    ) : (
      <LinkDetails
        key={link.id}
        r={r}
        link={link}
        view={screen === 'ready' && created !== link.id ? 'details' : screen}
        queryKey={queryKey}
      />
    );
  }
  if (!readOnly && screen === 'preview' && recent && !r.spaceId && !r.snapshot)
    return <LinkDetails r={r} key={recent.id} link={recent} view="recipient" queryKey={queryKey} />;
  if (screen === 'decision') return <Decision r={r} product={product.id} full />;
  if (screen === 'reports')
    return <ReportPicker {...{ r, spaces, loading: loadingSpaces, retry: retrySpaces }} />;
  if (screen === 'generate') return <Generate r={r} productId={product.id} />;
  if (screen === 'history' || r.snapshot) {
    if (readOnly || history.isError || !history.data)
      return (
        <ReviewPage {...parent} title="Saved snapshots">
          {readOnly ? (
            notice
          ) : history.isError ? (
            <Retry run={() => void history.refetch()} label="Saved reports" />
          ) : (
            'Loading reports…'
          )}
        </ReviewPage>
      );
    if (screen === 'history') return <History r={r} items={history.data} />;
  }
  const report = r.snapshot ? history.data?.find(item => item.id === r.snapshot) : latest.data;
  const failed = r.snapshot
    ? !report
    : latest.isError || (!!report && !matches(report, product.id, r.spaceId));
  const pending = !r.snapshot && latest.isPending;
  const problem = failed ? (
    <Retry run={() => void (r.snapshot ? history.refetch() : latest.refetch())} label="Report" />
  ) : pending ? (
    <Typography>Loading report…</Typography>
  ) : null;
  const older = !!r.snapshot && history.data?.[0]?.id !== r.snapshot;
  if (screen === 'report' && !problem)
    return <FullReport r={r} productId={product.id} item={report || null} older={older} />;
  if (
    !problem &&
    !readOnly &&
    (!r.spaceId || !!report) &&
    ['create', 'preview', 'review', 'settings'].includes(screen)
  ) {
    if (screen === 'review' && payload && payload.reportId === report?.id)
      return (
        <OwnerSharePreviewRulesPanel
          r={r}
          payload={payload}
          queryKey={queryKey}
          clear={id => {
            setCreated(id);
            setDraft(initialDraft);
            prepare(null);
          }}
        />
      );
    return (
      <OwnerShareLinkCreatePanel
        r={r}
        draft={draft}
        update={d => {
          setDraft(d);
          prepare(null);
        }}
        report={report || null}
        settings={screen === 'settings'}
        onPreview={p => {
          prepare(p);
          router.push(r.to('review'));
        }}
      />
    );
  }

  return (
    <ReviewPage parent={r.base} back="Product Details" title="Sharing and reports">
      {notice}
      <Stack spacing={1.5}>
        <Stack
          direction="row"
          flexWrap="wrap"
          justifyContent="space-between"
          alignItems="center"
          gap={1}
        >
          <Typography variant="h4">{r.name}</Typography>
          <Button
            component={Link}
            href={r.to('reports')}
            startIcon={<IconArrowsExchange size={18} />}
          >
            Change report
          </Button>
        </Stack>
        {problem || <ReportSummary r={r} item={report || null} older={older} />}
      </Stack>
      <Box>
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          gap={1}
          flexWrap="wrap"
          mb={1}
        >
          <Typography variant="h4">Shared links</Typography>
          {list.length > 0 && (
            <Button component={Link} startIcon={<IconLink size={17} />} href={r.to('links')}>
              Manage links
            </Button>
          )}
        </Stack>
        {retryLinks ||
          (recent ? (
            <LinkList r={r} links={[recent]} />
          ) : (
            <Typography color="text.secondary">No active public links.</Typography>
          ))}
      </Box>
      <Decision r={r} product={product.id} />
    </ReviewPage>
  );
}
