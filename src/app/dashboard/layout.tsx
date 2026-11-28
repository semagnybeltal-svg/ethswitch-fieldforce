import { redirect } from 'next/navigation';
import Link from 'next/link';
import { connection } from 'next/server';
import { createClient } from '@/lib/supabase/server';

const ROLE_LABELS: Record<string, string> = {
  sales_rep: 'Sales Representative',
  sales_supervisor: 'Sales Supervisor',
  bd_manager: 'Business Development Manager',
};

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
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

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b-2 border-minor bg-major text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5">
          <div className="flex items-center gap-3">
            <Link href="/dashboard" className="text-lg font-bold tracking-tight">
              EthSwitch <span className="text-minor-soft">FieldForce</span>
            </Link>
            {profile && (
              <span className="rounded-full bg-minor px-2.5 py-0.5 text-xs font-semibold text-white">
                {ROLE_LABELS[profile.role] ?? profile.role}
              </span>
            )}
          </div>

          <div className="flex items-center gap-4">
            <span className="hidden text-sm text-major-soft sm:inline">
              {profile?.full_name ?? user.email}
            </span>
            <form action={signOut}>
              <button
                type="submit"
                className="rounded-lg border border-white/40 px-3 py-1.5 text-xs font-semibold text-white hover:bg-major-dark"
              >
                Sign Out
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}