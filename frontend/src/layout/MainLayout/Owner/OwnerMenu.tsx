import {
  IconHome,
  IconMail,
  IconUsers,
  IconFolder,
  IconLayoutGrid,
  IconListDetails,
  IconScan,
  IconChecklist,
  IconSparkles,
  IconShare,
  IconBriefcase,
  IconChevronDown,
  IconChevronUp,
  type TablerIcon,
} from '@tabler/icons-react';
import Link from 'next/link';
import { useState } from 'react';

import { home, routes } from '@/features/platform/home/homeModel';
import { productWorkspaceRoute } from '@/features/platform/ownerWorkspaceModel';

import css from './owner.module.css';
import type { OwnerLocation } from './useOwnerLocation';

type Props = { loc: OwnerLocation; close: () => void };
function Item({
  active,
  href,
  label,
  icon: Icon,
  close,
  detail,
}: {
  active: boolean;
  href: string;
  label: string;
  icon?: TablerIcon;
  detail?: string;
  close: () => void;
}) {
  return (
    <Link
      href={href}
      prefetch={false}
      onClick={close}
      aria-current={active ? 'page' : undefined}
      title={label}
    >
      {Icon && <Icon size={20} stroke={1.75} />}
      <span>
        {label}
        {detail && <small>{detail}</small>}
      </span>
    </Link>
  );
}

export default function OwnerMenu({ loc, close }: Props) {
  const { productId, tab, workspace } = loc;
  const [expand, setExpand] = useState(tab === 'workspaces');
  const activeWork = tab === 'workspaces' && !!workspace;
  return (
    <nav className={css.nav} aria-label={productId ? 'Product navigation' : 'Main navigation'}>
      <Item
        href={home}
        label="Home"
        icon={IconHome}
        active={!productId && loc.active === 'Home'}
        close={close}
      />
      {productId ? (
        <>
          <div className={css.selected}>
            <span>{loc.productName || 'Selected product'}</span>
          </div>
          <Item
            href={productWorkspaceRoute(productId)}
            label="Product Details"
            icon={IconListDetails}
            active={tab === 'overview'}
            close={close}
          />
          <Item
            href={productWorkspaceRoute(productId, 'findings')}
            label="Technical reviews"
            icon={IconScan}
            active={tab === 'findings'}
            close={close}
          />
          <Item
            href={productWorkspaceRoute(productId, 'actions')}
            label="Action plan"
            icon={IconChecklist}
            active={tab === 'actions'}
            close={close}
          />
          <Item
            href={productWorkspaceRoute(productId, 'ai')}
            label="AI opportunities"
            icon={IconSparkles}
            active={tab === 'ai'}
            close={close}
          />
          <Item
            href={productWorkspaceRoute(productId, 'services')}
            label="Services"
            icon={IconBriefcase}
            active={tab === 'services'}
            close={close}
          />
          <div className={css.workspaces}>
            <Item
              href={productWorkspaceRoute(productId, 'workspaces')}
              label="Workspaces"
              icon={IconLayoutGrid}
              active={tab === 'workspaces' && (!expand || !activeWork)}
              close={close}
            />
            {loc.workspaces.length > 0 && (
              <button
                type="button"
                aria-expanded={expand}
                onClick={() => setExpand(!expand)}
                aria-label="Workspace shortcuts"
              >
                {expand ? <IconChevronUp size={17} /> : <IconChevronDown size={17} />}
              </button>
            )}
          </div>
          {expand && loc.workspaces.length > 0 && (
            <div className={css.shortcuts}>
              {loc.workspaces.map(w => (
                <Item
                  key={w.id}
                  href={productWorkspaceRoute(productId, 'workspaces') + '&workspace=' + w.id}
                  label={w.name}
                  detail={w.status.charAt(0) + w.status.slice(1).toLowerCase().replaceAll('_', ' ')}
                  active={workspace === w.id}
                  close={close}
                />
              ))}
            </div>
          )}
          <Item
            href={productWorkspaceRoute(productId, 'share')}
            label="Share"
            icon={IconShare}
            active={tab === 'share'}
            close={close}
          />
        </>
      ) : (
        <>
          {loc.canReply && (
            <Item
              href={routes.replies}
              label="Replies"
              icon={IconMail}
              active={loc.active === 'Replies'}
              close={close}
            />
          )}
          <Item
            href={routes.help}
            label="Find help"
            icon={IconUsers}
            active={loc.active === 'Find help'}
            close={close}
          />
          <div className={css.records}>
            <Item
              href={routes.records}
              label="Saved work"
              icon={IconFolder}
              active={loc.active === 'Saved work'}
              close={close}
            />
          </div>
        </>
      )}
    </nav>
  );
}
