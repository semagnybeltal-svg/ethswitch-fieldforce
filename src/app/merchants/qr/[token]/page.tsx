import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export default async function MerchantQrResolutionPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const supabase = await createClient();

  const { data: merchant } = await supabase
    .from('merchants')
    .select(
      '*, locations(name, region_name), initiator:profiles!merchants_initiated_by_fkey(full_name, email)'
    )
    .eq('qr_token', token)
    .single();

  if (!merchant) notFound();

  const [{ data: stageHistory }, { data: decisions }] = await Promise.all([
    supabase
      .from('merchant_stage_history')
      .select('*, actor:profiles!merchant_stage_history_changed_by_fkey(full_name)')
      .eq('merchant_id', merchant.id)
      .order('created_at', { ascending: false }),
    supabase
      .from('merchant_decisions')
      .select('*, decider:profiles!merchant_decisions_decided_by_fkey(full_name)')
      .eq('merchant_id', merchant.id)
      .order('created_at', { ascending: false }),
  ]);

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <Link href="/dashboard" className="text-sm font-semibold text-major hover:underline">
        ← Back to EthSwitch Dashboard
      </Link>

      <div className="rounded-xl border-t-4 border-major bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono text-xs text-slate-400">QR TOKEN: {merchant.qr_token}</p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">{merchant.business_name}</h1>
            <p className="text-sm text-slate-600">
              Owner: {merchant.owner_name} · Phone: {merchant.phone}
            </p>
          </div>
          <span className="rounded-full bg-minor px-3 py-1 text-xs font-bold uppercase text-white">
            {merchant.current_stage.replace('_', ' ')}
          </span>
        </div>

        <dl className="mt-5 grid gap-3 border-t border-slate-100 pt-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-slate-500">Initiated By</dt>
            <dd className="font-semibold text-slate-900">
              {merchant.initiator?.full_name} ({merchant.initiator?.email})
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Zone / Category</dt>
            <dd className="font-semibold text-slate-900">
              {merchant.locations?.name ?? 'Unassigned'} · {merchant.category}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Address</dt>
            <dd className="text-slate-800">{merchant.address ?? 'Not provided'}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Captured Coordinates</dt>
            <dd className="font-mono text-xs text-slate-700">
              {merchant.latitude && merchant.longitude
                ? `${merchant.latitude.toFixed(5)}, ${merchant.longitude.toFixed(5)}`
                : 'Not captured'}
            </dd>
          </div>
        </dl>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">BD Manager Decisions</h2>
        {!decisions || decisions.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No formal decisions recorded yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {decisions.map((d) => (
              <li key={d.id} className="py-2.5">
                <span className="font-bold uppercase text-major">{d.decision}</span>
                <span className="ml-2 text-slate-700">— {d.reason}</span>
                <div className="text-xs text-slate-400">
                  By {d.decider?.full_name} on {new Date(d.created_at).toLocaleString()}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">Registration Stage History</h2>
        <ul className="mt-3 divide-y divide-slate-100 text-sm">
          {(stageHistory ?? []).map((h) => (
            <li key={h.id} className="flex flex-wrap justify-between gap-2 py-2.5">
              <div>
                <span className="font-semibold capitalize text-slate-900">
                  {h.from_stage ? `${h.from_stage.replace('_', ' ')} → ` : ''}
                  {h.to_stage.replace('_', ' ')}
                </span>
                {h.notes && <p className="text-xs text-slate-500">{h.notes}</p>}
              </div>
              <div className="text-right text-xs text-slate-400">
                <div>{h.actor?.full_name}</div>
                <div>{new Date(h.created_at).toLocaleString()}</div>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}