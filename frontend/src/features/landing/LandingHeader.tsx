import { IconArrowRight } from '@tabler/icons-react';
import Link from 'next/link';

import useAuth from '@/hooks/useAuth';

import base from './public.module.css';
import PublicHeader from './PublicHeader';
import css from './welcome.module.css';

export default function LandingHeader({ audience }: { audience: 'owners' | 'experts' }) {
  const { isLoggedIn } = useAuth();
  const owners = audience === 'owners';

  return (
    <PublicHeader>
      <nav className={css.audiences} aria-label="Audience">
        <Link href="/" aria-current={owners ? 'page' : undefined}>
          <span>For&nbsp;</span>Owners
        </Link>
        <Link href="/join-experts" aria-current={!owners ? 'page' : undefined}>
          <span>For&nbsp;</span>Experts
        </Link>
      </nav>
      <nav aria-label="Explore" className={css.nav}>
        {owners ? (
          <>
            <a className={base.link} href="#story">
              See an example
            </a>
            <a className={base.link} href="#help">
              Find help
            </a>
          </>
        ) : (
          <>
            <a className={base.link} href="#briefs">
              Sample briefs
            </a>
            <a className={base.link} href="#join">
              How to join
            </a>
          </>
        )}
      </nav>
      <Link className={base.link} href={isLoggedIn ? '/dashboard' : '/login'}>
        {isLoggedIn ? 'Home' : 'Sign in'}
        <IconArrowRight size={19} />
      </Link>
    </PublicHeader>
  );
}
