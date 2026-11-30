'use client';

import { useState } from 'react';
import {
  Users,
  AlertCircle,
  Target,
  ShieldCheck,
  MessageSquareText,
  MapPin,
  Clock,
  CheckCircle2,
  Flag,
  Phone,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatDistance, formatDualEthiopianClock, formatRadius } from '@/lib/geo';
import { getSafeGoogleMapsUrl, hasValidCoordinates } from '@/lib/map-utils';
import MapPinModal, { type MapPinSelection } from '@/components/MapPinModal';
import type {
  AttendanceReviewStatus,
  LocationRecord,
  MerchantVisitRecord,
  RepLatestStatus,
  RepTargetPerformance,
  StatusHistoryRecord,
} from '@/types/database';

type TerritoryFilter = 'all' | 'addis' | 'regional';
type PeriodFilter = 'daily' | 'weekly' | 'monthly';

export default function TeamMonitorPanel({
  latestStatuses,
  statusLogs = [],
  targetPerformance = [],
  recentVisits = [],
  title,
  locations = [],
  canAssignZone = false,
  onUpdated,
}: {
  latestStatuses: RepLatestStatus[];
  statusLogs?: StatusHistoryRecord[];
  targetPerformance?: RepTargetPerformance[];
  recentVisits?: MerchantVisitRecord[];
  title: string;
  locations?: LocationRecord[];
  canAssignZone?: boolean;
  onUpdated?: () => void;
}) {
  const [filter, setFilter] = useState<TerritoryFilter>('all');
  const [period, setPeriod] = useState<PeriodFilter>('daily');
  const [savingRepId, setSavingRepId] = useState<string | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [activeMapPin, setActiveMapPin] = useState<MapPinSelection | null>(null);

  const isAddisRegion = (regionName: string | null) => regionName === 'Addis Ababa';

  const matchesFilter = (regionName: string | null) => {
    if (filter === 'addis') return isAddisRegion(regionName);
    if (filter === 'regional') return !isAddisRegion(regionName);
    return true;
  };

  const filteredStatuses = latestStatuses.filter((r) => matchesFilter(r.region_name));
  const filteredTargets = targetPerformance.filter((r) => matchesFilter(r.region_name));

  const visibleRepIds = new Set(filteredStatuses.map((r) => r.rep_id));
  const repNameById = new Map(latestStatuses.map((r) => [r.rep_id, r]));

  const filteredVisits = recentVisits.filter((v) => visibleRepIds.has(v.rep_id));
  const filteredAttendanceLogs = statusLogs
    .filter((s) => visibleRepIds.has(s.rep_id))
    .filter((s) => s.status === 'checked_in' || s.status === 'checked_out');

  const getPeriodStats = (r: RepTargetPerformance) => {
    if (period === 'daily') {
      return {
        visits: r.visits_today,
        target: r.daily_visit_target || 8,
        convinced: r.convinced_today,
        followUps: r.follow_ups_today,
        notInt: r.not_interested_today,
        sameSpot: r.same_spot_today,
        outOfZone: r.out_of_zone_today,
      };
    }
    if (period === 'weekly') {
      return {
        visits: r.visits_week,
        target: r.weekly_visit_target || 40,
        convinced: r.convinced_week,
        followUps: r.follow_ups_week,
        notInt: r.not_interested_week,
        sameSpot: r.same_spot_week,
        outOfZone: r.out_of_zone_week,
      };
    }
    return {
      visits: r.visits_month,
      target: r.monthly_visit_target || 160,
      convinced: r.convinced_month,
      followUps: r.follow_ups_month,
      notInt: r.not_interested_month,
      sameSpot: r.same_spot_month,
      outOfZone: r.out_of_zone_month,
    };
  };

  const activeCheckedIn = filteredStatuses.filter(
    (r) => r.current_status === 'checked_in' || r.current_status === 'in_field'
  ).length;
  const totalPeriodVisits = filteredTargets.reduce((acc, r) => acc + getPeriodStats(r).visits, 0);
  const totalPeriodTarget = filteredTargets.reduce((acc, r) => acc + getPeriodStats(r).target, 0);
  const totalPeriodConvinced = filteredTargets.reduce((acc, r) => acc + getPeriodStats(r).convinced, 0);
  const totalOpenIssues = filteredTargets.reduce((acc, r) => acc + r.open_issues_count, 0);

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

  async function handleReviewAttendance(eventId: string, nextStatus: AttendanceReviewStatus) {
    setReviewingId(eventId);
    const supabase = createClient();
    const { error } = await supabase.rpc('review_attendance_event', {
      p_event_id: eventId,
      p_review_status: nextStatus,
      p_supervisor_note: reviewNotes[eventId]?.trim() || null,
    });
    setReviewingId(null);
    if (error) {
      alert(error.message);
      return;
    }
    setReviewNotes((prev) => ({ ...prev, [eventId]: '' }));
    onUpdated?.();
  }

  return (
    <>
      <div className="space-y-6">
        {/* Top Executive KPI Cards */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <div className="rounded-xl border-l-4 border-major bg-white p-4 shadow-sm">
            <p className="text-[11px] font-semibold uppercase text-slate-500">Active Reps Today</p>
            <p className="mt-1 text-xl font-bold text-major sm:text-2xl">
              {activeCheckedIn}{' '}
              <span className="text-sm font-medium text-slate-400 sm:text-base">
                / {filteredStatuses.length}
              </span>
            </p>
          </div>
          <div className="rounded-xl border-l-4 border-major bg-white p-4 shadow-sm">
            <p className="text-[11px] font-semibold uppercase text-slate-500">
              {period} Visits / Target
            </p>
            <p className="mt-1 text-xl font-bold text-major sm:text-2xl">
              {totalPeriodVisits}{' '}
              <span className="text-sm font-medium text-slate-400 sm:text-base">
                / {totalPeriodTarget}
              </span>
            </p>
          </div>
          <div className="rounded-xl border-l-4 border-major bg-white p-4 shadow-sm">
            <p className="text-[11px] font-semibold uppercase text-slate-500">
              Convinced ({period})
            </p>
            <p className="mt-1 text-xl font-bold text-major sm:text-2xl">{totalPeriodConvinced}</p>
          </div>
          <div className="rounded-xl border-l-4 border-minor bg-white p-4 shadow-sm">
            <p className="text-[11px] font-semibold uppercase text-slate-500">Open Field Issues</p>
            <p className="mt-1 text-xl font-bold text-minor-dark sm:text-2xl">{totalOpenIssues}</p>
          </div>
        </div>

        {/* 1. Supervisor Check-In (3:00 LT) & Check-Out (11:30 LT) Control */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-major sm:text-lg">
                <Clock className="h-5 w-5 text-minor" />
                Supervisor Check-In (3:00 LT) & Check-Out (11:30 LT) Control
              </h2>
              <p className="text-xs text-slate-500">
                Approve or flag sales rep attendance stamps. Late check-ins (after 3:00 LT) and early check-outs (before 11:30 LT) are flagged automatically.
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
              {(['all', 'addis', 'regional'] as TerritoryFilter[]).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setFilter(tab)}
                  className={`min-h-[34px] rounded-md px-3 py-1 transition ${
                    filter === tab ? 'bg-major text-white' : 'text-slate-600 hover:text-major'
                  }`}
                >
                  {tab === 'all' ? 'All Zones' : tab === 'addis' ? 'Addis Ababa' : 'Regions'}
                </button>
              ))}
            </div>
          </div>

          {filteredAttendanceLogs.length === 0 ? (
            <p className="text-sm text-slate-500">No check-in or check-out logs recorded yet.</p>
          ) : (
            <>
              <div className="space-y-3 md:hidden">
                {filteredAttendanceLogs.slice(0, 15).map((log) => {
                  const rep = repNameById.get(log.rep_id);
                  const dual = formatDualEthiopianClock(log.recorded_at);
                  const status = log.review_status ?? 'pending';
                  return (
                    <div key={log.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-major">{rep?.full_name ?? 'Sales Rep'}</p>
                          <p className="text-[11px] text-slate-500">{rep?.region_name ?? 'Unassigned'}</p>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold capitalize ${
                            status === 'approved'
                              ? 'bg-major text-white'
                              : status === 'flagged'
                              ? 'bg-minor text-white'
                              : 'border border-slate-200 bg-white text-slate-600'
                          }`}
                        >
                          {status}
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="rounded-full bg-major-soft px-2 py-0.5 font-semibold capitalize text-major">
                          {log.status.replace('_', ' ')}
                        </span>
                        <span className="font-bold text-minor-dark">{dual.ethiopian}</span>
                        <span className="text-slate-400">({dual.gregorian})</span>
                        {log.is_late && (
                          <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold text-white">
                            Late (After 3:00 LT)
                          </span>
                        )}
                        {log.is_early_checkout && (
                          <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold text-white">
                            Early Out (Before 11:30 LT)
                          </span>
                        )}
                        {log.distance_meters !== null && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              log.within_geofence
                                ? 'bg-major-soft text-major'
                                : 'bg-minor-soft text-minor-dark'
                            }`}
                          >
                            {formatDistance(log.distance_meters)}
                          </span>
                        )}
                      </div>

                      {log.notes && <p className="mt-1.5 text-xs text-slate-600">Note: {log.notes}</p>}
                      {log.supervisor_note && (
                        <p className="mt-1 text-xs font-semibold text-major">
                          Remark: {log.supervisor_note}
                        </p>
                      )}

                      <div className="mt-3 space-y-2">
                        <input
                          type="text"
                          value={reviewNotes[log.id] ?? ''}
                          onChange={(e) =>
                            setReviewNotes((prev) => ({ ...prev, [log.id]: e.target.value }))
                          }
                          placeholder="Add supervisor remark..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={reviewingId === log.id}
                            onClick={() => void handleReviewAttendance(log.id, 'approved')}
                            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-major px-3 py-2 text-xs font-bold text-white hover:bg-major-dark disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-4 w-4" /> Approve
                          </button>
                          <button
                            type="button"
                            disabled={reviewingId === log.id}
                            onClick={() => void handleReviewAttendance(log.id, 'flagged')}
                            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-minor px-3 py-2 text-xs font-bold text-white hover:bg-minor-dark disabled:opacity-50"
                          >
                            <Flag className="h-4 w-4" /> Flag
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Sales Rep</th>
                      <th className="py-2 pr-3">Event & Time (LT)</th>
                      <th className="py-2 pr-3">GPS & Rep Note</th>
                      <th className="py-2 pr-3">Control Status</th>
                      <th className="py-2">Supervisor Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAttendanceLogs.slice(0, 15).map((log) => {
                      const rep = repNameById.get(log.rep_id);
                      const dual = formatDualEthiopianClock(log.recorded_at);
                      const status = log.review_status ?? 'pending';
                      return (
                        <tr key={log.id} className="align-top">
                          <td className="py-3 pr-3">
                            <div className="font-semibold text-major">{rep?.full_name ?? 'Sales Rep'}</div>
                            <div className="text-[11px] text-slate-400">{rep?.region_name ?? 'Unassigned'}</div>
                          </td>
                          <td className="py-3 pr-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded-full bg-major-soft px-2 py-0.5 font-semibold capitalize text-major">
                                {log.status.replace('_', ' ')}
                              </span>
                              {log.is_late && (
                                <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold text-white">
                                  Late (After 3:00 LT)
                                </span>
                              )}
                              {log.is_early_checkout && (
                                <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold text-white">
                                  Early Out (Before 11:30 LT)
                                </span>
                              )}
                            </div>
                            <div className="mt-1 font-bold text-minor-dark">{dual.ethiopian}</div>
                            <div className="text-[11px] text-slate-400">
                              {dual.gregorian} · {new Date(log.recorded_at).toLocaleDateString()}
                            </div>
                          </td>
                          <td className="py-3 pr-3">
                            {log.distance_meters !== null && (
                              <span
                                className={`inline-block rounded-full px-2 py-0.5 font-semibold ${
                                  log.within_geofence
                                    ? 'bg-major-soft text-major'
                                    : 'bg-minor-soft text-minor-dark'
                                }`}
                              >
                                {formatDistance(log.distance_meters)}{' '}
                                {log.within_geofence ? '(In range)' : '(Out of zone)'}
                              </span>
                            )}
                            {log.notes && <p className="mt-1 text-slate-600">{log.notes}</p>}
                            {log.supervisor_note && (
                              <p className="mt-1 font-medium text-major">Remark: {log.supervisor_note}</p>
                            )}
                          </td>
                          <td className="py-3 pr-3">
                            <span
                              className={`inline-block rounded-full px-2.5 py-0.5 font-bold capitalize ${
                                status === 'approved'
                                  ? 'bg-major text-white'
                                  : status === 'flagged'
                                  ? 'bg-minor text-white'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {status}
                            </span>
                          </td>
                          <td className="py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <input
                                type="text"
                                value={reviewNotes[log.id] ?? ''}
                                onChange={(e) =>
                                  setReviewNotes((prev) => ({ ...prev, [log.id]: e.target.value }))
                                }
                                placeholder="Remark..."
                                className="w-32 rounded border border-slate-300 px-2 py-1 text-[11px]"
                              />
                              <button
                                type="button"
                                disabled={reviewingId === log.id}
                                onClick={() => void handleReviewAttendance(log.id, 'approved')}
                                className="inline-flex items-center gap-1 rounded bg-major px-2 py-1 text-[11px] font-semibold text-white hover:bg-major-dark disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3 w-3" /> Approve
                              </button>
                              <button
                                type="button"
                                disabled={reviewingId === log.id}
                                onClick={() => void handleReviewAttendance(log.id, 'flagged')}
                                className="inline-flex items-center gap-1 rounded bg-minor px-2 py-1 text-[11px] font-semibold text-white hover:bg-minor-dark disabled:opacity-50"
                              >
                                <Flag className="h-3 w-3" /> Flag
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        {/* 2. Target Performance & GPS Audit */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-major sm:text-lg">
                <Target className="h-5 w-5 text-minor" /> Target Performance & Remote GPS Audit
              </h2>
              <p className="text-xs text-slate-500">
                Switch between Daily, Weekly, and Monthly targets across Addis Ababa and Regional teams.
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-minor/40 bg-minor-soft/40 p-1 text-xs font-semibold">
              {(['daily', 'weekly', 'monthly'] as PeriodFilter[]).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setPeriod(tab)}
                  className={`min-h-[34px] rounded-md px-3 py-1 capitalize transition ${
                    period === tab ? 'bg-minor text-white' : 'text-minor-dark hover:bg-white/70'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 md:hidden">
            {filteredTargets.map((row) => {
              const s = getPeriodStats(row);
              const pct = s.target > 0 ? Math.min(100, Math.round((s.visits / s.target) * 100)) : 0;
              const hasFlag = s.sameSpot > 0 || s.outOfZone > 0;
              const onTrack = pct >= 70;
              return (
                <div key={row.rep_id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-major">{row.full_name}</p>
                      <p className="text-[11px] text-slate-500">
                        {row.region_name ?? 'Unassigned'}
                        {row.location_name ? ` — ${row.location_name}` : ''}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        onTrack ? 'bg-major-soft text-major' : 'bg-minor-soft text-minor-dark'
                      }`}
                    >
                      {onTrack ? 'On Track' : 'Needs Coaching'}
                    </span>
                  </div>

                  <div className="mt-2.5">
                    <div className="flex justify-between text-xs font-semibold">
                      <span className="text-major">
                        {s.visits} / {s.target} visits ({period})
                      </span>
                      <span className={onTrack ? 'text-major' : 'text-minor-dark'}>{pct}%</span>
                    </div>
                    <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-white">
                      <div
                        className={`h-full rounded-full ${onTrack ? 'bg-major' : 'bg-minor'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold">
                      <span className="text-major">{s.convinced} Convinced</span> ·{' '}
                      <span className="text-minor-dark">{s.followUps} Follow-up</span>
                    </span>
                    {s.visits > 0 &&
                      (hasFlag ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-minor-soft px-2 py-0.5 font-semibold text-minor-dark">
                          <AlertCircle className="h-3.5 w-3.5" />
                          {s.sameSpot > 0 ? `${s.sameSpot} Same-Spot` : `${s.outOfZone} Out-of-Zone`}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-major-soft px-2 py-0.5 font-semibold text-major">
                          <ShieldCheck className="h-3.5 w-3.5" /> Verified
                        </span>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Sales Representative</th>
                  <th className="py-2 pr-4 capitalize">{period} Target Progress</th>
                  <th className="py-2 pr-4">Outcomes</th>
                  <th className="py-2 pr-4">Remote GPS Integrity</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTargets.map((row) => {
                  const s = getPeriodStats(row);
                  const pct = s.target > 0 ? Math.min(100, Math.round((s.visits / s.target) * 100)) : 0;
                  const hasFlag = s.sameSpot > 0 || s.outOfZone > 0;
                  const onTrack = pct >= 70;

                  return (
                    <tr key={row.rep_id}>
                      <td className="py-3 pr-4">
                        <div className="font-semibold text-major">{row.full_name}</div>
                        <div className="text-xs text-slate-500">
                          {row.region_name ?? 'Unassigned'}
                          {row.location_name ? ` — ${row.location_name}` : ''}
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <div className="w-44">
                          <div className="flex justify-between text-xs font-semibold">
                            <span className="text-major">
                              {s.visits} / {s.target} visits
                            </span>
                            <span className={onTrack ? 'text-major' : 'text-minor-dark'}>{pct}%</span>
                          </div>
                          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full ${onTrack ? 'bg-major' : 'bg-minor'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-xs font-semibold">
                        <span className="text-major">{s.convinced} Convinced</span>
                        <span className="mx-1.5 text-slate-300">|</span>
                        <span className="text-minor-dark">{s.followUps} Follow-up</span>
                        <span className="mx-1.5 text-slate-300">|</span>
                        <span className="text-slate-400">{s.notInt} No</span>
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        {s.visits === 0 ? (
                          <span className="text-slate-400">No reports</span>
                        ) : hasFlag ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-minor-soft px-2.5 py-0.5 font-semibold text-minor-dark">
                            <AlertCircle className="h-3.5 w-3.5" />
                            {s.sameSpot > 0 ? `${s.sameSpot} Same-Spot` : `${s.outOfZone} Out-of-Zone`}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-major-soft px-2.5 py-0.5 font-semibold text-major">
                            <ShieldCheck className="h-3.5 w-3.5" /> Verified Spread
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-xs">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 font-semibold ${
                            onTrack ? 'bg-major-soft text-major' : 'bg-minor-soft text-minor-dark'
                          }`}
                        >
                          {onTrack ? 'On Track' : 'Needs Coaching'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* 3. Recent Merchant Reports & Client Locations */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-major sm:text-lg">
            <MessageSquareText className="h-5 w-5 text-minor" /> Recent Merchant Reports & Client Locations
          </h2>
          {filteredVisits.length === 0 ? (
            <p className="text-sm text-slate-500">No merchant communication reports logged yet.</p>
          ) : (
            <>
              <div className="space-y-3 md:hidden">
                {filteredVisits.slice(0, 15).map((v) => {
                  const safeUrl = getSafeGoogleMapsUrl(v.client_maps_url, v.latitude, v.longitude);
                  const canOpenMap = hasValidCoordinates(v.latitude, v.longitude) || Boolean(safeUrl);
                  return (
                    <div key={v.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-major">{v.business_name}</p>
                          <p className="text-xs text-slate-500">
                            {v.business_type} · {v.contact_name}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                            v.outcome === 'convinced'
                              ? 'bg-major text-white'
                              : v.outcome === 'follow_up'
                              ? 'bg-minor-soft text-minor-dark'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {v.outcome.replace('_', ' ')}
                        </span>
                      </div>

                      <p className="mt-2 text-xs text-slate-700">{v.communication_notes}</p>
                      {v.client_location_note && (
                        <p className="mt-1.5 flex items-start gap-1 text-xs text-slate-600">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-minor" />
                          <span>{v.client_location_note}</span>
                        </p>
                      )}

                      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                        {v.contact_phone && (
                          <a
                            href={`tel:${v.contact_phone}`}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-semibold text-major"
                          >
                            <Phone className="h-3.5 w-3.5 text-minor" /> Call
                          </a>
                        )}
                        {canOpenMap && (
                          <button
                            type="button"
                            onClick={() =>
                              setActiveMapPin({
                                title: `${v.business_name} (${v.business_type})`,
                                subtitle: `${v.rep?.full_name ?? 'Sales Rep'} · ${v.contact_name}`,
                                landmark: v.client_location_note,
                                latitude: v.latitude,
                                longitude: v.longitude,
                                mapsUrl: safeUrl,
                              })
                            }
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-md bg-major px-2.5 py-1 font-semibold text-white"
                          >
                            <MapPin className="h-3 w-3 text-minor" /> Verify Pin on Map
                          </button>
                        )}
                        {v.distance_meters !== null && (
                          <span
                            className={`rounded-full px-2 py-0.5 font-semibold ${
                              v.within_geofence
                                ? 'bg-major-soft text-major'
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

                      <p className="mt-2 text-[11px] text-slate-400">
                        {v.rep?.full_name ?? 'Sales Rep'} · {new Date(v.created_at).toLocaleString()}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Merchant & Contact</th>
                      <th className="py-2 pr-4">Client Location (Review)</th>
                      <th className="py-2 pr-4">Sales Rep & Notes</th>
                      <th className="py-2">Outcome & GPS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredVisits.slice(0, 15).map((v) => {
                      const safeUrl = getSafeGoogleMapsUrl(v.client_maps_url, v.latitude, v.longitude);
                      const canOpenMap = hasValidCoordinates(v.latitude, v.longitude) || Boolean(safeUrl);
                      return (
                        <tr key={v.id} className="align-top">
                          <td className="py-3 pr-4">
                            <div className="font-semibold text-major">{v.business_name}</div>
                            <div className="text-xs text-slate-500">
                              {v.business_type} · {v.contact_name}
                              {v.contact_phone && (
                                <a
                                  href={`tel:${v.contact_phone}`}
                                  className="ml-1.5 font-semibold text-major hover:underline"
                                >
                                  ({v.contact_phone})
                                </a>
                              )}
                            </div>
                            {v.selected_institution && (
                              <div className="mt-0.5 text-[11px] font-semibold text-major">
                                Bank/Wallet: {v.selected_institution}
                              </div>
                            )}
                          </td>
                          <td className="py-3 pr-4 text-xs">
                            {v.client_location_note ? (
                              <p className="flex items-start gap-1 text-slate-700">
                                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-minor" />
                                <span>{v.client_location_note}</span>
                              </p>
                            ) : (
                              <span className="text-slate-400">No landmark text</span>
                            )}
                            {canOpenMap && (
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveMapPin({
                                    title: `${v.business_name} (${v.business_type})`,
                                    subtitle: `${v.rep?.full_name ?? 'Sales Rep'} · ${v.contact_name}`,
                                    landmark: v.client_location_note,
                                    latitude: v.latitude,
                                    longitude: v.longitude,
                                    mapsUrl: safeUrl,
                                  })
                                }
                                className="mt-1 inline-flex items-center gap-1 rounded bg-major-soft px-2 py-0.5 text-[11px] font-semibold text-major hover:bg-major hover:text-white"
                              >
                                <MapPin className="h-3 w-3 text-minor" /> Verify Pin on Map
                              </button>
                            )}
                          </td>
                          <td className="py-3 pr-4 text-xs text-slate-700">
                            <div className="font-semibold text-major">{v.rep?.full_name ?? 'Sales Rep'}</div>
                            <p className="mt-0.5">{v.communication_notes}</p>
                            {v.objection_reason && (
                              <p className="mt-0.5 font-medium text-minor-dark">
                                Challenge: {v.objection_reason}
                              </p>
                            )}
                            <div className="mt-0.5 text-[10px] text-slate-400">
                              {new Date(v.created_at).toLocaleString()}
                            </div>
                          </td>
                          <td className="py-3 text-xs">
                            <div className="flex flex-col items-start gap-1">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                                  v.outcome === 'convinced'
                                    ? 'bg-major text-white'
                                    : v.outcome === 'follow_up'
                                    ? 'bg-minor-soft text-minor-dark'
                                    : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {v.outcome.replace('_', ' ')}
                              </span>
                              {v.distance_meters !== null && (
                                <span
                                  className={`rounded-full px-2 py-0.5 font-semibold ${
                                    v.within_geofence
                                      ? 'bg-major-soft text-major'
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
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        {/* 4. Latest Rep Status & Territory Assignment */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-major sm:text-lg">
            <Users className="h-5 w-5 text-minor" /> {title} — Live Status & Territory Assignment
          </h2>

          <div className="space-y-3 md:hidden">
            {filteredStatuses.map((rep) => {
              const dual = rep.last_event_at ? formatDualEthiopianClock(rep.last_event_at) : null;
              return (
                <div key={rep.rep_id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-major">{rep.full_name}</p>
                      <p className="text-[11px] text-slate-500">{rep.email}</p>
                    </div>
                    <span className="rounded-full bg-major-soft px-2.5 py-0.5 text-[11px] font-semibold capitalize text-major">
                      {rep.current_status ? rep.current_status.replace('_', ' ') : 'No activity'}
                    </span>
                  </div>

                  <div className="mt-2.5">
                    {canAssignZone && locations.length > 0 ? (
                      <select
                        disabled={savingRepId === rep.rep_id}
                        value={rep.assigned_location_id ?? ''}
                        onChange={(e) => void handleAssignZone(rep.rep_id, e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-800 focus:border-minor focus:outline-none disabled:opacity-50"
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
                      <p className="text-xs font-medium text-slate-700">
                        {rep.assigned_location_name ?? 'Unassigned'}
                        {rep.region_name ? ` (${rep.region_name})` : ''}
                      </p>
                    )}
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      {rep.last_distance_meters !== null && (
                        <span
                          className={`rounded-full px-2 py-0.5 font-semibold ${
                            rep.last_within_geofence
                              ? 'bg-major-soft text-major'
                              : 'bg-minor-soft text-minor-dark'
                          }`}
                        >
                          {formatDistance(rep.last_distance_meters)}
                        </span>
                      )}
                    </div>
                    {dual && (
                      <span className="text-[11px] font-semibold text-minor-dark">
                        {dual.ethiopian} ({dual.gregorian})
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Representative</th>
                  <th className="py-2 pr-4">Assigned Territory & Zone</th>
                  <th className="py-2 pr-4">Latest Status</th>
                  <th className="py-2 pr-4">Distance Check</th>
                  <th className="py-2">Last Event (LT)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStatuses.map((rep) => {
                  const dual = rep.last_event_at ? formatDualEthiopianClock(rep.last_event_at) : null;
                  return (
                    <tr key={rep.rep_id}>
                      <td className="py-3 pr-4">
                        <div className="font-semibold text-major">{rep.full_name}</div>
                        <div className="text-xs text-slate-500">{rep.email}</div>
                      </td>
                      <td className="py-3 pr-4 text-slate-700">
                        {canAssignZone && locations.length > 0 ? (
                          <select
                            disabled={savingRepId === rep.rep_id}
                            value={rep.assigned_location_id ?? ''}
                            onChange={(e) => void handleAssignZone(rep.rep_id, e.target.value)}
                            className="max-w-xs rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-minor focus:outline-none disabled:opacity-50"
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
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full bg-major-soft px-2.5 py-0.5 text-xs font-semibold capitalize text-major">
                            {rep.current_status ? rep.current_status.replace('_', ' ') : 'No activity'}
                          </span>
                          {rep.last_is_late && (
                            <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold text-white">
                              Late (3:00 LT)
                            </span>
                          )}
                          {rep.last_is_early_checkout && (
                            <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold text-white">
                              Early Out (11:30 LT)
                            </span>
                          )}
                        </div>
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
                                ? 'bg-major-soft text-major'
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
                        {dual ? (
                          <div>
                            <div className="font-bold text-minor-dark">{dual.ethiopian}</div>
                            <div className="text-[11px] text-slate-400">{dual.gregorian}</div>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <MapPinModal pin={activeMapPin} onClose={() => setActiveMapPin(null)} />
    </>
  );
}