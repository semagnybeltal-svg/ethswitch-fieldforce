/* eslint-disable @next/next/no-img-element */
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import NotificationBell from '@/components/NotificationBell';
import DashboardNav from '@/components/DashboardNav';
import type { UserRole } from '@/types/database';

const ROLE_LABELS: Record<string, string> = {
  sales_rep: 'PASA · Sales Representative',
  sales_supervisor: 'Sales Supervisor',
  bd_manager: 'Business Development Manager',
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
      <header className="border-b-2 border-minor bg-white shadow-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/dashboard" className="flex items-center gap-2.5">
              <img
                src="/ethswitch-logo.png"
                alt="EthSwitch Logo"
                className="h-10 w-auto object-contain"
              />
              <span className="hidden items-center gap-1.5 border-l border-slate-200 pl-2.5 sm:inline-flex">
                <span className="text-sm font-extrabold tracking-tight text-major">
                  Ethio<span className="text-minor">Pay</span>
                </span>
                <span className="rounded bg-major-soft px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-major">
                  EthQR FieldForce
                </span>
              </span>
            </Link>
            {profile && (
              <span className="rounded-full bg-minor px-2.5 py-0.5 text-xs font-semibold text-white">
                {ROLE_LABELS[profile.role] ?? profile.role}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <NotificationBell />
            <span className="hidden text-sm font-medium text-major sm:inline">
              {profile?.full_name ?? user.email}
            </span>
            <form action={signOut}>
              <button
                type="submit"
                className="rounded-lg border border-major/30 px-3 py-1.5 text-xs font-semibold text-major hover:bg-major hover:text-white"
              >
                Sign Out
              </button>
            </form>
          </div>
        </div>
      </header>

      <DashboardNav role={role} />

      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}