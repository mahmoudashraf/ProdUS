import { Pagination } from '@mui/material';
import {
  IconArrowRight,
  IconBox,
  IconPlus,
  IconSearch,
  IconX,
  IconAlertCircle,
  IconChecklist,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';

import { getJson } from '../api';
import { pendingWork } from '../journey/pendingWork';
import { productWorkspaceRoute } from '../ownerWorkspaceModel';
import { blocker, reviewsFor } from '../technical/reviews';
import { useProductRisks } from '../technical/useProductRisks';
import type { ProductProfile } from '../types';

import css from './home.module.css';
import { Heading, Group, Row, MainAction } from './HomeElements';
import { linkedWork, stageName, routes, pageNumber, pageSize, nextStep } from './homeModel';
import type { HomeData } from './useHomeData';

function AddProduct() {
  return (
    <Link prefetch={false} className={css.secondary} href={routes.add}>
      <IconPlus size={18} />
      Add product
    </Link>
  );
}

type Priority = {
  product: string;
  title: string | null;
  finding: string | null;
  blockers: number;
  legacy: boolean;
};

function usePortfolio(data: HomeData, products: ProductProfile[]) {
  const ids = products.map(p => p.id);
  return useQuery({
    queryKey: ['portfolio', data.owner, ...ids],
    enabled: !!data.owner && !!data.flags?.portfolio && !!ids.length,
    retry: false,
    queryFn: async () => {
      const rows = await getJson<Priority[]>(
        '/scanner/portfolio?products=' + ids.map(encodeURIComponent).join(',')
      );
      if (!Array.isArray(rows) || rows.some(r => !ids.includes(r.product)))
        throw Error('Product summary unavailable.');
      return rows;
    },
  });
}

function usePriority(product: ProductProfile, data: HomeData, summary?: Priority) {
  const findings = useProductRisks(
    !data.flags?.portfolio || summary?.legacy ? product.id : undefined
  );
  const linked = linkedWork(product, data.spaces, data.packages);
  const urgent =
    findings.isEnabled && !findings.isError ? findings.data?.filter(blocker) : undefined;
  const first = summary?.finding ? { id: summary.finding, title: summary.title } : urgent?.[0];
  const total = urgent?.length ?? summary?.blockers ?? 0;
  if (!first) return { ...linked, finding: undefined };
  const finding = first.id;
  return {
    finding,
    blocked: true,
    urgent: true,
    text:
      (total > 1 ? total + ' launch blockers' : 'Launch blocker') +
      ': ' +
      first.title +
      (linked.urgent ? ' · ' + linked.text : ''),
  };
}
function ProductRow({
  p,
  data,
  summary,
}: {
  p: ProductProfile;
  data: HomeData;
  summary: Priority | undefined;
}) {
  const linked = usePriority(p, data, summary);
  return (
    <Row
      icon={linked.blocked ? IconAlertCircle : linked.urgent ? IconChecklist : IconBox}
      urgent={linked.blocked}
      review={linked.urgent && !linked.blocked}
      title={p.name}
      detail={
        linked.urgent
          ? linked.text
          : nextStep(data.decisions.find(j => j?.product === p.id)) ||
            linked.text ||
            p.summary ||
            'Open product details'
      }
      meta={stageName(p.businessStage)}
      href={productWorkspaceRoute(p.id)}
    />
  );
}
function ProductRows({ data, products }: { data: HomeData; products: ProductProfile[] }) {
  const summary = usePortfolio(data, products);
  return (
    <Group>
      {summary.isError && (
        <p role="status">Could not load the latest blockers. Open a product to check.</p>
      )}
      {products.map(p => (
        <ProductRow
          key={p.id}
          p={p}
          data={data}
          summary={summary.data?.find(r => r.product === p.id)}
        />
      ))}
    </Group>
  );
}

export function ProductsHome({ data }: { data: HomeData }) {
  const { list } = data;
  const only = list.length === 1 ? list[0] : undefined;
  if (only) return <OnlyProduct only={only} data={data} />;
  return <ManyProducts data={data} />;
}

function OnlyProduct({ only, data }: { only: ProductProfile; data: HomeData }) {
  const { solo } = data;
  const summary = usePortfolio(data, [only]);
  const work = usePriority(only, data, summary.data?.[0]);
  const check = !work.urgent && solo?.product === only.id ? pendingWork(solo) : undefined;
  const action = work.finding
    ? {
        href: reviewsFor(only.id).finding(work.finding) + '&origin=dashboard',
        label: 'Review blocker',
      }
    : check
      ? { href: check.href + '&from=dashboard', label: 'Verify work' }
      : undefined;
  const detail = work.urgent ? work.text : nextStep(solo) || work.text || only.summary;
  return (
    <>
      <Heading label={'Your product · ' + stageName(only.businessStage)} title={only.name}>
        {detail}
      </Heading>
      <div className={css.commands}>
        {action ? (
          <>
            <MainAction href={action.href}>{action.label}</MainAction>
            <Link prefetch={false} className={css.secondary} href={productWorkspaceRoute(only.id)}>
              Open product
            </Link>
          </>
        ) : (
          <MainAction href={productWorkspaceRoute(only.id)}>Open product</MainAction>
        )}
        {summary.isError && (
          <p role="status">Latest blockers unavailable. Check product details.</p>
        )}
        <AddProduct />
      </div>
    </>
  );
}
function ManyProducts({ data }: { data: HomeData }) {
  const { list } = data;
  return (
    <>
      <div className={css.between}>
        <Heading title="Your products" />
        <AddProduct />
      </div>
      <ProductRows data={data} products={list.slice(0, 4)} />
      {data.all.length > 4 && (
        <Link prefetch={false} className={css.link} href={routes.products}>
          View all {data.all.length} products <IconArrowRight size={18} />
        </Link>
      )}
    </>
  );
}

export function AllProducts({ data }: { data: HomeData }) {
  const search = useSearchParams();
  const path = usePathname();
  const q = search?.get('q') || '';
  const stage = search?.get('stage') || '';
  const items = data.all.filter(
    p =>
      (!stage || p.businessStage === stage) &&
      [p.name, p.summary, p.riskProfile, p.businessStage].some(s =>
        s?.toLowerCase().includes(q.trim().toLowerCase())
      )
  );
  const page = pageNumber(search?.get('page') || null, items.length);
  function filter(values: Record<string, string>) {
    const params = new URLSearchParams(search?.toString());
    params.delete('page');
    for (const [key, value] of Object.entries(values))
      if (value) params.set(key, value);
      else params.delete(key);
    window.history.replaceState(null, '', path + (params.size ? '?' + params : ''));
  }
  return (
    <>
      <div className={css.between}>
        <Heading title="All products" />
        <AddProduct />
      </div>
      <div className={css.filters}>
        <label className={css.search}>
          <IconSearch size={19} />
          <input
            type="search"
            value={q}
            aria-label="Search products"
            placeholder="Search products"
            onChange={e => filter({ q: e.target.value })}
          />
        </label>
        <select
          value={stage}
          aria-label="Product stage"
          onChange={e => filter({ stage: e.target.value })}
        >
          <option value="">All stages</option>
          {['IDEA', 'PROTOTYPE', 'VALIDATED', 'LIVE', 'SCALING'].map(s => (
            <option key={s} value={s}>
              {stageName(s)}
            </option>
          ))}
        </select>
      </div>
      <p role="status">
        {items.length
          ? items.length + (items.length === 1 ? ' product' : ' products')
          : data.all.length
            ? 'No products match these filters.'
            : 'No products yet.'}
      </p>
      {!items.length && data.all.length > 0 && (
        <button className={css.link} onClick={() => filter({ q: '', stage: '' })}>
          <IconX size={16} />
          Clear filters
        </button>
      )}
      <ProductRows data={data} products={items.slice((page - 1) * pageSize, page * pageSize)} />
      {items.length > pageSize && (
        <Pagination
          count={Math.ceil(items.length / pageSize)}
          page={page}
          siblingCount={0}
          size="small"
          onChange={(_, value) => {
            filter({ page: String(value) });
            window.scrollTo(0, 0);
          }}
        />
      )}
    </>
  );
}
