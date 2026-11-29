/* eslint-disable @next/next/no-img-element */
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import NotificationBell from '@/components/NotificationBell';
import DashboardNav from '@/components/DashboardNav';
import PwaInstallBanner from '@/components/PwaInstallBanner';
import OfflineSyncBanner from '@/components/OfflineSyncBanner';
import type { UserRole } from '@/types/database';

const ROLE_LABELS: Record<string, string> = {
  sales_rep: 'Sales Representative',
  sales_supervisor: 'Sales Supervisor',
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

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b-2 border-minor bg-white shadow-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-4 sm:py-3">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link href="/dashboard" className="flex shrink-0 items-center gap-2">
              <img
                src="/ethswitch-logo.png"
                alt="EthSwitch Logo"
                className="h-9 w-auto object-contain sm:h-10"
              />
              <span className="hidden items-center border-l border-slate-200 pl-2.5 sm:inline-flex">
                <span className="text-sm font-extrabold tracking-tight text-major">
                  Field<span className="text-minor">Force</span>
                </span>
              </span>
            </Link>
            {profile && (
              <span className="truncate rounded-full bg-minor px-2.5 py-0.5 text-[11px] font-semibold text-white sm:text-xs">
                {ROLE_LABELS[profile.role] ?? profile.role}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <NotificationBell />
            <span className="hidden text-sm font-medium text-major md:inline">
              {profile?.full_name ?? user.email}
            </span>
            <form action={signOut}>
              <button
                type="submit"
                className="min-h-[40px] rounded-lg border border-major/30 px-3 py-1.5 text-xs font-semibold text-major hover:bg-major hover:text-white"
              >
                Sign Out
              </button>
            </form>
          </div>
        </div>
      </header>

      <PwaInstallBanner />
      <DashboardNav role={role} />

      <main className="mx-auto max-w-6xl px-3 pt-5 pb-24 sm:px-4 md:py-6 md:pb-8">
        <OfflineSyncBanner />
        {children}
      </main>
    </div>
  );
}