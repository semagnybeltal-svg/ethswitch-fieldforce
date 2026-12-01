'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  X,
  MessageSquarePlus,
  Video,
  Wrench,
  Users,
  FileSpreadsheet,
  Activity,
  CheckCircle2,
  AlertTriangle,
  Clock,
  MapPin,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { APP_CONFIG } from '@/lib/config';
import { captureCurrentPosition, formatDualEthiopianClock } from '@/lib/geo';
import { enqueueFieldEvent } from '@/lib/offline-queue';
import { useLanguage } from '@/contexts/LanguageContext';
import type { RepStatus, UserRole } from '@/types/database';

const QUICK_STATUS_BUTTONS: {
  value: RepStatus;
  en: string;
  am: string;
  style: string;
}[] = [
  {
    value: 'checked_in',
    en: 'Check In (3:00 LT)',
    am: 'መግቢያ (3:00 ኢት)',
    style: 'bg-major text-white active:scale-95',
  },
  {
    value: 'in_field',
    en: 'In Field',
    am: 'በመስክ ላይ',
    style: 'border-2 border-major bg-white text-major active:scale-95',
  },
  {
    value: 'on_break',
    en: 'On Break',
    am: 'እረፍት',
    style: 'bg-minor text-white active:scale-95',
  },
  {
    value: 'checked_out',
    en: 'Check Out (11:30 LT)',
    am: 'መውጫ (11:30 ኢት)',
    style: 'border-2 border-minor bg-white text-minor-dark active:scale-95',
  },
];

export default function MobileQuickSheet({
  open,
  onClose,
  role,
}: {
  open: boolean;
  onClose: () => void;
  role: UserRole;
}) {
  const router = useRouter();
  const { lang } = useLanguage();
  const isAm = lang === 'am';
  const isManager = role === 'sales_supervisor' || role === 'bd_manager';

  const [busyStatus, setBusyStatus] = useState<RepStatus | null>(null);
  const [note, setNote] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'major' | 'minor'; text: string } | null>(null);

  if (!open) return null;

  const nowClock = formatDualEthiopianClock(new Date());

  function navigateTo(href: string) {
    onClose();
    router.push(href);
  }

  async function handleQuickAttendance(status: RepStatus) {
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

    if (!navigator.onLine) {
      await enqueueFieldEvent({
        clientEventId,
        status,
        recordedAt,
        latitude: lat,
        longitude: lng,
        accuracyMeters: accuracy,
        locationVerified,
        notes: note.trim() || null,
      });
      setNote('');
      setFeedback({
        kind: 'minor',
        text: isAm
          ? 'ከመስመር ውጭ ተቀምጧል — ኢንተርኔት ሲመለስ በራሱ ይላካል።'
          : 'Saved offline on your phone — will auto-sync once signal returns.',
      });
      setBusyStatus(null);
      return;
    }

    const supabase = createClient();
    const { error } = await supabase.rpc('submit_field_event', {
      p_client_event_id: clientEventId,
      p_status: status,
      p_recorded_at: recordedAt,
      p_latitude: lat,
      p_longitude: lng,
      p_accuracy_meters: accuracy,
      p_location_verified: locationVerified,
      p_notes: note.trim() || null,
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
        notes: note.trim() || null,
      });
      setNote('');
      setFeedback({
        kind: 'minor',
        text: `Weak signal (${error.message}). Saved offline safely.`,
      });
      setBusyStatus(null);
      return;
    }

    setNote('');
    setFeedback({
      kind: 'major',
      text: isAm
        ? 'የሰዓት ምዝገባዎ በተሳካ ሁኔታ ተቀምጧል።'
        : `Recorded "${status.replace('_', ' ')}" successfully.`,
    });
    setBusyStatus(null);
    router.refresh();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-major/60 backdrop-blur-xs md:hidden"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up safe-pb w-full max-w-lg rounded-t-3xl border-t-4 border-minor bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Native Drag Handle */}
        <div className="flex justify-center pt-3 pb-1">
          <span className="h-1.5 w-12 rounded-full bg-slate-300" />
        </div>

        {/* Sheet Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <div>
            <h3 className="text-base font-extrabold text-major">
              {isAm ? 'ፈጣን እርምጃዎች' : 'Quick Field Actions'}
            </h3>
            <p className="flex items-center gap-1 text-[11px] font-semibold text-minor-dark">
              <Clock className="h-3 w-3" /> {nowClock.ethiopian} ({nowClock.gregorian})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick actions"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-major hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[75vh] space-y-4 overflow-y-auto px-5 py-4">
          {/* Sales Rep: Instant 1-Tap Attendance directly in Bottom Sheet */}
          {!isManager && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-major">
                <MapPin className="h-3.5 w-3.5 text-minor" />
                {isAm ? 'ፈጣን የሰዓት ምዝገባ' : '1-Tap GPS Attendance'}
              </p>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  isAm
                    ? 'አጭር ማስታወሻ (ካለ)...'
                    : 'Optional note (or reason if late / early)...'
                }
                className="mb-2.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-major focus:border-minor focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                {QUICK_STATUS_BUTTONS.map((btn) => (
                  <button
                    key={btn.value}
                    type="button"
                    disabled={busyStatus !== null}
                    onClick={() => void handleQuickAttendance(btn.value)}
                    className={`min-h-[46px] rounded-xl px-2.5 py-2 text-xs font-bold transition disabled:opacity-50 ${btn.style}`}
                  >
                    {busyStatus === btn.value
                      ? isAm
                        ? 'GPS በመያዝ ላይ...'
                        : 'Locking GPS...'
                      : isAm
                      ? btn.am
                      : btn.en}
                  </button>
                ))}
              </div>

              {feedback && (
                <div
                  className={`mt-2.5 flex items-start gap-2 rounded-xl p-2.5 text-xs font-semibold ${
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
            </div>
          )}

          {/* Fast App Shortcuts Grid */}
          <div className="grid grid-cols-2 gap-2.5">
            {!isManager ? (
              <>
                <button
                  type="button"
                  onClick={() => navigateTo('/dashboard/activity')}
                  className="flex min-h-[78px] flex-col items-start justify-between rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs active:scale-95"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-minor-soft text-minor">
                    <MessageSquarePlus className="h-5 w-5" />
                  </span>
                  <span className="mt-2 text-xs font-extrabold text-major">
                    {isAm ? 'የነጋዴ ጉብኝት መዝግብ' : 'Log Merchant Visit'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateTo('/dashboard/calls')}
                  className="flex min-h-[78px] flex-col items-start justify-between rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs active:scale-95"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-major-soft text-major">
                    <Video className="h-5 w-5 text-minor" />
                  </span>
                  <span className="mt-2 text-xs font-extrabold text-major">
                    {isAm ? 'የቪዲዮ ድጋፍ ጠይቅ' : 'Request Video Call'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateTo('/dashboard/merchants')}
                  className="col-span-2 flex min-h-[56px] items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left shadow-xs active:scale-95"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-minor-soft text-minor">
                    <Wrench className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-xs font-extrabold text-major">
                      {isAm ? 'የመስክ ችግር ሪፖርት አድርግ' : 'Report a Field Issue'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {isAm ? 'ከፎቶ ማስረጃ ጋር ላክ' : 'Attach compressed photo proof & GPS'}
                    </p>
                  </div>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => navigateTo('/dashboard/activity')}
                  className="flex min-h-[82px] flex-col items-start justify-between rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs active:scale-95"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-minor-soft text-minor">
                    <Activity className="h-5 w-5" />
                  </span>
                  <span className="mt-2 text-xs font-extrabold text-major">
                    {isAm ? 'የመስክ ካርታ እና እንቅስቃሴ' : 'Live Map & Activity'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateTo('/dashboard/calls')}
                  className="flex min-h-[82px] flex-col items-start justify-between rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs active:scale-95"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-major-soft text-major">
                    <Video className="h-5 w-5 text-minor" />
                  </span>
                  <span className="mt-2 text-xs font-extrabold text-major">
                    {isAm ? 'የቪዲዮ ጥሪዎች' : 'Video Support Calls'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateTo('/dashboard/merchants')}
                  className="flex min-h-[82px] flex-col items-start justify-between rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs active:scale-95"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-minor-soft text-minor">
                    <Wrench className="h-5 w-5" />
                  </span>
                  <span className="mt-2 text-xs font-extrabold text-major">
                    {isAm ? 'የመስክ ችግሮች' : 'Field Issues'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateTo('/dashboard/team#exports')}
                  className="flex min-h-[82px] flex-col items-start justify-between rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs active:scale-95"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-major-soft text-major">
                    <FileSpreadsheet className="h-5 w-5 text-minor" />
                  </span>
                  <span className="mt-2 text-xs font-extrabold text-major">
                    {isAm ? 'ኤክሴል እና PDF' : 'CSV Exports & PDF'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateTo('/dashboard/team')}
                  className="col-span-2 flex min-h-[56px] items-center gap-3 rounded-2xl bg-major px-4 py-3 text-left text-white shadow-xs active:scale-95"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-minor text-white">
                    <Users className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-xs font-extrabold">
                      {isAm ? 'ቡድን እና ኮቺንግ አስተዳድር' : 'Team Control, Roll Call & Coaching'}
                    </p>
                    <p className="text-[11px] text-slate-300">
                      {isAm
                        ? 'የ3:15 ኢት ቁጥጥር እና የሥራ ዕቅድ'
                        : '3:15 LT Roll Call, Coaching Plans & Onboarding'}
                    </p>
                  </div>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}