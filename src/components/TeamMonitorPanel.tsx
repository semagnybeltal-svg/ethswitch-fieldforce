'use client';

import { useState } from 'react';
import {
  Users,
  TrendingUp,
  AlertCircle,
  Video,
  Target,
  ShieldCheck,
  MessageSquareText,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatDistance, formatRadius } from '@/lib/geo';
import { zoomIntegration } from '@/lib/integrations/zoom';
import type {
  LocationRecord,
  MerchantVisitRecord,
  RepDailyMonitoring,
  RepLatestStatus,
  RepPerformance,
} from '@/types/database';

type TerritoryFilter = 'all' | 'addis' | 'regional';

export default function TeamMonitorPanel({
  latestStatuses,
  performance,
  dailyMonitoring = [],
  recentVisits = [],
  title,
  locations = [],
  canAssignZone = false,
  onUpdated,
}: {
  latestStatuses: RepLatestStatus[];
  performance: RepPerformance[];
  dailyMonitoring?: RepDailyMonitoring[];
  recentVisits?: MerchantVisitRecord[];
  title: string;
  locations?: LocationRecord[];
  canAssignZone?: boolean;
  onUpdated?: () => void;
}) {
  const [filter, setFilter] = useState<TerritoryFilter>('all');
  const [savingRepId, setSavingRepId] = useState<string | null>(null);

  const isAddisRegion = (regionName: string | null) => regionName === 'Addis Ababa';

  const matchesFilter = (regionName: string | null) => {
    if (filter === 'addis') return isAddisRegion(regionName);
    if (filter === 'regional') return !isAddisRegion(regionName);
    return true;
  };

  const filteredStatuses = latestStatuses.filter((r) => matchesFilter(r.region_name));
  const filteredPerformance = performance.filter((r) => matchesFilter(r.region_name));
  const filteredMonitoring = dailyMonitoring.filter((r) => matchesFilter(r.region_name));

  const visibleRepIds = new Set(filteredStatuses.map((r) => r.rep_id));
  const filteredVisits = recentVisits.filter((v) => visibleRepIds.has(v.rep_id));

  const activeCheckedIn = filteredStatuses.filter(
    (r) => r.current_status === 'checked_in' || r.current_status === 'in_field'
  ).length;
  const totalVisitsToday = filteredMonitoring.reduce((acc, r) => acc + r.visits_today, 0);
  const totalDailyTarget = filteredMonitoring.reduce((acc, r) => acc + r.daily_visit_target, 0);
  const totalConvincedToday = filteredMonitoring.reduce((acc, r) => acc + r.convinced_today, 0);
  const totalApproved = filteredPerformance.reduce((acc, r) => acc + r.approved_count, 0);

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
      {/* Top KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border-l-4 border-major bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">Active Reps Today</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {activeCheckedIn} / {filteredStatuses.length}
          </p>
        </div>
        <div className="rounded-xl border-l-4 border-major bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">Pitches Today / Target</p>
          <p className="mt-1 text-2xl font-bold text-major">
            {totalVisitsToday} <span className="text-base font-medium text-slate-400">/ {totalDailyTarget}</span>
          </p>
        </div>
        <div className="rounded-xl border-l-4 border-minor bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">Convinced Today</p>
          <p className="mt-1 text-2xl font-bold text-minor-dark">{totalConvincedToday}</p>
        </div>
        <div className="rounded-xl border-l-4 border-major bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">Approved ETHQR</p>
          <p className="mt-1 text-2xl font-bold text-major">{totalApproved}</p>
        </div>
      </div>

      {/* Remote Digital Target & Field Integrity Monitor */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <Target className="h-5 w-5 text-major" /> Remote Daily Target & Digital Field Audit
            </h2>
            <p className="text-xs text-slate-500">
              Tracks daily merchant outreach targets and flags same-spot or out-of-zone reporting automatically.
            </p>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
            {(['all', 'addis', 'regional'] as TerritoryFilter[]).map((tab) => (
              <button
                key={tab}
                onClick={() => setFilter(tab)}
                className={`rounded-md px-3 py-1 transition ${
                  filter === tab ? 'bg-major text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'all' ? 'All Zones' : tab === 'addis' ? 'Addis Ababa' : 'Regions'}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-4">Representative</th>
                <th className="py-2 pr-4">Today&apos;s Target Progress</th>
                <th className="py-2 pr-4">Convinced / Follow-Up / No</th>
                <th className="py-2 pr-4">Remote GPS Integrity</th>
                <th className="py-2">Last Pitch Report</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredMonitoring.map((row) => {
                const target = row.daily_visit_target || 8;
                const pct = Math.min(100, Math.round((row.visits_today / target) * 100));
                const hasFlag = row.same_spot_flags_today > 0 || row.out_of_zone_visits_today > 0;

                return (
                  <tr key={row.rep_id}>
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-slate-900">{row.full_name}</div>
                      <div className="text-xs text-slate-500">
                        {row.region_name ?? 'Unassigned'}
                        {row.location_name ? ` — ${row.location_name}` : ''}
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <div className="w-40">
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="text-slate-700">
                            {row.visits_today} / {target}
                          </span>
                          <span className={pct >= 75 ? 'text-major' : 'text-minor-dark'}>
                            {pct}%
                          </span>
                        </div>
                        <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${pct >= 75 ? 'bg-major' : 'bg-minor'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-xs font-semibold">
                      <span className="text-major">{row.convinced_today} Convinced</span>
                      <span className="mx-1.5 text-slate-300">|</span>
                      <span className="text-minor-dark">{row.follow_ups_today} Follow-up</span>
                      <span className="mx-1.5 text-slate-300">|</span>
                      <span className="text-slate-500">{row.not_interested_today} No</span>
                    </td>
                    <td className="py-3 pr-4 text-xs">
                      {row.visits_today === 0 ? (
                        <span className="text-slate-400">No reports today</span>
                      ) : hasFlag ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-minor-soft px-2.5 py-0.5 font-semibold text-minor-dark">
                          <AlertCircle className="h-3.5 w-3.5" />
                          {row.same_spot_flags_today > 0
                            ? `${row.same_spot_flags_today} Same-Spot`
                            : `${row.out_of_zone_visits_today} Out-of-Zone`}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-major-soft px-2.5 py-0.5 font-semibold text-major-dark">
                          <ShieldCheck className="h-3.5 w-3.5" /> Verified Field Spread
                        </span>
                      )}
                    </td>
                    <td className="py-3 text-xs text-slate-500">
                      {row.last_visit_at ? new Date(row.last_visit_at).toLocaleString() : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Live Merchant Communication Feed */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-slate-900">
          <MessageSquareText className="h-5 w-5 text-minor" /> Recent Merchant Pitch Reports
        </h2>
        {filteredVisits.length === 0 ? (
          <p className="text-sm text-slate-500">No merchant communication reports logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Merchant & Type</th>
                  <th className="py-2 pr-4">Representative</th>
                  <th className="py-2 pr-4">Outcome</th>
                  <th className="py-2 pr-4">Communication & Feedback</th>
                  <th className="py-2">Distance / Check</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredVisits.slice(0, 12).map((v) => (
                  <tr key={v.id} className="align-top">
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-slate-900">{v.business_name}</div>
                      <div className="text-xs text-slate-500">
                        {v.business_type} · {v.contact_name}
                        {v.contact_phone ? ` (${v.contact_phone})` : ''}
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-700">
                      {v.rep?.full_name ?? 'Sales Rep'}
                      <div className="text-[11px] text-slate-400">
                        {new Date(v.created_at).toLocaleString()}
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                          v.outcome === 'convinced'
                            ? 'bg-major text-white'
                            : v.outcome === 'follow_up'
                            ? 'bg-minor-soft text-minor-dark'
                            : 'bg-minor text-white'
                        }`}
                      >
                        {v.outcome.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-700">
                      <p>{v.communication_notes}</p>
                      {v.objection_reason && (
                        <p className="mt-0.5 font-medium text-minor-dark">
                          Objection: {v.objection_reason}
                        </p>
                      )}
                      {v.follow_up_date && (
                        <p className="mt-0.5 font-semibold text-major-dark">
                          Follow-up date: {v.follow_up_date}
                        </p>
                      )}
                    </td>
                    <td className="py-3 text-xs">
                      <div className="flex flex-col items-start gap-1">
                        {v.distance_meters !== null && (
                          <span
                            className={`rounded-full px-2 py-0.5 font-semibold ${
                              v.within_geofence
                                ? 'bg-major-soft text-major-dark'
                                : 'bg-minor-soft text-minor-dark'
                            }`}
                          >
                            {formatDistance(v.distance_meters)}
                          </span>
                        )}
                        {v.same_spot_flag && (
                          <span className="rounded-full bg-minor px-2 py-0.5 text-[11px] font-semibold text-white">
                            Same-Spot GPS
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Latest Rep Attendance & Zone Assignment */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Users className="h-5 w-5 text-major" /> {title} — Attendance & Zone Assignment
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
                <th className="py-2 pr-4">Assigned Territory & Zone</th>
                <th className="py-2 pr-4">Latest Status</th>
                <th className="py-2 pr-4">Distance Check</th>
                <th className="py-2">Last Event Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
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

      {/* 30-Day Monthly Conversion Summary */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-slate-900">
          <TrendingUp className="h-5 w-5 text-minor" /> 30-Day Conversion & QR Approval Summary
        </h2>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-4">Representative</th>
                <th className="py-2 pr-4">Territory</th>
                <th className="py-2 pr-4">Check-ins (In-Range)</th>
                <th className="py-2 pr-4">QR Leads / Monthly Target</th>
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