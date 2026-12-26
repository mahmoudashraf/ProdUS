'use client';

import {
  IconArrowLeft,
  IconArrowRight,
  IconBulb,
  IconCircleCheck,
  IconCube,
  IconHome,
  IconLinkOff,
  IconLoader2,
  IconMailCheck,
} from '@tabler/icons-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ReactNode } from 'react';

import base from '@/features/landing/public.module.css';
import PublicHeader from '@/features/landing/PublicHeader';
import { startChoice, startHint } from '@/utils/founderStart';

import css from './access.module.css';

export function useIntent() {
  const search = useSearchParams()?.toString() || '';
  const choice = startChoice(search);
  const { label, suffix } = startHint(search);
  const description =
    choice === 'idea'
      ? 'Start with one question about your customers. No product needed.'
      : choice === 'product'
        ? 'Start with a name and a short description. No code needed.'
        : choice
          ? 'Continue where you left off.'
          : 'Pick up your ideas, products and replies on Home.';
  const resetPath = '/login' + suffix + (suffix ? '&' : '?') + 'reset=1';
  return { choice, suffix, resetPath, description, label: label || 'Home' };
}

type LayoutProps = {
  children: ReactNode;
  back?: { href: string; label: string };
  intent?: ReturnType<typeof useIntent>;
};
export function AccessLayout({ children, back, intent }: LayoutProps) {
  const Icon =
    intent?.choice === 'idea' ? IconBulb : intent?.choice === 'product' ? IconCube : IconHome;
  return (
    <div className={base.page}>
      <PublicHeader>
        {back && (
          <Link href={back.href} className={base.link}>
            <IconArrowLeft size={18} />
            {back.label}
          </Link>
        )}
      </PublicHeader>
      <main className={css.main}>
        {intent && (
          <p className={base.eyebrow}>
            <Icon size={20} />
            Next: {intent.label}
          </p>
        )}
        {children}
      </main>
    </div>
  );
}

export function AccessProgress({ children }: { children: ReactNode }) {
  return (
    <AccessLayout>
      <p role="status" className={css.progress}>
        <IconLoader2 className={css.spinner} size={23} />
        {children}
      </p>
    </AccessLayout>
  );
}

const symbols = { mail: IconMailCheck, done: IconCircleCheck, issue: IconLinkOff };
export function AccessResult({
  status,
  title,
  description,
  children,
}: {
  status: keyof typeof symbols;
  title: string;
  description: ReactNode;
  children: ReactNode;
}) {
  const Icon = symbols[status];
  return (
    <AccessLayout>
      <div role={status === 'issue' ? 'alert' : 'status'}>
        <Icon className={status === 'issue' ? css.broken : css.success} size={40} stroke={1.65} />
        <h1>{title}</h1>
        <p className={css.description}>{description}</p>
      </div>
      <div className={css.actions}>{children}</div>
    </AccessLayout>
  );
}

export function LoginLink({ suffix, primary = false }: { suffix: string; primary?: boolean }) {
  return (
    <Link href={'/login' + suffix} replace className={primary ? base.primary : base.link}>
      Back to sign in{primary && <IconArrowRight size={19} />}
    </Link>
  );
}
