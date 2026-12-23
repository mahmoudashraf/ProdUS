'use client';

import { LinearProgress } from '@mui/material';
import type { ReactNode } from 'react';

import { Restricted } from '@/features/platform/admin/UI';
import useAuth from '@/hooks/useAuth';
import { UserRole } from '@/types/auth';

export default function AdminLayout({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <LinearProgress />;
  return user?.role === UserRole.ADMIN ? children : <Restricted />;
}
