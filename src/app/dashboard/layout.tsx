import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { LanguageProvider } from '@/contexts/LanguageContext';
import DashboardNav from '@/components/DashboardNav';
import type { UserRole } from '@/types/database';

const ROLE_LABELS: Record<string, string> = {
  sales_rep: 'Sales Rep',
  sales_supervisor: 'Supervisor',
  bd_manager: 'BD Manager',
};

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, role, email')
    .eq('id', user.id)
    .single();

  async function signOut() {
    'use server';
    const sb = await createClient();
    await sb.auth.signOut();
    redirect('/login');
  }

  const role = (profile?.role ?? 'sales_rep') as UserRole;
  const userName = profile?.full_name ?? user.email ?? 'Staff';
  const roleLabel = ROLE_LABELS[role] ?? role;

  return (
    <LanguageProvider>
      <DashboardNav
        role={role}
        userId={user.id}
        userName={userName}
        roleLabel={roleLabel}
        signOutAction={signOut}
      >
        {children}
      </DashboardNav>
    </LanguageProvider>
  );
}