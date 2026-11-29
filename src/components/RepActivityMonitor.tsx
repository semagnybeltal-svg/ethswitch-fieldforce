'use client';

import { useMemo, useState } from 'react';
import {
  Activity,
  Clock,
  MessageSquareText,
  AlertTriangle,
  CalendarCheck,
  MapPin,
  ExternalLink,
} from 'lucide-react';
import { formatDistance, formatDualEthiopianClock } from '@/lib/geo';
import type {
  DailyPlanRecord,
  FieldIssueRecord,
  MerchantVisitRecord,
  RepLatestStatus,
  StatusHistoryRecord,
} from '@/types/database';

type ActivityKind = 'all' | 'attendance' | 'pitch' | 'issue' | 'plan';

interface TimelineItem {
  id: string;
  kind: Exclude<ActivityKind, 'all'>;
  timestamp: string;
  repId: string;
  repName: string;
  repZone: string;
  title: string;
  detail: string;
  badges: { text: string; tone: 'major' | 'minor' }[];
  mapUrl: string | null;
}

export default function RepActivityMonitor({
  reps,
  statusLogs,
  visits,
  issues,
  plans,
  isBdManager,
}: {
  reps: RepLatestStatus[];
  statusLogs: StatusHistoryRecord[];
  visits: MerchantVisitRecord[];
  issues: FieldIssueRecord[];
  plans: DailyPlanRecord[];
  isBdManager: boolean;
}) {
  const [selectedRepId, setSelectedRepId] = useState<string>('all');
  const [kindFilter, setKindFilter] = useState<ActivityKind>('all');

  const repMap = useMemo(() => {
    const m = new Map<string, RepLatestStatus>();
    reps.forEach((r) => m.set(r.rep_id, r));
    return m;
  }, [reps]);

  const timeline = useMemo<TimelineItem[]>(() => {
    const items: TimelineItem[] = [];

    statusLogs.forEach((s) => {
      const rep = repMap.get(s.rep_id);
      const badges: { text: string; tone: 'major' | 'minor' }[] = [
        { text: s.status.replace('_', ' '), tone: 'major' },
      ];
      if (s.is_late) badges.push({ text: 'Late Check-In', tone: 'minor' });
      if (s.distance_meters !== null) {
        badges.push({
          text: `${formatDistance(s.distance_meters)} ${s.within_geofence ? '(In range)' : '(Out of zone)'}`,
          tone: s.within_geofence ? 'major' : 'minor',
        });
      }

      items.push({
        id: `att-${s.id}`,
        kind: 'attendance',
        timestamp: s.recorded_at,
        repId: s.rep_id,
        repName: rep?.full_name ?? 'Sales Rep',
        repZone: rep?.region_name ?? 'Unassigned',
        title: `Attendance: ${s.status.replace('_', ' ').toUpperCase()}`,
        detail: s.notes ? `Note: ${s.notes}` : 'GPS-verified field attendance stamp.',
        badges,
        mapUrl:
          s.latitude !== null && s.longitude !== null
            ? `https://www.google.com/maps?q=${s.latitude},${s.longitude}`
            : null,
      });
    });

    visits.forEach((v) => {
      const rep = repMap.get(v.rep_id);
      const badges: { text: string; tone: 'major' | 'minor' }[] = [
        { text: v.engagement_stage.replace('_', ' '), tone: 'major' },
      ];
      if (v.ethqr_demo_done) badges.push({ text: 'ETB 1 Demo', tone: 'minor' });
      if (v.same_spot_flag) badges.push({ text: 'Same-Spot GPS Flag', tone: 'minor' });
      if (v.within_geofence === false) badges.push({ text: 'Out-of-Zone', tone: 'minor' });

      const mapUrl =
        v.client_maps_url && /^https?:\/\//i.test(v.client_maps_url.trim())
          ? v.client_maps_url.trim()
          : v.latitude !== null && v.longitude !== null
          ? `https://www.google.com/maps?q=${v.latitude},${v.longitude}`
          : null;

      items.push({
        id: `visit-${v.id}`,
        kind: 'pitch',
        timestamp: v.created_at,
        repId: v.rep_id,
        repName: v.rep?.full_name ?? rep?.full_name ?? 'Sales Rep',
        repZone: rep?.region_name ?? 'Unassigned',
        title: `Pitch: ${v.business_name} (${v.business_type})`,
        detail: [
          v.communication_notes,
          v.selected_institution ? `Chosen Bank/Wallet: ${v.selected_institution}` : null,
          v.client_location_note ? `Location: ${v.client_location_note}` : null,
        ]
          .filter(Boolean)
          .join(' · '),
        badges,
        mapUrl,
      });
    });

    issues.forEach((i) => {
      const rep = repMap.get(i.rep_id);
      const badges: { text: string; tone: 'major' | 'minor' }[] = [
        { text: i.priority === 'urgent' ? 'Urgent Issue' : 'Issue', tone: 'minor' },
        { text: i.status.replace('_', ' '), tone: i.status === 'resolved' ? 'major' : 'minor' },
      ];
      items.push({
        id: `issue-${i.id}`,
        kind: 'issue',
        timestamp: i.created_at,
        repId: i.rep_id,
        repName: i.rep?.full_name ?? rep?.full_name ?? 'Sales Rep',
        repZone: rep?.region_name ?? 'Unassigned',
        title: `Field Issue: ${i.category}${i.merchant_name ? ` (${i.merchant_name})` : ''}`,
        detail: i.description,
        badges,
        mapUrl:
          i.latitude !== null && i.longitude !== null
            ? `https://www.google.com/maps?q=${i.latitude},${i.longitude}`
            : null,
      });
    });

    plans.forEach((p) => {
      const rep = repMap.get(p.rep_id);
      items.push({
        id: `plan-${p.id}`,
        kind: 'plan',
        timestamp: p.updated_at,
        repId: p.rep_id,
        repName: rep?.full_name ?? 'Sales Rep',
        repZone: rep?.region_name ?? 'Unassigned',
        title: `Next-Day Plan (${p.plan_date}): ${p.target_area}`,
        detail: `Follow-ups planned: ${p.follow_ups_scheduled} · Target activations: ${p.target_activations}${
          p.support_required ? ` · Support needed: ${p.support_required}` : ''
        }`,
        badges: [{ text: 'Next-Day Plan', tone: 'major' }],
        mapUrl: null,
      });
    });

    return items
      .filter((item) => (selectedRepId === 'all' ? true : item.repId === selectedRepId))
      .filter((item) => (kindFilter === 'all' ? true : item.kind === kindFilter))
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [statusLogs, visits, issues, plans, repMap, selectedRepId, kindFilter]);

  const iconFor = (kind: TimelineItem['kind']) => {
    if (kind === 'attendance') return <Clock className="h-4 w-4 text-major" />;
    if (kind === 'pitch') return <MessageSquareText className="h-4 w-4 text-minor" />;
    if (kind === 'issue') return <AlertTriangle className="h-4 w-4 text-minor" />;
    return <CalendarCheck className="h-4 w-4 text-major" />;
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-major">
            <Activity className="h-5 w-5 text-minor" />
            360° Individual Sales Rep Activity Monitor
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            {isBdManager
              ? 'BD Manager Control: inspect every attendance check-in, pitch report, client location, issue, and daily plan across all territories.'
              : 'Sales Supervisor Monitor: inspect every field action taken by your assigned sales representatives.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedRepId}
            onChange={(e) => setSelectedRepId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-major focus:border-minor focus:outline-none"
          >
            <option value="all">All Monitored Reps ({reps.length})</option>
            {reps.map((r) => (
              <option key={r.rep_id} value={r.rep_id}>
                {r.full_name} ({r.region_name ?? 'Unassigned'})
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'attendance', label: 'Attendance' },
                { id: 'pitch', label: 'Pitches' },
                { id: 'issue', label: 'Issues' },
                { id: 'plan', label: 'Plans' },
              ] as { id: ActivityKind; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setKindFilter(tab.id)}
                className={`rounded-md px-2.5 py-1 transition ${
                  kindFilter === tab.id ? 'bg-major text-white' : 'text-slate-600 hover:text-major'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-5">
        {timeline.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            No field activities recorded for this filter yet.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {timeline.slice(0, 40).map((item) => {
              const dual = formatDualEthiopianClock(item.timestamp);
              return (
                <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-3.5">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <div className="mt-0.5 rounded-lg bg-major-soft p-2">{iconFor(item.kind)}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-minor-dark">{item.repName}</span>
                        <span className="text-[11px] text-slate-400">· {item.repZone}</span>
                        {item.badges.map((b, idx) => (
                          <span
                            key={idx}
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold capitalize ${
                              b.tone === 'major'
                                ? 'bg-major-soft text-major'
                                : 'bg-minor-soft text-minor-dark'
                            }`}
                          >
                            {b.text}
                          </span>
                        ))}
                      </div>
                      <p className="mt-1 text-sm font-semibold text-major">{item.title}</p>
                      <p className="mt-0.5 text-xs text-slate-600">{item.detail}</p>
                      {item.mapUrl && (
                        <a
                          href={item.mapUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1.5 inline-flex items-center gap-1 rounded bg-major-soft px-2 py-0.5 text-[11px] font-semibold text-major hover:bg-major hover:text-white"
                        >
                          <MapPin className="h-3 w-3 text-minor" /> Verify Pin on Map{' '}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="text-right text-[11px] text-slate-500">
                    <div className="font-semibold text-major">{dual.gregorian}</div>
                    <div>{dual.ethiopian}</div>
                    <div className="text-slate-400">
                      {new Date(item.timestamp).toLocaleDateString()}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}