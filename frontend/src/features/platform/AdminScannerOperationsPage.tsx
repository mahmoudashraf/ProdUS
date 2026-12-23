'use client';

import { IconButton, Tooltip } from '@mui/material';
import {
  IconRefresh,
  IconArchive,
  IconScan,
  IconPlug,
  IconActivity,
  IconFileImport,
} from '@tabler/icons-react';

import { useHealth, useProducts, productName, ref } from './admin/data';
import { Records, useAdminPath } from './admin/Records';
import { ScannerHealth, Connections, Retention } from './admin/ScannerTools';
import { Job, ExternalImport } from './admin/ScanRecord';
import { Heading, Load, Row, Section, date, human, Missing } from './admin/UI';

export default function AdminScannerOperationsPage() {
  const { view, id, detail, list, overview, overviewLabel, fromOverview } = useAdminPath();
  const health = useHealth(),
    products = useProducts();
  const h = health.data;
  const tools = view === 'tools',
    connections = view === 'connections',
    storage = view === 'storage';
  const job = h?.recentJobs.find(j => j.id === id);
  const imported = h?.recentImports.find(i => 'import:' + i.id === id);
  const back = fromOverview ? overview : id ? list : view ? '/admin/scanners' : '/dashboard';
  const label =
    fromOverview || (!id && !view)
      ? overviewLabel
      : connections && id
        ? 'Connections'
        : tools && id
          ? 'Scanner health'
          : 'Scanners';
  const title = tools
    ? 'Scanner health'
    : connections
      ? 'Repository connections'
      : storage
        ? 'Storage cleanup'
        : imported
          ? 'External import'
          : id
            ? 'Review run'
            : 'Scanners';
  const refresh = (
    <Tooltip title="Refresh">
      <IconButton
        aria-label="Refresh"
        sx={{ width: 44, height: 44 }}
        onClick={() => {
          health.refetch();
          products.refetch();
        }}
        disabled={health.isFetching}
      >
        <IconRefresh size={21} />
      </IconButton>
    </Tooltip>
  );
  return (
    <Load
      sources={
        storage || connections ? {} : tools ? { scanners: health } : { scanners: health, products }
      }
    >
      <Heading
        title={title}
        label={label}
        back={back}
        action={!connections && !storage && !id ? refresh : null}
      />
      {storage ? (
        <Retention />
      ) : connections ? (
        <Connections />
      ) : !h || health.error ? null : tools ? (
        <ScannerHealth health={h} />
      ) : id ? (
        job ? (
          <Job
            key={id}
            job={job}
            others={h.recentJobs}
            product={productName(
              products.data,
              job.productProfileId || job.scanRun?.productProfileId
            )}
          />
        ) : imported ? (
          <ExternalImport
            item={imported}
            product={productName(products.data, imported.productProfileId)}
          />
        ) : (
          <Missing />
        )
      ) : (
        <>
          <Records
            title="Recent runs and imports"
            size={5}
            empty="No recent jobs or imports."
            rows={[
              ...h.recentJobs.map(j => ({
                id: j.id,
                href: detail(j.id),
                title: productName(
                  products.data,
                  j.productProfileId || j.scanRun?.productProfileId
                ),
                sub: [
                  human(j.scanRun?.depth),
                  'Run ' + ref(j.scanRunId),
                  j.scanRun?.cancelRequested && j.scanRun.status !== 'CANCELED'
                    ? 'Cancellation requested'
                    : '',
                ]
                  .filter(Boolean)
                  .join(' · '),
                status: j.scanRun?.status || j.status,
                icon: <IconScan />,
                meta: date(j.createdAt),
                time: j.createdAt,
              })),
              ...h.recentImports.map(i => ({
                id: 'import:' + i.id,
                href: detail('import:' + i.id),
                title: productName(products.data, i.productProfileId),
                sub: human(i.provider) + ' · Import ' + ref(i.id),
                status: i.status,
                icon: <IconFileImport />,
                meta: date(i.createdAt),
                time: i.createdAt,
              })),
            ].sort((a, b) => (b.time || '').localeCompare(a.time || ''))}
          />
          <Section title="Operations">
            <Row
              title="Scanner health"
              sub={h.executionMode + ' · ' + h.tools.length + ' tools'}
              icon={<IconActivity />}
              meta={h.queuedJobs + ' queued · ' + h.runningJobs + ' running'}
              href="/admin/scanners?view=tools"
            />
            <Row
              title="Repository connections"
              sub="GitHub and GitLab installations"
              icon={<IconPlug />}
              href="/admin/scanners?view=connections"
            />
            <Row
              title="Storage cleanup"
              sub="Preview expired artifacts before deletion"
              icon={<IconArchive />}
              href="/admin/scanners?view=storage"
            />
          </Section>
        </>
      )}
    </Load>
  );
}
