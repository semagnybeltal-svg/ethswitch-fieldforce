/* eslint-disable @next/next/no-img-element */
'use client';

import { useMemo, useState } from 'react';
import {
  Activity,
  Clock,
  MessageSquareText,
  AlertTriangle,
  CalendarCheck,
  MapPin,
  CheckCircle2,
  Flag,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatDistance, formatDualEthiopianClock } from '@/lib/geo';
import { getSafeGoogleMapsUrl, hasValidCoordinates } from '@/lib/map-utils';
import MapPinModal, { type MapPinSelection } from '@/components/MapPinModal';
import type {
  AttendanceReviewStatus,
  DailyPlanRecord,
  FieldIssueRecord,
  MerchantVisitRecord,
  RepLatestStatus,
  StatusHistoryRecord,
} from '@/types/database';

type ActivityKind = 'all' | 'attendance' | 'pitch' | 'issue' | 'plan';

interface TimelineItem {
  id: string;
  rawEventId?: string;
  reviewStatus?: AttendanceReviewStatus;
  supervisorNote?: string | null;
  photoUrl?: string | null;
  kind: Exclude<ActivityKind, 'all'>;
  timestamp: string;
  repId: string;
  repName: string;
  repZone: string;
  title: string;
  detail: string;
  landmark?: string | null;
  latitude: number | null;
  longitude: number | null;
  safeMapUrl: string | null;
  badges: { text: string; tone: 'major' | 'minor' }[];
}

export default function RepActivityMonitor({
  reps,
  statusLogs,
  visits,
  issues,
  plans,
  isBdManager,
  onUpdated,
}: {
  reps: RepLatestStatus[];
  statusLogs: StatusHistoryRecord[];
  visits: MerchantVisitRecord[];
  issues: FieldIssueRecord[];
  plans: DailyPlanRecord[];
  isBdManager: boolean;
  onUpdated?: () => void;
}) {
  const [selectedRepId, setSelectedRepId] = useState<string>('all');
  const [kindFilter, setKindFilter] = useState<ActivityKind>('all');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [activeMapPin, setActiveMapPin] = useState<MapPinSelection | null>(null);

  const repMap = useMemo(() => {
    const m = new Map<string, RepLatestStatus>();
    reps.forEach((r) => m.set(r.rep_id, r));
    return m;
  }, [reps]);

  async function handleReviewAttendance(eventId: string, nextStatus: AttendanceReviewStatus) {
    setSavingId(eventId);
    const supabase = createClient();
    const { error } = await supabase.rpc('review_attendance_event', {
      p_event_id: eventId,
      p_review_status: nextStatus,
      p_supervisor_note: noteDrafts[eventId]?.trim() || null,
    });
    setSavingId(null);
    if (error) {
      alert(error.message);
      return;
    }
    setNoteDrafts((prev) => ({ ...prev, [eventId]: '' }));
    onUpdated?.();
  }

  const timeline = useMemo<TimelineItem[]>(() => {
    const items: TimelineItem[] = [];

    statusLogs.forEach((s) => {
      const rep = repMap.get(s.rep_id);
      const badges: { text: string; tone: 'major' | 'minor' }[] = [
        { text: s.status.replace('_', ' '), tone: 'major' },
      ];
      if (s.is_late) badges.push({ text: 'Late (After 3:00 LT)', tone: 'minor' });
      if (s.is_early_checkout) badges.push({ text: 'Early Out (Before 11:30 LT)', tone: 'minor' });
      if (s.distance_meters !== null) {
        badges.push({
          text: `${formatDistance(s.distance_meters)} ${s.within_geofence ? '(In range)' : '(Out of zone)'}`,
          tone: s.within_geofence ? 'major' : 'minor',
        });
      }
      if (s.review_status && s.review_status !== 'pending') {
        badges.push({
          text: `Supervisor: ${s.review_status}`,
          tone: s.review_status === 'approved' ? 'major' : 'minor',
        });
      }

      items.push({
        id: `att-${s.id}`,
        rawEventId: s.id,
        reviewStatus: s.review_status ?? 'pending',
        supervisorNote: s.supervisor_note ?? null,
        kind: 'attendance',
        timestamp: s.recorded_at,
        repId: s.rep_id,
        repName: rep?.full_name ?? 'Sales Rep',
        repZone: rep?.region_name ?? 'Unassigned',
        title: `Attendance: ${s.status.replace('_', ' ').toUpperCase()}`,
        detail: s.notes ? `Rep Note: ${s.notes}` : 'GPS-verified attendance stamp.',
        landmark: s.notes,
        latitude: s.latitude,
        longitude: s.longitude,
        safeMapUrl: getSafeGoogleMapsUrl(null, s.latitude, s.longitude),
        badges,
      });
    });

    visits.forEach((v) => {
      const rep = repMap.get(v.rep_id);
      const badges: { text: string; tone: 'major' | 'minor' }[] = [
        { text: v.outcome.replace('_', ' '), tone: v.outcome === 'convinced' ? 'major' : 'minor' },
      ];
      if (v.same_spot_flag) badges.push({ text: 'Same-Spot GPS Flag', tone: 'minor' });
      if (v.within_geofence === false) badges.push({ text: 'Out-of-Zone', tone: 'minor' });

      items.push({
        id: `visit-${v.id}`,
        photoUrl: v.photo_url ?? null,
        kind: 'pitch',
        timestamp: v.created_at,
        repId: v.rep_id,
        repName: v.rep?.full_name ?? rep?.full_name ?? 'Sales Rep',
        repZone: rep?.region_name ?? 'Unassigned',
        title: `Merchant Visit: ${v.business_name} (${v.business_type})`,
        detail: [
          v.communication_notes,
          v.selected_institution ? `Preferred Bank/Wallet: ${v.selected_institution}` : null,
          v.client_location_note ? `Location: ${v.client_location_note}` : null,
        ]
          .filter(Boolean)
          .join(' · '),
        landmark: v.client_location_note,
        latitude: v.latitude,
        longitude: v.longitude,
        safeMapUrl: getSafeGoogleMapsUrl(v.client_maps_url, v.latitude, v.longitude),
        badges,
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
        photoUrl: i.photo_url ?? null,
        kind: 'issue',
        timestamp: i.created_at,
        repId: i.rep_id,
        repName: i.rep?.full_name ?? rep?.full_name ?? 'Sales Rep',
        repZone: rep?.region_name ?? 'Unassigned',
        title: `Field Issue: ${i.category}${i.merchant_name ? ` (${i.merchant_name})` : ''}`,
        detail: i.description,
        landmark: i.merchant_name,
        latitude: i.latitude,
        longitude: i.longitude,
        safeMapUrl: getSafeGoogleMapsUrl(null, i.latitude, i.longitude),
        badges,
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
        detail: `Follow-ups planned: ${p.follow_ups_scheduled} · Target conversions: ${p.target_activations}${
          p.support_required ? ` · Support needed: ${p.support_required}` : ''
        }`,
        latitude: null,
        longitude: null,
        safeMapUrl: null,
        badges: [{ text: 'Next-Day Plan', tone: 'major' }],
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
    <>
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-major sm:text-lg">
              <Activity className="h-5 w-5 text-minor" />
              360° Individual Sales Rep Activity Monitor
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {isBdManager
                ? 'BD Manager Control: inspect every check-in/out (3:00 LT / 11:30 LT), merchant visit, photo proof, issue, and plan.'
                : 'Sales Supervisor Monitor: control your assigned team check-in/out and inspect every field activity.'}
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

            <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'attendance', label: 'Check-In/Out' },
                  { id: 'pitch', label: 'Visits' },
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
                const canOpenMap =
                  hasValidCoordinates(item.latitude, item.longitude) || Boolean(item.safeMapUrl);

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

                        {item.photoUrl && (
                          <a
                            href={item.photoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-2 inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-1.5 hover:border-minor"
                          >
                            <img
                              src={item.photoUrl}
                              alt="Field photo proof"
                              className="h-12 w-16 rounded object-cover"
                            />
                            <span className="pr-1 text-[11px] font-semibold text-major">
                              Inspect Photo Proof
                            </span>
                          </a>
                        )}

                        {item.supervisorNote && (
                          <p className="mt-1 rounded bg-major-soft/60 px-2 py-1 text-xs text-major">
                            <strong>Supervisor Note:</strong> {item.supervisorNote}
                          </p>
                        )}

                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {canOpenMap && (
                            <button
                              type="button"
                              onClick={() =>
                                setActiveMapPin({
                                  title: item.title,
                                  subtitle: `${item.repName} · ${dual.ethiopian} (${dual.gregorian})`,
                                  landmark: item.landmark,
                                  latitude: item.latitude,
                                  longitude: item.longitude,
                                  mapsUrl: item.safeMapUrl,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-major-soft px-2.5 py-1 text-[11px] font-bold text-major hover:bg-major hover:text-white"
                            >
                              <MapPin className="h-3 w-3 text-minor" /> Verify Pin on Map
                            </button>
                          )}

                          {item.kind === 'attendance' && item.rawEventId && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <input
                                type="text"
                                value={noteDrafts[item.rawEventId] ?? ''}
                                onChange={(e) =>
                                  setNoteDrafts((prev) => ({
                                    ...prev,
                                    [item.rawEventId!]: e.target.value,
                                  }))
                                }
                                placeholder="Supervisor remark..."
                                className="w-40 rounded border border-slate-300 px-2 py-1 text-[11px]"
                              />
                              <button
                                type="button"
                                disabled={savingId === item.rawEventId}
                                onClick={() => void handleReviewAttendance(item.rawEventId!, 'approved')}
                                className="inline-flex items-center gap-1 rounded bg-major px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-major-dark disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3 w-3" /> Approve
                              </button>
                              <button
                                type="button"
                                disabled={savingId === item.rawEventId}
                                onClick={() => void handleReviewAttendance(item.rawEventId!, 'flagged')}
                                className="inline-flex items-center gap-1 rounded bg-minor px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-minor-dark disabled:opacity-50"
                              >
                                <Flag className="h-3 w-3" /> Flag
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="text-right text-[11px] text-slate-500">
                      <div className="font-bold text-minor-dark">{dual.ethiopian}</div>
                      <div className="text-major">{dual.gregorian}</div>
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

      <MapPinModal pin={activeMapPin} onClose={() => setActiveMapPin(null)} />
    </>
  );
}