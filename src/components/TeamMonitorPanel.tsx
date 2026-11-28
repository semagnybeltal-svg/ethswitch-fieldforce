'use client';

import { useState } from 'react';
import { Users, TrendingUp, AlertCircle, Video } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatDistance, formatRadius } from '@/lib/geo';
import { zoomIntegration } from '@/lib/integrations/zoom';
import type { LocationRecord, RepLatestStatus, RepPerformance } from '@/types/database';

type TerritoryFilter = 'all' | 'addis' | 'regional';

export default function TeamMonitorPanel({
  latestStatuses,
  performance,
  title,
  locations = [],
  canAssignZone = false,
  onUpdated,
}: {
  latestStatuses: RepLatestStatus[];
  performance: RepPerformance[];
  title: string;
  locations?: LocationRecord[];
  canAssignZone?: boolean;
  onUpdated?: () => void;
}) {
  const [filter, setFilter] = useState<TerritoryFilter>('all');
  const [savingRepId, setSavingRepId] = useState<string | null>(null);

  const isAddisRegion = (regionName: string | null) => regionName === 'Addis Ababa';

  const filteredStatuses = latestStatuses.filter((rep) => {
    if (filter === 'addis') return isAddisRegion(rep.region_name);
    if (filter === 'regional') return !isAddisRegion(rep.region_name);
    return true;
  });

  const filteredPerformance = performance.filter((row) => {
    if (filter === 'addis') return isAddisRegion(row.region_name);
    if (filter === 'regional') return !isAddisRegion(row.region_name);
    return true;
  });

  const totalMerchants = filteredPerformance.reduce((acc, r) => acc + r.total_merchants, 0);
  const totalApproved = filteredPerformance.reduce((acc, r) => acc + r.approved_count, 0);
  const activeCheckedIn = filteredStatuses.filter(
    (r) => r.current_status === 'checked_in' || r.current_status === 'in_field'
  ).length;

  const addisLocations = locations.filter((l) => l.region_name === 'Addis Ababa');
  const regionalLocations = locations.filter((l) => l.region_name !== 'Addis Ababa');

  async function handleAssignZone(repId: string, locationId: string) {
    setSavingRepId(repId);
    const supabase = createClient();
    const { error } = await supabase
      .from('profiles')
      .update({ assigned_location_id: locationId || null, updated_at: new Date().toISOString() })
      .eq('id', repId);

    setSavingRepId(null);
    if (error) {
      alert(`Could not update zone: ${error.message}`);
      return;
    }
    onUpdated?.();
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border-l-4 border-major bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">Active Reps Today</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {activeCheckedIn} / {filteredStatuses.length}
          </p>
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
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Users className="h-5 w-5 text-major" /> {title} — Latest Rep Status
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            {/* Territory Filter: All / Addis Ababa / Regional */}
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
              {(['all', 'addis', 'regional'] as TerritoryFilter[]).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setFilter(tab)}
                  className={`rounded-md px-3 py-1 transition ${
                    filter === tab
                      ? 'bg-major text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'all' ? 'All Zones' : tab === 'addis' ? 'Addis Ababa' : 'Regions'}
                </button>
              ))}
            </div>

            <button
              disabled={!zoomIntegration.isEnabled}
              title="Deferred Zoom integration — see src/lib/integrations/zoom.ts"
              className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-400"
            >
              <Video className="h-3.5 w-3.5" /> Zoom Check-in (Deferred)
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-4">Representative</th>
                <th className="py-2 pr-4">Assigned Territory & Zone</th>
                <th className="py-2 pr-4">Latest Status</th>
                <th className="py-2 pr-4">Distance Check</th>
                <th className="py-2">Last Event Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStatuses.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    No representatives in this territory filter.
                  </td>
                </tr>
              )}
              {filteredStatuses.map((rep) => (
                <tr key={rep.rep_id}>
                  <td className="py-3 pr-4">
                    <div className="font-semibold text-slate-900">{rep.full_name}</div>
                    <div className="text-xs text-slate-500">{rep.email}</div>
                  </td>
                  <td className="py-3 pr-4 text-slate-700">
                    {canAssignZone && locations.length > 0 ? (
                      <select
                        disabled={savingRepId === rep.rep_id}
                        value={rep.assigned_location_id ?? ''}
                        onChange={(e) => void handleAssignZone(rep.rep_id, e.target.value)}
                        className="max-w-xs rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-major focus:outline-none disabled:opacity-50"
                      >
                        <option value="">Unassigned</option>
                        <optgroup label="Addis Ababa (5 km radius)">
                          {addisLocations.map((loc) => (
                            <option key={loc.id} value={loc.id}>
                              {loc.name} ({formatRadius(loc.radius_meters)})
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Regional Hubs (25 km – 1,600 km)">
                          {regionalLocations.map((loc) => (
                            <option key={loc.id} value={loc.id}>
                              {loc.region_name} — {loc.name} ({formatRadius(loc.radius_meters)})
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    ) : (
                      <div>
                        <span className="font-medium">{rep.assigned_location_name ?? 'Unassigned'}</span>
                        {rep.region_name && (
                          <div className="text-xs text-slate-400">
                            {rep.region_name}
                            {rep.assigned_radius_meters
                              ? ` · ${formatRadius(rep.assigned_radius_meters)} limit`
                              : ''}
                          </div>
                        )}
                      </div>
                    )}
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
                        {formatDistance(rep.last_distance_meters)}{' '}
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
                <th className="py-2 pr-4">Territory</th>
                <th className="py-2 pr-4">Check-ins (In-Range)</th>
                <th className="py-2 pr-4">Leads / Target</th>
                <th className="py-2 pr-4">Pending</th>
                <th className="py-2 pr-4">Approved</th>
                <th className="py-2 pr-4">Rejected</th>
                <th className="py-2">Approval Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPerformance.map((row) => (
                <tr key={row.rep_id}>
                  <td className="py-3 pr-4 font-semibold text-slate-900">{row.full_name}</td>
                  <td className="py-3 pr-4 text-xs text-slate-600">
                    {row.region_name ?? 'Unassigned'}
                  </td>
                  <td className="py-3 pr-4 text-slate-700">
                    {row.checkins_30d}{' '}
                    <span className="text-xs text-slate-500">({row.in_geofence_30d} in range)</span>
                  </td>
                  <td className="py-3 pr-4 text-slate-700">
                    {row.total_merchants} / {row.monthly_merchant_target}
                  </td>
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