'use client';

import { useState } from 'react';
import {
  MessageSquarePlus,
  Target,
  CheckCircle2,
  AlertTriangle,
  CalendarClock,
  MapPin,
  ExternalLink,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { captureCurrentPosition, formatDistance } from '@/lib/geo';
import type {
  MerchantVisitRecord,
  Profile,
  RepTargetPerformance,
  VisitOutcome,
} from '@/types/database';

type PeriodTab = 'daily' | 'weekly' | 'monthly';

const BUSINESS_TYPES = [
  'Hotel',
  'Restaurant / Cafe',
  'Supermarket',
  'Retail Shop',
  'Pharmacy',
  'Fuel Station',
  'Services',
];

const OBJECTION_PRESETS = [
  'Owner / decision-maker was absent',
  'Already using another bank QR',
  'Needs bank account / KYC documents first',
  'Concerned about settlement time or fees',
  'No smartphone / internet at counter',
  'Needs more time to decide',
];

function getMapReviewUrl(visit: MerchantVisitRecord): string | null {
  if (visit.client_maps_url && /^https?:\/\//i.test(visit.client_maps_url.trim())) {
    return visit.client_maps_url.trim();
  }
  if (visit.latitude !== null && visit.longitude !== null) {
    return `https://www.google.com/maps?q=${visit.latitude},${visit.longitude}`;
  }
  return null;
}

export default function VisitReportPanel({
  profile,
  visits,
  targetPerf,
  onVisitLogged,
}: {
  profile: Profile;
  visits: MerchantVisitRecord[];
  targetPerf: RepTargetPerformance | null;
  onVisitLogged: () => void;
}) {
  const [period, setPeriod] = useState<PeriodTab>('daily');
  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState('Restaurant / Cafe');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [outcome, setOutcome] = useState<VisitOutcome>('convinced');
  const [objectionReason, setObjectionReason] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [notes, setNotes] = useState('');
  const [autoCreateLead, setAutoCreateLead] = useState(true);

  // Dedicated Client Location for Manager Review
  const [clientLocationNote, setClientLocationNote] = useState('');
  const [clientMapsUrl, setClientMapsUrl] = useState('');
  const [pinnedCoords, setPinnedCoords] = useState<{ lat: number; lng: number; acc: number } | null>(null);
  const [pinning, setPinning] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'major' | 'minor'; text: string } | null>(null);

  const visitsDone =
    period === 'daily'
      ? targetPerf?.visits_today ?? 0
      : period === 'weekly'
      ? targetPerf?.visits_week ?? 0
      : targetPerf?.visits_month ?? 0;

  const visitsTarget =
    period === 'daily'
      ? targetPerf?.daily_visit_target ?? profile.daily_visit_target ?? 8
      : period === 'weekly'
      ? targetPerf?.weekly_visit_target ?? profile.weekly_visit_target ?? 40
      : targetPerf?.monthly_visit_target ?? profile.monthly_visit_target ?? 160;

  const convincedCount =
    period === 'daily'
      ? targetPerf?.convinced_today ?? 0
      : period === 'weekly'
      ? targetPerf?.convinced_week ?? 0
      : targetPerf?.convinced_month ?? 0;

  const progressPct = visitsTarget > 0 ? Math.min(100, Math.round((visitsDone / visitsTarget) * 100)) : 0;

  async function handlePinClientLocation() {
    setPinning(true);
    setFeedback(null);
    const geo = await captureCurrentPosition();
    if (geo.ok) {
      setPinnedCoords({ lat: geo.latitude, lng: geo.longitude, acc: geo.accuracy });
    } else {
      setFeedback({ kind: 'minor', text: geo.message });
    }
    setPinning(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    let lat = pinnedCoords?.lat ?? null;
    let lng = pinnedCoords?.lng ?? null;

    if (lat === null || lng === null) {
      const geo = await captureCurrentPosition();
      if (geo.ok) {
        lat = geo.latitude;
        lng = geo.longitude;
      }
    }

    const supabase = createClient();

    const { data, error } = await supabase.rpc('log_merchant_visit', {
      p_business_name: businessName.trim(),
      p_business_type: businessType,
      p_contact_name: contactName.trim(),
      p_contact_phone: contactPhone.trim() || null,
      p_outcome: outcome,
      p_objection_reason: outcome === 'convinced' ? null : objectionReason.trim() || null,
      p_follow_up_date: outcome === 'follow_up' && followUpDate ? followUpDate : null,
      p_communication_notes: notes.trim(),
      p_latitude: lat,
      p_longitude: lng,
      p_create_qr_lead: outcome === 'convinced' && autoCreateLead,
      p_client_location_note: clientLocationNote.trim() || null,
      p_client_maps_url: clientMapsUrl.trim() || null,
    });

    if (error) {
      setFeedback({ kind: 'minor', text: `Could not save report: ${error.message}` });
      setSubmitting(false);
      return;
    }

    const res = data as {
      distance_meters?: number | null;
      within_geofence?: boolean | null;
      same_spot_flag?: boolean;
      merchant_created?: boolean;
    } | null;

    setBusinessName('');
    setContactName('');
    setContactPhone('');
    setObjectionReason('');
    setFollowUpDate('');
    setNotes('');
    setClientLocationNote('');
    setClientMapsUrl('');
    setPinnedCoords(null);

    const parts: string[] = ['Report submitted & Supervisor/BD Manager notified'];
    if (res?.merchant_created) parts.push('— added to ETHQR Pipeline');
    if (res?.distance_meters !== null && res?.distance_meters !== undefined) {
      parts.push(`(${formatDistance(res.distance_meters)} from zone)`);
    }

    if (res?.same_spot_flag) {
      setFeedback({
        kind: 'minor',
        text: `${parts.join(' ')}. Note: GPS matched an earlier merchant location — supervisor review flag added.`,
      });
    } else if (res?.within_geofence === false) {
      setFeedback({
        kind: 'minor',
        text: `${parts.join(' ')}. Logged outside assigned zone radius.`,
      });
    } else {
      setFeedback({ kind: 'major', text: `${parts.join(' ')}.` });
    }

    setSubmitting(false);
    onVisitLogged();
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <MessageSquarePlus className="h-5 w-5 text-major" />
            Merchant Communication & ETHQR Pitch Report
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Log every hotel, restaurant, or shop pitch and drop the client&apos;s location for review. Your Supervisor and BD Manager are notified automatically.
          </p>
        </div>

        {/* Rep Daily / Weekly / Monthly Target Progress */}
        <div className="min-w-[260px] rounded-xl border border-major/25 bg-major-soft/60 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1 text-xs font-bold text-major-dark">
              <Target className="h-3.5 w-3.5" /> Target Progress
            </span>
            <div className="inline-flex rounded-md bg-white p-0.5 text-[11px] font-semibold">
              {(['daily', 'weekly', 'monthly'] as PeriodTab[]).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setPeriod(tab)}
                  className={`rounded px-2 py-0.5 capitalize transition ${
                    period === tab ? 'bg-major text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-2 flex items-baseline justify-between text-xs font-semibold">
            <span className="text-slate-800">
              {visitsDone} / {visitsTarget} pitches
            </span>
            <span className={progressPct >= 75 ? 'text-major-dark' : 'text-minor-dark'}>
              {progressPct}%
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white">
            <div
              className={`h-full rounded-full transition-all ${progressPct >= 75 ? 'bg-major' : 'bg-minor'}`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] font-medium text-slate-700">
            Convinced ({period}): <strong className="text-major-dark">{convincedCount}</strong>
            {period === 'monthly' && targetPerf && (
              <span className="ml-2">
                · Approved QR:{' '}
                <strong className="text-major-dark">
                  {targetPerf.approved_month} / {targetPerf.monthly_merchant_target}
                </strong>
              </span>
            )}
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-5 grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2"
      >
        <input
          required
          value={businessName}
          onChange={(e) => setBusinessName(e.target.value)}
          placeholder="Hotel, Restaurant, or Merchant Name *"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-major focus:outline-none"
        />

        <select
          value={businessType}
          onChange={(e) => setBusinessType(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-major focus:outline-none"
        >
          {BUSINESS_TYPES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>

        <input
          required
          value={contactName}
          onChange={(e) => setContactName(e.target.value)}
          placeholder="Person Spoken To (Owner / Manager) *"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-major focus:outline-none"
        />

        <input
          value={contactPhone}
          onChange={(e) => setContactPhone(e.target.value)}
          placeholder="Merchant Phone Number (e.g., 09...)"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-major focus:outline-none"
        />

        {/* Dedicated Client Location Drop Space for Review */}
        <div className="rounded-lg border border-major/25 bg-white p-3.5 sm:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-xs font-bold uppercase text-major-dark">
              <MapPin className="h-3.5 w-3.5" /> Client Location Drop (For Supervisor & BDM Review)
            </label>
            <button
              type="button"
              disabled={pinning}
              onClick={() => void handlePinClientLocation()}
              className="inline-flex items-center gap-1.5 rounded-md bg-major-soft px-3 py-1.5 text-xs font-semibold text-major-dark hover:bg-major hover:text-white disabled:opacity-50"
            >
              <MapPin className="h-3.5 w-3.5" />
              {pinning
                ? 'Capturing Pin...'
                : pinnedCoords
                ? 'Re-Capture Client GPS Pin'
                : 'Capture Client GPS Pin'}
            </button>
          </div>

          {pinnedCoords && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md bg-major-soft/60 px-3 py-1.5 text-xs text-major-dark">
              <span className="font-mono font-semibold">
                Pinned: {pinnedCoords.lat.toFixed(5)}, {pinnedCoords.lng.toFixed(5)} (±{pinnedCoords.acc}m)
              </span>
              <a
                href={`https://www.google.com/maps?q=${pinnedCoords.lat},${pinnedCoords.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold underline"
              >
                Preview Map <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}

          <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
            <input
              required
              value={clientLocationNote}
              onChange={(e) => setClientLocationNote(e.target.value)}
              placeholder="Client Area / Landmark * (e.g., Bole Medhanialem, beside Edna Mall)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-major focus:outline-none"
            />
            <input
              value={clientMapsUrl}
              onChange={(e) => setClientMapsUrl(e.target.value)}
              placeholder="Optional Google Maps Link (paste share link if available)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-major focus:outline-none"
            />
          </div>
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1.5 block text-xs font-semibold uppercase text-slate-500">
            Communication Outcome
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => setOutcome('convinced')}
              className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                outcome === 'convinced'
                  ? 'bg-major text-white'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-major-soft'
              }`}
            >
              Convinced — Allow ETHQR
            </button>
            <button
              type="button"
              onClick={() => setOutcome('follow_up')}
              className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                outcome === 'follow_up'
                  ? 'bg-minor text-white'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-minor-soft'
              }`}
            >
              Interested — Follow-Up
            </button>
            <button
              type="button"
              onClick={() => setOutcome('not_interested')}
              className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                outcome === 'not_interested'
                  ? 'border-2 border-minor bg-minor-soft text-minor-dark'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              Not Interested Yet
            </button>
          </div>
        </div>

        {outcome !== 'convinced' && (
          <select
            value={objectionReason}
            onChange={(e) => setObjectionReason(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-minor focus:outline-none"
          >
            <option value="">Select Main Feedback / Objection...</option>
            {OBJECTION_PRESETS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        )}

        {outcome === 'follow_up' && (
          <input
            type="date"
            value={followUpDate}
            onChange={(e) => setFollowUpDate(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-minor focus:outline-none"
          />
        )}

        <textarea
          required
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Brief communication report: what did you discuss and what is the next step? *"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-major focus:outline-none sm:col-span-2"
        />

        {outcome === 'convinced' && (
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 sm:col-span-2">
            <input
              type="checkbox"
              checked={autoCreateLead}
              onChange={(e) => setAutoCreateLead(e.target.checked)}
              className="h-4 w-4 accent-major"
            />
            Automatically add this convinced merchant to the ETHQR Registration Pipeline below
          </label>
        )}

        <div className="flex justify-end sm:col-span-2">
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-major px-5 py-2.5 text-sm font-semibold text-white hover:bg-major-dark disabled:opacity-50"
          >
            {submitting ? 'Saving & Notifying Managers...' : 'Submit Communication Report'}
          </button>
        </div>
      </form>

      {feedback && (
        <div
          className={`mt-4 flex items-start gap-2 rounded-lg p-3 text-sm ${
            feedback.kind === 'major'
              ? 'bg-major-soft text-major-dark'
              : 'bg-minor-soft text-minor-dark'
          }`}
        >
          {feedback.kind === 'major' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {visits.length > 0 && (
        <div className="mt-6 border-t border-slate-100 pt-4">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Recent Pitch & Communication Reports
          </h3>
          <ul className="divide-y divide-slate-100 text-sm">
            {visits.slice(0, 8).map((v) => {
              const mapUrl = getMapReviewUrl(v);
              return (
                <li key={v.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{v.business_name}</span>
                      <span className="text-xs text-slate-500">({v.business_type})</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                          v.outcome === 'convinced'
                            ? 'bg-major text-white'
                            : v.outcome === 'follow_up'
                            ? 'bg-minor-soft text-minor-dark'
                            : 'bg-minor text-white'
                        }`}
                      >
                        {v.outcome.replace('_', ' ')}
                      </span>
                      {v.same_spot_flag && (
                        <span className="rounded-full bg-minor-soft px-2 py-0.5 text-[11px] font-semibold text-minor-dark">
                          Same-Spot GPS
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">{v.communication_notes}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px]">
                      {v.client_location_note && (
                        <span className="inline-flex items-center gap-1 text-slate-600">
                          <MapPin className="h-3 w-3 text-major" /> {v.client_location_note}
                        </span>
                      )}
                      {mapUrl && (
                        <a
                          href={mapUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-major hover:underline"
                        >
                          View Location Pin <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {v.follow_up_date && (
                        <span className="inline-flex items-center gap-1 font-semibold text-minor-dark">
                          <CalendarClock className="h-3 w-3" /> Follow-up: {v.follow_up_date}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-right text-xs text-slate-500">
                    {v.distance_meters !== null && (
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 font-semibold ${
                          v.within_geofence
                            ? 'bg-major-soft text-major-dark'
                            : 'bg-minor-soft text-minor-dark'
                        }`}
                      >
                        {formatDistance(v.distance_meters)}
                      </span>
                    )}
                    <div className="mt-1 text-[11px] text-slate-400">
                      {new Date(v.created_at).toLocaleString()}
                    </div>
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