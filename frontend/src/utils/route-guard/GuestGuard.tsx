'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

// project imports
import Loader from 'components/ui-component/Loader';
import { startDestination } from '@/utils/founderStart';
import useAuth from 'hooks/useAuth';

// types
import { GuardProps } from 'types';

// ==============================|| GUEST GUARD ||============================== //

/**
 * Guest guard for routes having no auth required
 * @param {PropTypes.node} children children element/node
 */

const GuestGuard = ({ children }: GuardProps) => {
  const { isLoading, isLoggedIn, user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && isLoggedIn) {
      router.replace(startDestination(user?.role));
    }
  }, [isLoading, isLoggedIn, user?.role, router]);

  if (isLoading || isLoggedIn) return <Loader />;

  return children;
};

export default GuestGuard;
