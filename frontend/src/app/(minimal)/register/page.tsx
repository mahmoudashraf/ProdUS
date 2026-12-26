import { Suspense } from 'react';

import { AccessProgress } from '@/components/authentication/auth-forms/AccessLayout';
import GuestGuard from '@/utils/route-guard/GuestGuard';
import SupabaseRegister from '@/views/authentication/auth3/supabase-register';

// ==============================|| PAGE ||============================== //

export default function RegisterPage() {
  return (
    <Suspense fallback={<AccessProgress>Just a moment…</AccessProgress>}>
      <GuestGuard>
        <SupabaseRegister />
      </GuestGuard>
    </Suspense>
  );
}
