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
  { value: 'checked_in', label: 'Check In (3:00 LT)', style: 'bg-major text-white hover:bg-major-dark' },
  { value: 'in_field', label: 'In Field', style: 'border-2 border-major bg-white text-major hover:bg-major-soft' },
  { value: 'on_break', label: 'On Break', style: 'bg-minor text-white hover:bg-minor-dark' },
  { value: 'checked_out', label: 'Check Out (11:30 LT)', style: 'border-2 border-minor bg-white text-minor-dark hover:bg-minor-soft' },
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

  const todayEvents = recentHistory.filter(
    (item) => getEthiopiaDateISO(new Date(item.recorded_at)) === todayISO
  );
  const firstCheckInToday = [...todayEvents].reverse().find((e) => e.status === 'checked_in') ?? null;
  const lastCheckOutToday = todayEvents.find((e) => e.status === 'checked_out') ?? null;

  // Ethiopian clock windows: Check-In cutoff 3:00 LT (09:00 EAT), Check-Out window 11:30 LT (17:30 EAT)
  const isAfterCheckInCutoff = eatMinutes >= 9 * 60;
  const isBeforeCheckOutWindow = eatMinutes < 17 * 60 + 30;

  async function recordStatus(status: RepStatus) {
    if (status === 'checked_in' && isAfterCheckInCutoff && !firstCheckInToday && !notes.trim()) {
      setFeedback({
        kind: 'minor',
        text: 'It is after 3:00 LT (9:00 AM). Enter a brief reason in the note box above, then tap Check In — your Sales Supervisor will be alerted.',
      });
      return;
    }

    if (status === 'checked_out' && isBeforeCheckOutWindow && !notes.trim()) {
      setFeedback({
        kind: 'minor',
        text: 'Standard check-out opens at 11:30 LT (5:30 PM). Enter a reason in the note box above for an early check-out — your Sales Supervisor will be alerted.',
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
        text: `Saved "${status.replace('_', ' ')}" offline. Auto-syncs and alerts your supervisor when online.`,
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
    const supervisorNotice =
      status === 'checked_in' || status === 'checked_out'
        ? ' Your Sales Supervisor has been alerted automatically.'
        : '';

    const timeFlag =
      status === 'checked_in' && isAfterCheckInCutoff
        ? ' (Late Check-In after 3:00 LT)'
        : status === 'checked_out' && isBeforeCheckOutWindow
        ? ' (Early Check-Out before 11:30 LT)'
        : '';

    setNotes('');
    if (within === false && profile.locations && dist !== null) {
      setFeedback({
        kind: 'minor',
        text: `Recorded "${status.replace('_', ' ')}"${timeFlag}, ${formatDistance(dist)} from ${profile.locations.name} (limit ${formatRadius(profile.locations.radius_meters)}).${supervisorNotice}`,
      });
    } else if (timeFlag) {
      setFeedback({
        kind: 'minor',
        text: `Recorded "${status.replace('_', ' ')}"${timeFlag}${dist !== null ? ` — ${formatDistance(dist)} from zone` : ''}.${supervisorNotice}`,
      });
    } else {
      setFeedback({
        kind: 'major',
        text: `Recorded "${status.replace('_', ' ')}"${dist !== null ? ` (${formatDistance(dist)} from zone — In range)` : ''}.${supervisorNotice}`,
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
            Ethiopian Clock Now
          </p>
          <p className="text-sm font-extrabold text-minor-dark">{nowClock.ethiopian}</p>
          <p className="text-[11px] text-slate-600">
            {nowClock.gregorian} · <strong className="capitalize text-major">{latest ? latest.status.replace('_', ' ') : 'Not Checked In'}</strong>
          </p>
        </div>
      </div>

      {/* Today's Server-Stamped 3:00 LT Check-In & 11:30 LT Check-Out Boxes */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
          <span className="block text-[11px] font-semibold uppercase text-slate-500">
            Morning Check-In (Target: 3:00 LT)
          </span>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            <strong className="text-base font-extrabold text-major">
              {inClock ? inClock.ethiopian : 'Not Checked In'}
            </strong>
            {firstCheckInToday?.is_late && (
              <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold text-white">
                Late (After 3:00 LT)
              </span>
            )}
            {firstCheckInToday?.review_status && firstCheckInToday.review_status !== 'pending' && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold capitalize ${
                  firstCheckInToday.review_status === 'approved'
                    ? 'bg-major text-white'
                    : 'bg-minor-soft text-minor-dark'
                }`}
              >
                Supervisor: {firstCheckInToday.review_status}
              </span>
            )}
          </div>
          <span className="block text-[11px] text-slate-500">
            {inClock ? `Standard time: ${inClock.gregorian}` : 'Cutoff: 3:00 LT (9:00 AM EAT)'}
          </span>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
          <span className="block text-[11px] font-semibold uppercase text-slate-500">
            Evening Check-Out (Target: 11:30 LT)
          </span>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            <strong className="text-base font-extrabold text-major">
              {outClock ? outClock.ethiopian : 'Not Checked Out'}
            </strong>
            {lastCheckOutToday?.is_early_checkout && (
              <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold text-white">
                Early (Before 11:30 LT)
              </span>
            )}
            {lastCheckOutToday?.review_status && lastCheckOutToday.review_status !== 'pending' && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold capitalize ${
                  lastCheckOutToday.review_status === 'approved'
                    ? 'bg-major text-white'
                    : 'bg-minor-soft text-minor-dark'
                }`}
              >
                Supervisor: {lastCheckOutToday.review_status}
              </span>
            )}
          </div>
          <span className="block text-[11px] text-slate-500">
            {outClock ? `Standard time: ${outClock.gregorian}` : 'Window opens: 11:30 LT (5:30 PM EAT)'}
          </span>
        </div>
      </div>

      <p className="mt-3 text-xs text-slate-500">
        Your Sales Supervisor is alerted automatically whenever you Check In or Check Out. Times and GPS are stamped by the server.
      </p>

      <input
        type="text"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder={
          isAfterCheckInCutoff && !firstCheckInToday
            ? 'Reason required for late check-in after 3:00 LT...'
            : isBeforeCheckOutWindow
            ? 'Optional field note (or reason if checking out before 11:30 LT)...'
            : 'Optional field note (e.g., starting merchant visits near Bole)...'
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
            <Clock className="h-3.5 w-3.5 text-major" /> Recent Attendance & Supervisor Review
          </h3>
          <ul className="divide-y divide-slate-100 text-sm">
            {recentHistory.slice(0, 6).map((item) => {
              const dual = formatDualEthiopianClock(item.recorded_at);
              return (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold capitalize text-major">
                        {item.status.replace('_', ' ')}
                      </span>
                      {item.is_late && (
                        <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold text-white">
                          Late (After 3:00 LT)
                        </span>
                      )}
                      {item.is_early_checkout && (
                        <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold text-white">
                          Early Out (Before 11:30 LT)
                        </span>
                      )}
                      {item.review_status && item.review_status !== 'pending' && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold capitalize ${
                            item.review_status === 'approved'
                              ? 'bg-major-soft text-major'
                              : 'bg-minor-soft text-minor-dark'
                          }`}
                        >
                          Supervisor: {item.review_status}
                        </span>
                      )}
                    </div>
                    {item.notes && <p className="text-xs text-slate-500">Note: {item.notes}</p>}
                    {item.supervisor_note && (
                      <p className="text-xs font-medium text-major">
                        Supervisor Remark: {item.supervisor_note}
                      </p>
                    )}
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
                    <span>
                      {dual.ethiopian} ({dual.gregorian})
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