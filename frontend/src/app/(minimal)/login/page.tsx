import { Suspense } from 'react';

import { AccessProgress } from '@/components/authentication/auth-forms/AccessLayout';
import GuestGuard from '@/utils/route-guard/GuestGuard';
import SupabaseLogin from '@/views/authentication/auth3/supabase-login';

// ==============================|| PAGE ||============================== //

export default function LoginPage() {
  return (
    <Suspense fallback={<AccessProgress>Just a moment…</AccessProgress>}>
      <GuestGuard>
        <SupabaseLogin />
      </GuestGuard>
    </Suspense>
  );
}
