import Link from 'next/link';
import type { ReactNode } from 'react';

import css from './public.module.css';

export default function PublicHeader({ children }: { children?: ReactNode }) {
  return (
    <header className={css.top}>
      <div className={css.bar}>
        <Link href="/" aria-label="ProdUS home" className={css.logo}>
          <span aria-hidden />
          ProdUS
        </Link>
        {children}
      </div>
    </header>
  );
}
