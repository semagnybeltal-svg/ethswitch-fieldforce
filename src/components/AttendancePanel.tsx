'use client';

import { useEffect, useState } from 'react';
import { MapPin, CheckCircle2, AlertTriangle, Clock } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { APP_CONFIG } from '@/lib/config';
import {
  captureCurrentPosition,
  formatDistance,
  formatDualEthiopianClock,
  formatRadius,
  getEthiopiaClockParts,
  getEthiopiaDateISO,
  haversineMeters,
} from '@/lib/geo';
import { enqueueFieldEvent } from '@/lib/offline-queue';
import type { Profile, RepStatus, StatusHistoryRecord } from '@/types/database';

const STATUS_OPTIONS: { value: RepStatus; label: string; style: string }[] = [
  { value: 'checked_in', label: 'Check In', style: 'bg-major text-white hover:bg-major-dark' },
  { value: 'in_field', label: 'In Field', style: 'border-2 border-major bg-white text-major hover:bg-major-soft' },
  { value: 'on_break', label: 'On Break', style: 'bg-minor text-white hover:bg-minor-dark' },
  { value: 'checked_out', label: 'Check Out', style: 'border-2 border-minor bg-white text-minor-dark hover:bg-minor-soft' },
];

interface Props {
  profile: Profile;
  recentHistory: StatusHistoryRecord[];
  onEventRecorded: () => void;
}

export default function AttendancePanel({ profile, recentHistory, onEventRecorded }: Props) {
  const [notes, setNotes] = useState('');
  const [busyStatus, setBusyStatus] = useState<RepStatus | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'major' | 'minor'; text: string } | null>(null);
  const [nowClock, setNowClock] = useState(() => formatDualEthiopianClock(new Date()));
  const [eatMinutes, setEatMinutes] = useState(() => {
    const p = getEthiopiaClockParts(new Date());
    return p.hour * 60 + p.minute;
  });

  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      setNowClock(formatDualEthiopianClock(now));
      const p = getEthiopiaClockParts(now);
      setEatMinutes(p.hour * 60 + p.minute);
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  const latest = recentHistory[0] ?? null;
  const isAddis = profile.locations?.region_name === 'Addis Ababa';
  const todayISO = getEthiopiaDateISO();

  const todayEvents = recentHistory.filter((item) => getEthiopiaDateISO(new Date(item.recorded_at)) === todayISO);
  const firstCheckInToday = [...todayEvents].reverse().find((e) => e.status === 'checked_in') ?? null;
  const lastCheckOutToday = todayEvents.find((e) => e.status === 'checked_out') ?? null;

  const isAfter9AM = eatMinutes >= 9 * 60;
  const isBefore5PM = eatMinutes < 17 * 60;

  async function recordStatus(status: RepStatus) {
    if (status === 'checked_in' && isAfter9AM && !firstCheckInToday && !notes.trim()) {
      setFeedback({
        kind: 'minor',
        text: 'It is after 9:00 AM (3:00 Ethiopian time). Enter a brief reason in the note box above, then tap Check In — it will be recorded with a Late Check-In flag.',
      });
      return;
    }

    setBusyStatus(status);
    setFeedback(null);

    const geo = await captureCurrentPosition();
    let lat: number | null = null;
    let lng: number | null = null;
    let accuracy: number | null = null;
    let locationVerified = true;

    if (geo.ok) {
      lat = geo.latitude;
      lng = geo.longitude;
      accuracy = geo.accuracy;
    } else {
      if (!APP_CONFIG.ALLOW_UNVERIFIED_CHECKIN) {
        setFeedback({ kind: 'minor', text: geo.message });
        setBusyStatus(null);
        return;
      }
      locationVerified = false;
    }

    const clientEventId = crypto.randomUUID();
    const recordedAt = new Date().toISOString();

    let previewDist: number | null = null;
    if (lat !== null && lng !== null && profile.locations) {
      previewDist = haversineMeters(lat, lng, profile.locations.latitude, profile.locations.longitude);
    }

    if (!navigator.onLine) {
      await enqueueFieldEvent({
        clientEventId,
        status,
        recordedAt,
        latitude: lat,
        longitude: lng,
        accuracyMeters: accuracy,
        locationVerified,
        notes: notes.trim() || null,
      });
      setNotes('');
      setFeedback({
        kind: 'minor',
        text: `Saved "${status.replace('_', ' ')}" offline. Auto-syncs when online.`,
      });
      setBusyStatus(null);
      return;
    }

    const supabase = createClient();
    const { data, error } = await supabase.rpc('submit_field_event', {
      p_client_event_id: clientEventId,
      p_status: status,
      p_recorded_at: recordedAt,
      p_latitude: lat,
      p_longitude: lng,
      p_accuracy_meters: accuracy,
      p_location_verified: locationVerified,
      p_notes: notes.trim() || null,
    });

    if (error) {
      await enqueueFieldEvent({
        clientEventId,
        status,
        recordedAt,
        latitude: lat,
        longitude: lng,
        accuracyMeters: accuracy,
        locationVerified,
        notes: notes.trim() || null,
      });
      setFeedback({
        kind: 'minor',
        text: `Weak connection (${error.message}). Queued safely on device.`,
      });
      setBusyStatus(null);
      return;
    }

    const result = data as { distance_meters?: number; within_geofence?: boolean } | null;
    const dist = result?.distance_meters ?? previewDist;
    const within = result?.within_geofence;
    const lateNotice = status === 'checked_in' && isAfter9AM ? ' (Flagged as Late Check-In after 9:00 AM / 3:00 Ethiopian time)' : '';

    setNotes('');
    if (within === false && profile.locations && dist !== null) {
      setFeedback({
        kind: 'minor',
        text: `Recorded "${status.replace('_', ' ')}"${lateNotice}, but you are ${formatDistance(dist)} from ${profile.locations.name} (limit ${formatRadius(profile.locations.radius_meters)}). Flagged for supervisor review.`,
      });
    } else if (lateNotice) {
      setFeedback({
        kind: 'minor',
        text: `Recorded "checked in"${lateNotice}${dist !== null ? ` — ${formatDistance(dist)} from assigned zone` : ''}.`,
      });
    } else {
      setFeedback({
        kind: 'major',
        text: `Recorded "${status.replace('_', ' ')}"${dist !== null ? ` (${formatDistance(dist)} from assigned zone — In range)` : ''}.`,
      });
    }

    setBusyStatus(null);
    onEventRecorded();
  }

  const inClock = firstCheckInToday ? formatDualEthiopianClock(firstCheckInToday.recorded_at) : null;
  const outClock = lastCheckOutToday ? formatDualEthiopianClock(lastCheckOutToday.recorded_at) : null;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-major">Daily Attendance & Field Status</h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <MapPin className="h-4 w-4 text-minor" />
            <span>Assigned Territory:</span>
            <strong className="text-major">
              {profile.locations
                ? `${profile.locations.region_name} — ${profile.locations.name} (${formatRadius(profile.locations.radius_meters)} radius)`
                : 'Unassigned'}
            </strong>
            {profile.locations && (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  isAddis ? 'bg-major-soft text-major' : 'bg-minor-soft text-minor-dark'
                }`}
              >
                {isAddis ? 'Addis Ababa' : 'Regional'}
              </span>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-major/20 bg-major-soft px-3.5 py-2 text-right">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Ethiopia Time Now · {nowClock.gregorian}
          </p>
          <p className="text-xs font-bold text-minor-dark">{nowClock.ethiopian}</p>
          <p className="mt-0.5 text-sm font-bold capitalize text-major">
            Status: {latest ? latest.status.replace('_', ' ') : 'Not Checked In'}
          </p>
        </div>
      </div>

      {/* Today's Server-Stamped In / Out Summary Boxes */}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
          <span className="block text-[11px] font-semibold uppercase text-slate-500">Today&apos;s Check-In</span>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            <strong className="text-base font-extrabold text-major">
              {inClock ? inClock.gregorian : '—'}
            </strong>
            {firstCheckInToday?.is_late && (
              <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold text-white">
                Late
              </span>
            )}
          </div>
          <span className="block text-[11px] text-slate-500">
            {inClock ? inClock.ethiopian : 'On-time cutoff: 9:00 AM (3:00 Ethiopian)'}
          </span>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
          <span className="block text-[11px] font-semibold uppercase text-slate-500">Today&apos;s Check-Out</span>
          <strong className="mt-0.5 block text-base font-extrabold text-major">
            {outClock ? outClock.gregorian : '—'}
          </strong>
          <span className="block text-[11px] text-slate-500">
            {outClock
              ? outClock.ethiopian
              : isBefore5PM
              ? 'Standard window: 5:00 PM (11:00 Ethiopian)'
              : 'Standard check-out window open'}
          </span>
        </div>
      </div>

      <p className="mt-3 text-xs text-slate-500">
        Times and GPS are stamped automatically by the server when you tap a button (no manual time typing, no background tracking).
      </p>

      <input
        type="text"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder={
          isAfter9AM && !firstCheckInToday
            ? 'Late check-in reason required (after 9:00 AM / 3:00 Ethiopian time)...'
            : 'Optional note (e.g., visiting Bole restaurants for EthQR demos)'
        }
        className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-minor focus:outline-none"
      />

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {STATUS_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            disabled={busyStatus !== null}
            onClick={() => recordStatus(opt.value)}
            className={`rounded-lg px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${opt.style}`}
          >
            {busyStatus === opt.value ? 'Getting GPS...' : opt.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          className={`mt-4 flex items-start gap-2 rounded-lg p-3 text-sm ${
            feedback.kind === 'major'
              ? 'bg-major-soft text-major'
              : 'bg-minor-soft text-minor-dark'
          }`}
        >
          {feedback.kind === 'major' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-major" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-minor" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {recentHistory.length > 0 && (
        <div className="mt-6 border-t border-slate-100 pt-4">
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <Clock className="h-3.5 w-3.5 text-major" /> Recent Activity
          </h3>
          <ul className="divide-y divide-slate-100 text-sm">
            {recentHistory.slice(0, 6).map((item) => {
              const dual = formatDualEthiopianClock(item.recorded_at);
              return (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold capitalize text-major">
                      {item.status.replace('_', ' ')}
                    </span>
                    {item.is_late && (
                      <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold text-white">
                        Late Check-In
                      </span>
                    )}
                    {item.notes && <span className="text-xs text-slate-500">— {item.notes}</span>}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-slate-500">
                    {item.distance_meters !== null && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-semibold ${
                          item.within_geofence
                            ? 'bg-major-soft text-major'
                            : 'bg-minor-soft text-minor-dark'
                        }`}
                      >
                        {formatDistance(item.distance_meters)}
                      </span>
                    )}
                    <span title={dual.ethiopian}>
                      {dual.gregorian} · {dual.ethiopian}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}