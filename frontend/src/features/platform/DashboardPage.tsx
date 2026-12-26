'use client';

import { redirect, useSearchParams } from 'next/navigation';

import useAuth from '@/hooks/useAuth';
import { UserRole } from '@/types/auth';

import AdminDashboardContent from './AdminDashboardContent';
import ProductizationLaunchpad from './ProductizationLaunchpad';
import TeamDeliveryWorkspace from './TeamDeliveryWorkspace';
export default function DashboardPage() {
  const { user } = useAuth();
  const params = useSearchParams();

  if (user?.role === UserRole.PRODUCT_OWNER) {
    return <ProductizationLaunchpad />;
  }

  if (
    user?.role === UserRole.TEAM_MANAGER ||
    user?.role === UserRole.SPECIALIST ||
    user?.role === UserRole.ADVISOR
  ) {
    if (!params?.get('view') && !params?.get('tools')) redirect('/expert-network');
    return <TeamDeliveryWorkspace />;
  }

  return user?.role === UserRole.ADMIN ? <AdminDashboardContent /> : null;
}
