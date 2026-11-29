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
  MapPin,
  ExternalLink,
  Copy,
  CheckCircle2,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatDistance, formatDualEthiopianClock, formatRadius, getEthiopiaDateISO } from '@/lib/geo';
import { zoomIntegration } from '@/lib/integrations/zoom';
import type {
  EngagementStage,
  LocationRecord,
  MerchantVisitRecord,
  RepLatestStatus,
  RepPerformance,
  RepTargetPerformance,
} from '@/types/database';

type TerritoryFilter = 'all' | 'addis' | 'regional';
type PeriodFilter = 'daily' | 'weekly' | 'monthly';

const STAGE_LABELS: Record<EngagementStage, string> = {
  visited: 'Visited',
  referred: 'Referred',
  qr_issued: 'QR Issued',
  first_payment: 'First Payment',
  active: 'Active (30d)',
};

function getMapReviewUrl(visit: MerchantVisitRecord): string | null {
  if (visit.client_maps_url && /^https?:\/\//i.test(visit.client_maps_url.trim())) {
    return visit.client_maps_url.trim();
  }
  if (visit.latitude !== null && visit.longitude !== null) {
    return `https://www.google.com/maps?q=${visit.latitude},${visit.longitude}`;
  }
  return null;
}

export default function TeamMonitorPanel({
  latestStatuses,
  performance,
  targetPerformance = [],
  recentVisits = [],
  title,
  locations = [],
  canAssignZone = false,
  onUpdated,
}: {
  latestStatuses: RepLatestStatus[];
  performance: RepPerformance[];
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
  const [copiedTeam, setCopiedTeam] = useState(false);

  const isAddisRegion = (regionName: string | null) => regionName === 'Addis Ababa';

  const matchesFilter = (regionName: string | null) => {
    if (filter === 'addis') return isAddisRegion(regionName);
    if (filter === 'regional') return !isAddisRegion(regionName);
    return true;
  };

  const filteredStatuses = latestStatuses.filter((r) => matchesFilter(r.region_name));
  const filteredPerformance = performance.filter((r) => matchesFilter(r.region_name));
  const filteredTargets = targetPerformance.filter((r) => matchesFilter(r.region_name));

  const visibleRepIds = new Set(filteredStatuses.map((r) => r.rep_id));
  const filteredVisits = recentVisits.filter((v) => visibleRepIds.has(v.rep_id));

  const getPeriodStats = (r: RepTargetPerformance) => {
    if (period === 'daily') {
      return {
        visits: r.visits_today,
        target: r.daily_visit_target || 8,
        convinced: r.convinced_today,
        demos: r.demos_today,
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
        demos: r.demos_week,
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
      demos: r.demos_month,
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
  const totalPeriodDemos = filteredTargets.reduce((acc, r) => acc + getPeriodStats(r).demos, 0);
  const totalPendingOver5d = filteredTargets.reduce((acc, r) => acc + r.pending_over_5d_count, 0);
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

  async function handleCopyTeamSummary() {
    const scopeLabel = filter === 'all' ? 'All Zones' : filter === 'addis' ? 'Addis Ababa' : 'Regions';
    const lines = [
      `#EthQR_Team_Summary (${period.toUpperCase()} · ${scopeLabel})`,
      `Date: ${getEthiopiaDateISO()}`,
      `Active PASAs Today: ${activeCheckedIn} / ${filteredStatuses.length}`,
      `Total Pitches: ${totalPeriodVisits} / ${totalPeriodTarget}`,
      `ETB 1 Live Demos: ${totalPeriodDemos}`,
      `Bank/Wallet Referrals Pending Over 5 Days: ${totalPendingOver5d}`,
      `Open Field Issues: ${totalOpenIssues}`,
      '',
      'PASA BREAKDOWN',
      ...filteredTargets.map((r) => {
        const s = getPeriodStats(r);
        return `- ${r.full_name} (${r.region_name ?? 'Unassigned'}): ${s.visits}/${s.target} pitches | ${s.demos} demos | ${s.convinced} convinced`;
      }),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedTeam(true);
      setTimeout(() => setCopiedTeam(false), 3000);
    } catch {
      alert('Could not copy automatically. Please allow clipboard access in your browser.');
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Executive KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border-l-4 border-major bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Active PASAs Today</p>
          <p className="mt-1 text-2xl font-bold text-major">
            {activeCheckedIn} <span className="text-base font-medium text-slate-400">/ {filteredStatuses.length}</span>
          </p>
        </div>
        <div className="rounded-xl border-l-4 border-major bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-slate-500">{period} Pitches / Target</p>
          <p className="mt-1 text-2xl font-bold text-major">
            {totalPeriodVisits}{' '}
            <span className="text-base font-medium text-slate-400">/ {totalPeriodTarget}</span>
          </p>
        </div>
        <div className="rounded-xl border-l-4 border-minor bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-slate-500">ETB 1 Demos ({period})</p>
          <p className="mt-1 text-2xl font-bold text-minor-dark">{totalPeriodDemos}</p>
        </div>
        <div className="rounded-xl border-l-4 border-minor bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Bank SLA Over 5 Days</p>
          <p className="mt-1 text-2xl font-bold text-minor-dark">{totalPendingOver5d}</p>
        </div>
        <div className="rounded-xl border-l-4 border-minor bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Open Field Issues</p>
          <p className="mt-1 text-2xl font-bold text-minor-dark">{totalOpenIssues}</p>
        </div>
      </div>

      {/* Daily / Weekly / Monthly Target Performance & GPS Audit */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-major">
              <Target className="h-5 w-5 text-minor" /> Target Performance & Remote GPS Audit
            </h2>
            <p className="text-xs text-slate-500">
              Switch between Daily, Weekly, and Monthly targets across Addis Ababa and Regional teams.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyTeamSummary()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-minor bg-minor-soft/50 px-3 py-1.5 text-xs font-semibold text-minor-dark hover:bg-minor hover:text-white"
            >
              {copiedTeam ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedTeam ? 'Copied Summary!' : 'Copy Telegram Summary'}
            </button>

            <div className="inline-flex rounded-lg border border-minor/40 bg-minor-soft/40 p-1 text-xs font-semibold">
              {(['daily', 'weekly', 'monthly'] as PeriodFilter[]).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setPeriod(tab)}
                  className={`rounded-md px-3 py-1 capitalize transition ${
                    period === tab ? 'bg-minor text-white' : 'text-minor-dark hover:bg-white/70'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
              {(['all', 'addis', 'regional'] as TerritoryFilter[]).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setFilter(tab)}
                  className={`rounded-md px-3 py-1 transition ${
                    filter === tab ? 'bg-major text-white' : 'text-slate-600 hover:text-major'
                  }`}
                >
                  {tab === 'all' ? 'All Zones' : tab === 'addis' ? 'Addis Ababa' : 'Regions'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-4">PASA / Representative</th>
                <th className="py-2 pr-4 capitalize">{period} Target Progress</th>
                <th className="py-2 pr-4">Demos & Outcomes</th>
                <th className="py-2 pr-4">Remote GPS Integrity</th>
                <th className="py-2">Status & SLA</th>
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
                            {s.visits} / {s.target} pitches
                          </span>
                          <span className={onTrack ? 'text-major' : 'text-minor-dark'}>{pct}%</span>
                        </div>
                        <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${onTrack ? 'bg-major' : 'bg-minor'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        {period === 'monthly' && (
                          <p className="mt-1 text-[11px] text-slate-500">
                            Funnel: {row.referred_month} Ref · {row.qr_issued_month} QR · {row.active_month} Active
                          </p>
                        )}
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-xs font-semibold">
                      <div className="text-minor-dark">{s.demos} ETB 1 Demos</div>
                      <div className="mt-0.5 text-[11px]">
                        <span className="text-major">{s.convinced} Convinced</span>
                        <span className="mx-1 text-slate-300">|</span>
                        <span className="text-slate-600">{s.followUps} Follow-up</span>
                        <span className="mx-1 text-slate-300">|</span>
                        <span className="text-slate-400">{s.notInt} No</span>
                      </div>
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
                      <div className="flex flex-col items-start gap-1">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 font-semibold ${
                            onTrack ? 'bg-major-soft text-major' : 'bg-minor-soft text-minor-dark'
                          }`}
                        >
                          {onTrack ? 'On Track' : 'Needs Coaching'}
                        </span>
                        {row.pending_over_5d_count > 0 && (
                          <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold text-white">
                            {row.pending_over_5d_count} Bank SLA Over 5d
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
      </section>

      {/* Live Merchant Communication Feed with EthQR Funnel, Bank/Wallet & Client Location Review */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-major">
          <MessageSquareText className="h-5 w-5 text-minor" /> Recent Merchant Pitch Reports & Client Locations
        </h2>
        {filteredVisits.length === 0 ? (
          <p className="text-sm text-slate-500">No merchant communication reports logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Merchant & Payments</th>
                  <th className="py-2 pr-4">EthQR Stage & Bank/Wallet</th>
                  <th className="py-2 pr-4">Client Location (Review)</th>
                  <th className="py-2 pr-4">PASA & Notes</th>
                  <th className="py-2">GPS Audit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredVisits.slice(0, 15).map((v) => {
                  const mapUrl = getMapReviewUrl(v);
                  return (
                    <tr key={v.id} className="align-top">
                      <td className="py-3 pr-4">
                        <div className="font-semibold text-major">{v.business_name}</div>
                        <div className="text-xs text-slate-500">
                          {v.business_type} · {v.contact_name}
                          {v.contact_phone ? ` (${v.contact_phone})` : ''}
                        </div>
                        {v.payment_methods?.length > 0 && (
                          <p className="mt-1 text-[11px] text-slate-500">
                            Pays: {v.payment_methods.join(', ')}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="rounded-full bg-major px-2 py-0.5 text-[11px] font-semibold text-white">
                            {STAGE_LABELS[v.engagement_stage] ?? v.engagement_stage}
                          </span>
                          {v.ethqr_demo_done && (
                            <span className="rounded-full bg-minor-soft px-2 py-0.5 text-[11px] font-semibold text-minor-dark">
                              ETB 1 Demo
                            </span>
                          )}
                        </div>
                        {v.selected_institution && (
                          <div className="mt-1 font-semibold text-major">
                            {v.selected_institution}
                            {v.referral_id && (
                              <span className="ml-1 font-mono text-[11px] text-slate-500">
                                ({v.referral_id})
                              </span>
                            )}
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
                        {mapUrl && (
                          <a
                            href={mapUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1 inline-flex items-center gap-1 rounded bg-major-soft px-2 py-0.5 text-[11px] font-semibold text-major hover:bg-major hover:text-white"
                          >
                            Review on Map <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-700">
                        <div className="font-semibold text-major">{v.rep?.full_name ?? 'PASA'}</div>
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
        )}
      </section>

      {/* Latest Rep Attendance & Zone Assignment */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-bold text-major">
            <Users className="h-5 w-5 text-minor" /> {title} — Attendance & Zone Assignment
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
                <th className="py-2 pr-4">PASA / Representative</th>
                <th className="py-2 pr-4">Assigned Territory & Zone</th>
                <th className="py-2 pr-4">Latest Status</th>
                <th className="py-2 pr-4">Distance Check</th>
                <th className="py-2">Last Event (Dual Clock)</th>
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
                            Late Check-In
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
                          <div className="font-medium text-major">{dual.gregorian}</div>
                          <div className="text-[11px] text-slate-400">{dual.ethiopian}</div>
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

      {/* 30-Day Monthly Conversion Summary */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-major">
          <TrendingUp className="h-5 w-5 text-minor" /> 30-Day Conversion & QR Approval Summary
        </h2>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-4">PASA / Representative</th>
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
                  <td className="py-3 pr-4 font-semibold text-major">{row.full_name}</td>
                  <td className="py-3 pr-4 text-xs text-slate-600">{row.region_name ?? 'Unassigned'}</td>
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
                  <td className="py-3 font-bold text-major">{row.approval_rate_pct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}