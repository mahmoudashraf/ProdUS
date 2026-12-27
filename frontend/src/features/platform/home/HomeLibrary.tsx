import { Pagination } from '@mui/material';
import {
  IconUsers,
  IconUser,
  IconListCheck,
  IconFolder,
  IconNotes,
  IconBox,
  IconBriefcase,
  IconLayoutGrid,
  IconBulb,
  IconArrowRight,
} from '@tabler/icons-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import { estimate, today } from '../journey/journey';
import { formatLabel } from '../PlatformComponents';

import css from './home.module.css';
import { HomeDraft } from './HomeDraft';
import { Group, Heading, Row } from './HomeElements';
import { hasDraft, routes, pageNumber, pageSize } from './homeModel';
import type { HomeData } from './useHomeData';

export function HelpHome({ data }: { data: HomeData }) {
  const offer = data.idea?.offers?.find(
    o =>
      o.role === 'Business analyst' &&
      o.valid >= today() &&
      ['AVAILABLE', 'LIMITED'].includes(o.availability)
  );
  return (
    <>
      <Heading title="Find help">Choose who can help, or start with the work you need.</Heading>
      <Group title="For your product">
        <Row title="Find an expert or team" href="/experts" icon={IconUsers} detail="Match a service brief with available, verified providers." />
        <Row title="Service requests" href="/experts?view=requests" icon={IconListCheck} detail="Review quotes, delivery and evidence." />
      </Group>
      {data.flags?.help && data.idea?.flags.help && !data.idea.closed && (
        <Group title="For your private idea">
          <Row
            title={offer ? offer.name + ' · ' + offer.role : 'Talk to a specialist'}
            detail={
              offer
                ? offer.deliverable + ' · ' + estimate(offer) + ' · ' + offer.window
                : 'Compare available specialists and request a quote.'
            }
            href="/journey?step=help&from=find-help"
            icon={IconBulb}
          />
        </Group>
      )}
      <Group title="Collaborate">
        <Row title="My contributions" href="/experts?view=workspace" icon={IconBriefcase} detail="Respond to milestone invitations, submit evidence and see owner feedback." />
        <Row title="My teams & invitations" href="/experts?view=teams" icon={IconUsers} detail="Review invitations or bring a teammate into your team." />
        <Row title="Release checks" href="/experts?view=knowledge" icon={IconListCheck} detail="Start a brief or a team check for a user journey, performance or recovery." />
      </Group>
      <Group title="Explore">
        <Row title="Offer your services" href="/experts?view=apply" icon={IconBriefcase} detail="Manage your application and availability." />
        <Row
          title="Independent experts"
          href="/solo-experts"
          icon={IconUser}
          detail="Find a specialist for a specific question."
        />
        <Row
          title="Teams"
          href="/teams"
          icon={IconUsers}
          detail="Compare teams for a larger piece of work."
        />
        <Row
          title="Services"
          href="/catalog"
          icon={IconBriefcase}
          detail="Browse available work by outcome."
        />
      </Group>
    </>
  );
}

export function Records({ data }: { data: HomeData }) {
  const quantity = (n: number | undefined) => (n === undefined ? '' : n + ' saved');
  return (
    <>
      <Heading title="Saved work" />
      <Group>
        {hasDraft(data.cart) && <HomeDraft draft={data.cart} />}
        <Row
          href={routes.products}
          title="All products"
          detail={data.productsFailed ? '' : quantity(data.all.length)}
          icon={IconBox}
        />
        <Row
          href="/owner/requirements"
          title="Requirements"
          icon={IconNotes}
          detail={quantity(data.requirements?.length)}
        />
        <Row
          href="/packages"
          title="Service plans"
          icon={IconListCheck}
          detail={
            data.errors.some(e => e.label === 'saved plans') ? '' : quantity(data.packages.length)
          }
        />
        {data.spaces.length > 0 && (
          <Row
            href={routes.workspaces}
            title="Workspace history"
            detail="Active and finished work, grouped by product"
            icon={IconFolder}
          />
        )}
      </Group>
    </>
  );
}

export function WorkHistory({ data }: { data: HomeData }) {
  const search = useSearchParams();
  const items = [...data.spaces].sort((a, b) =>
    (a.packageInstance?.productProfile?.name || '').localeCompare(
      b.packageInstance?.productProfile?.name || ''
    )
  );
  const page = pageNumber(search?.get('page') || null, items.length);
  return (
    <>
      <Heading title="Workspace history" />
      {!items.length && !data.errors.some(e => e.label === 'workspaces') && (
        <p>No workspaces yet. Open a product to start one.</p>
      )}
      <Group>
        {items.slice((page - 1) * pageSize, page * pageSize).map(w => {
          const product = w.packageInstance?.productProfile;
          return (
            <Row
              key={w.id}
              href={
                product
                  ? '/products/' + product.id + '?tab=workspaces&workspace=' + w.id
                  : '/workspaces?workspace=' + w.id
              }
              icon={IconLayoutGrid}
              title={w.name}
              detail={product?.name || 'Unlinked workspace'}
              meta={formatLabel(w.status)}
            />
          );
        })}
      </Group>
      {items.length > pageSize && (
        <Pagination
          page={page}
          size="small"
          count={Math.ceil(items.length / pageSize)}
          siblingCount={0}
          onChange={(_, n) => {
            window.history.replaceState(null, '', routes.workspaces + '&page=' + n);
            window.scrollTo(0, 0);
          }}
        />
      )}
      <Link className={css.link} href={routes.records}>
        Saved work <IconArrowRight size={17} />
      </Link>
    </>
  );
}
