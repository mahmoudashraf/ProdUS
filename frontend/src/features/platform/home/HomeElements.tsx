import {
  IconArrowLeft,
  IconArrowRight,
  IconChevronRight,
  type TablerIcon,
} from '@tabler/icons-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import css from './home.module.css';
import { home } from './homeModel';

export function Heading({
  label,
  title,
  children,
}: {
  label?: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className={css.heading}>
      {label && <span className={css.kicker}>{label}</span>}
      <h1>{title}</h1>
      {children && <p>{children}</p>}
    </div>
  );
}
export function BackHome() {
  return (
    <Link prefetch={false} className={css.back} href={home}>
      <IconArrowLeft size={18} />
      Home
    </Link>
  );
}
export function MainAction({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link prefetch={false} className={css.primary} href={href}>
      {children}
      <IconArrowRight size={19} />
    </Link>
  );
}
export function Row({
  icon: Icon,
  href,
  title,
  detail,
  meta,
  label,
  urgent = false,
  review = false,
}: {
  icon: TablerIcon;
  href: string;
  title: string;
  detail?: ReactNode;
  meta?: string;
  label?: string;
  urgent?: boolean;
  review?: boolean;
}) {
  return (
    <Link prefetch={false} href={href} className={css.row} aria-label={label}>
      <span className={urgent ? css.attention : review ? css.pending : css.symbol}>
        <Icon size={21} stroke={1.7} />
      </span>
      <span className={css.words}>
        <strong>{title}</strong>
        {detail && <span>{detail}</span>}
      </span>
      {meta && <span className={css.meta}>{meta}</span>}
      <IconChevronRight className={css.chevron} size={18} />
    </Link>
  );
}
export function Group({ title, children }: { title?: string | undefined; children: ReactNode }) {
  return (
    <section className={css.group}>
      {title && <h2>{title}</h2>}
      {children}
    </section>
  );
}
