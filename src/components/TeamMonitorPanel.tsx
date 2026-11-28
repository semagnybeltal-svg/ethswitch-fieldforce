'use client';

import { Users, TrendingUp, AlertCircle, Video } from 'lucide-react';
import { zoomIntegration } from '@/lib/integrations/zoom';
import type { RepLatestStatus, RepPerformance } from '@/types/database';

export default function TeamMonitorPanel({
  latestStatuses,
  performance,
  title,
}: {
  latestStatuses: RepLatestStatus[];
  performance: RepPerformance[];
  title: string;
}) {
  const totalMerchants = performance.reduce((acc, r) => acc + r.total_merchants, 0);
  const totalApproved = performance.reduce((acc, r) => acc + r.approved_count, 0);
  const activeCheckedIn = latestStatuses.filter(
    (r) => r.current_status === 'checked_in' || r.current_status === 'in_field'
  ).length;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border-l-4 border-major bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">Active Reps Today</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{activeCheckedIn} / {latestStatuses.length}</p>
        </div>
        <div className="rounded-xl border-l-4 border-minor bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">Merchants Initiated</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{totalMerchants}</p>
        </div>
        <div className="rounded-xl border-l-4 border-major bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">Approved Merchants</p>
          <p className="mt-1 text-2xl font-bold text-major">{totalApproved}</p>
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Users className="h-5 w-5 text-major" /> {title} — Latest Rep Status
          </h2>
          <button
            disabled={!zoomIntegration.isEnabled}
            title="Deferred Zoom integration — see src/lib/integrations/zoom.ts"
            className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-400"
          >
            <Video className="h-3.5 w-3.5" /> Zoom Check-in (Deferred)
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-4">Representative</th>
                <th className="py-2 pr-4">Assigned Zone</th>
                <th className="py-2 pr-4">Latest Status</th>
                <th className="py-2 pr-4">Distance Check</th>
                <th className="py-2">Last Event Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {latestStatuses.map((rep) => (
                <tr key={rep.rep_id}>
                  <td className="py-3 pr-4">
                    <div className="font-semibold text-slate-900">{rep.full_name}</div>
                    <div className="text-xs text-slate-500">{rep.email}</div>
                  </td>
                  <td className="py-3 pr-4 text-slate-700">
                    {rep.assigned_location_name ?? 'Unassigned'}
                    {rep.region_name && <span className="ml-1 text-xs text-slate-400">({rep.region_name})</span>}
                  </td>
                  <td className="py-3 pr-4">
                    <span className="rounded-full bg-major-soft px-2.5 py-0.5 text-xs font-semibold capitalize text-major-dark">
                      {rep.current_status ? rep.current_status.replace('_', ' ') : 'No activity'}
                    </span>
                  </td>
                  <td className="py-3 pr-4 text-xs">
                    {rep.last_location_verified === false ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-minor-dark">
                        <AlertCircle className="h-3.5 w-3.5" /> GPS Unverified
                      </span>
                    ) : rep.last_distance_meters !== null ? (
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-semibold ${
                          rep.last_within_geofence
                            ? 'bg-major-soft text-major-dark'
                            : 'bg-minor-soft text-minor-dark'
                        }`}
                      >
                        {Math.round(rep.last_distance_meters)}m{' '}
                        {rep.last_within_geofence ? '(In range)' : '(Out of range)'}
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="py-3 text-xs text-slate-500">
                    {rep.last_event_at ? new Date(rep.last_event_at).toLocaleString() : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-slate-900">
          <TrendingUp className="h-5 w-5 text-minor" /> Sales Performance (30-Day Pipeline)
        </h2>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-4">Representative</th>
                <th className="py-2 pr-4">Check-ins (In-Range)</th>
                <th className="py-2 pr-4">Leads / Target</th>
                <th className="py-2 pr-4">Pending</th>
                <th className="py-2 pr-4">Approved</th>
                <th className="py-2 pr-4">Rejected</th>
                <th className="py-2">Approval Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {performance.map((row) => (
                <tr key={row.rep_id}>
                  <td className="py-3 pr-4 font-semibold text-slate-900">{row.full_name}</td>
                  <td className="py-3 pr-4 text-slate-700">
                    {row.checkins_30d} <span className="text-xs text-slate-500">({row.in_geofence_30d} in range)</span>
                  </td>
                  <td className="py-3 pr-4 text-slate-700">{row.total_merchants} / {row.monthly_merchant_target}</td>
                  <td className="py-3 pr-4 font-medium text-minor-dark">{row.pending_review_count}</td>
                  <td className="py-3 pr-4 font-bold text-major">{row.approved_count}</td>
                  <td className="py-3 pr-4 text-minor-dark">{row.rejected_count}</td>
                  <td className="py-3 font-bold text-slate-900">{row.approval_rate_pct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
