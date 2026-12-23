'use client';

import { IconArrowRight, IconBulb, IconCube, IconLock, IconUsers } from '@tabler/icons-react';
import Image from 'next/image';
import Link from 'next/link';

import { authConfig } from '@/config/authConfig';
import useAuth from '@/hooks/useAuth';
import { entryPath, inviteOnly, registrationOpen } from '@/utils/founderStart';

import base from './public.module.css';
import PublicHeader from './PublicHeader';
import StudioStory from './StudioStory';
import css from './welcome.module.css';

const help = [
  {
    href: '/solo-experts',
    title: 'Find an expert',
    copy: 'Get a second opinion on a finding or talk through an idea with a specialist.',
  },
  {
    href: '/catalog',
    title: 'Browse services',
    copy: 'Review your code, plan fixes or explore where AI could help.',
  },
  {
    href: '/teams',
    title: 'Meet teams',
    copy: 'Find a team to take on a fix or help prepare your product for launch.',
  },
];

export default function Welcome() {
  const { isLoggedIn, user } = useAuth();
  const mock = authConfig.shouldUseMockAuth();
  const start = (choice: 'idea' | 'product') => {
    if (!isLoggedIn) return (mock ? '/login' : entryPath) + '?start=' + choice;
    if (user?.role !== 'PRODUCT_OWNER') return '/dashboard';
    return choice === 'idea' ? '/journey' : '/products/new';
  };
  return (
    <div className={base.page}>
      <PublicHeader>
        <nav aria-label="Explore" className={css.nav}>
          <a className={base.link} href="#story">
            See an example
          </a>
          <a className={base.link} href="#help">
            Find help
          </a>
        </nav>
        <Link className={base.link} href={isLoggedIn ? '/dashboard' : '/login'}>
          {isLoggedIn ? 'Home' : 'Sign in'}
          <IconArrowRight size={19} />
        </Link>
      </PublicHeader>
      <main>
        <section className={css.hero}>
          <Image
            className={css.photo}
            src="/assets/images/landing/founders.webp"
            alt=""
            width={1942}
            height={809}
            priority
            unoptimized
          />
          <div className={css.wrap}>
            <div className={css.intro}>
              <p className={base.eyebrow}>ProdUS for founders</p>
              <h1>
                Check your code.
                <br />
                Know what to fix<span>.</span>
              </h1>
              <p className={css.lead}>
                Connect GitHub to see what could hold up your launch. Fix it with your team or get
                help from an expert.
              </p>
              <div className={css.paths}>
                <Link href={start('product')} className={base.primary}>
                  <IconCube size={21} />I have a product
                </Link>
                <Link href={start('idea')} className={base.secondary}>
                  <IconBulb size={22} />I have an idea
                </Link>
              </div>
              {!isLoggedIn && (
                <p className={css.notice}>
                  <IconLock size={16} />
                  {mock
                    ? 'Sign in with a local test account.'
                    : inviteOnly
                      ? 'By invitation. Use your invited email.'
                      : registrationOpen
                        ? 'Create an account to save your work.'
                        : 'Sign in with your existing account.'}
                </p>
              )}
              <Link href="/solo-experts" className={base.link}>
                <IconUsers size={19} />
                Find an expert
                <IconArrowRight size={17} />
              </Link>
            </div>
          </div>
        </section>
        <StudioStory />
        <section className={css.help} id="help" aria-labelledby="help-title">
          <div className={css.wrap}>
            <h2 id="help-title">Who can help with your next step?</h2>
            <div className={css.directory}>
              {help.map(item => (
                <Link key={item.href} href={item.href}>
                  <strong>
                    {item.title}
                    <IconArrowRight size={20} />
                  </strong>
                  <span>{item.copy}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
