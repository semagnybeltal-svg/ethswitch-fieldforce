'use client';

import { useEffect, useState } from 'react';
import {
  MessageSquarePlus,
  Target,
  CheckCircle2,
  AlertTriangle,
  CalendarClock,
  MapPin,
  ExternalLink,
  Building2,
  Phone,
  RotateCcw,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { captureCurrentPosition, formatDistance } from '@/lib/geo';
import { enqueueVisitReport } from '@/lib/offline-queue';
import type {
  MerchantVisitRecord,
  Profile,
  RepTargetPerformance,
  VisitOutcome,
} from '@/types/database';

type PeriodTab = 'daily' | 'weekly' | 'monthly';
type ListViewTab = 'recent' | 'followups';

const DRAFT_KEY = 'ethswitch-visit-draft-v1';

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
  'Merchant objection or hesitation',
  'Delay by financial institution',
  'Owner / decision-maker unavailable',
  'Needs bank account / KYC documents first',
  'Concerned about settlement time or fees',
  'Communication or transport constraint',
];

const INSTITUTION_SUGGESTIONS = [
  'Commercial Bank of Ethiopia (CBE)',
  'Telebirr',
  'Dashen Bank',
  'Awash Bank',
  'Bank of Abyssinia',
  'Hibret Bank',
  'Wegagen Bank',
  'Cooperative Bank of Oromia (Coopay)',
  'Zemen Bank',
  'Nib International Bank',
  'M-Pesa Ethiopia',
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
  const [listTab, setListTab] = useState<ListViewTab>('recent');

  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState('Restaurant / Cafe');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [outcome, setOutcome] = useState<VisitOutcome>('convinced');
  const [objectionReason, setObjectionReason] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedInstitution, setSelectedInstitution] = useState('');
  const [neutralityDeclared, setNeutralityDeclared] = useState(false);

  const [clientLocationNote, setClientLocationNote] = useState('');
  const [clientMapsUrl, setClientMapsUrl] = useState('');
  const [pinnedCoords, setPinnedCoords] = useState<{ lat: number; lng: number; acc: number } | null>(null);
  const [pinning, setPinning] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const [draftLoaded, setDraftLoaded] = useState(false);
  const [restoredDraft, setRestoredDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'major' | 'minor'; text: string } | null>(null);

  // Restore saved draft if phone call or browser refresh interrupted typing
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw) as Record<string, string>;
        if (d.businessName || d.contactName || d.notes || d.clientLocationNote) {
          setBusinessName(d.businessName ?? '');
          setBusinessType(d.businessType ?? 'Restaurant / Cafe');
          setContactName(d.contactName ?? '');
          setContactPhone(d.contactPhone ?? '');
          if (d.outcome === 'convinced' || d.outcome === 'follow_up' || d.outcome === 'not_interested') {
            setOutcome(d.outcome);
          }
          setObjectionReason(d.objectionReason ?? '');
          setFollowUpDate(d.followUpDate ?? '');
          setNotes(d.notes ?? '');
          setSelectedInstitution(d.selectedInstitution ?? '');
          setClientLocationNote(d.clientLocationNote ?? '');
          setClientMapsUrl(d.clientMapsUrl ?? '');
          setRestoredDraft(true);
        }
      }
    } catch {
      // ignore storage issues
    }
    setDraftLoaded(true);
  }, []);

  // Auto-save form draft while typing
  useEffect(() => {
    if (!draftLoaded) return;
    const hasData = Boolean(
      businessName.trim() || contactName.trim() || notes.trim() || clientLocationNote.trim()
    );
    try {
      if (hasData) {
        localStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({
            businessName,
            businessType,
            contactName,
            contactPhone,
            outcome,
            objectionReason,
            followUpDate,
            notes,
            selectedInstitution,
            clientLocationNote,
            clientMapsUrl,
          })
        );
      } else {
        localStorage.removeItem(DRAFT_KEY);
      }
    } catch {
      // ignore
    }
  }, [
    draftLoaded,
    businessName,
    businessType,
    contactName,
    contactPhone,
    outcome,
    objectionReason,
    followUpDate,
    notes,
    selectedInstitution,
    clientLocationNote,
    clientMapsUrl,
  ]);

  function clearFormAndDraft() {
    setBusinessName('');
    setBusinessType('Restaurant / Cafe');
    setContactName('');
    setContactPhone('');
    setOutcome('convinced');
    setObjectionReason('');
    setFollowUpDate('');
    setNotes('');
    setSelectedInstitution('');
    setClientLocationNote('');
    setClientMapsUrl('');
    setPinnedCoords(null);
    setNeutralityDeclared(false);
    setRestoredDraft(false);
    setGpsError(null);
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      // ignore
    }
  }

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
  const followUpQueue = visits.filter((v) => v.outcome === 'follow_up');

  async function handlePinClientLocation() {
    setPinning(true);
    setGpsError(null);
    const geo = await captureCurrentPosition();
    if (geo.ok) {
      setPinnedCoords({ lat: geo.latitude, lng: geo.longitude, acc: geo.accuracy });
    } else {
      setGpsError(geo.message);
    }
    setPinning(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!neutralityDeclared) {
      setFeedback({
        kind: 'minor',
        text: 'Please tick the neutrality declaration before submitting.',
      });
      return;
    }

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

    const offlinePayload = {
      businessName: businessName.trim(),
      businessType,
      contactName: contactName.trim(),
      contactPhone: contactPhone.trim() || null,
      outcome,
      objectionReason: outcome === 'convinced' ? null : objectionReason.trim() || null,
      followUpDate: outcome === 'follow_up' && followUpDate ? followUpDate : null,
      communicationNotes: notes.trim(),
      latitude: lat,
      longitude: lng,
      clientLocationNote: clientLocationNote.trim() || null,
      clientMapsUrl: clientMapsUrl.trim() || null,
      selectedInstitution: selectedInstitution.trim() || null,
      neutralityDeclared,
    };

    if (!navigator.onLine) {
      await enqueueVisitReport(offlinePayload);
      clearFormAndDraft();
      setFeedback({
        kind: 'minor',
        text: 'Saved merchant visit offline on your phone. It will auto-sync and notify your Supervisor when signal returns.',
      });
      setSubmitting(false);
      return;
    }

    const supabase = createClient();

    const { data, error } = await supabase.rpc('log_merchant_visit_clean', {
      p_business_name: offlinePayload.businessName,
      p_business_type: offlinePayload.businessType,
      p_contact_name: offlinePayload.contactName,
      p_contact_phone: offlinePayload.contactPhone,
      p_outcome: offlinePayload.outcome,
      p_objection_reason: offlinePayload.objectionReason,
      p_follow_up_date: offlinePayload.followUpDate,
      p_communication_notes: offlinePayload.communicationNotes,
      p_latitude: offlinePayload.latitude,
      p_longitude: offlinePayload.longitude,
      p_client_location_note: offlinePayload.clientLocationNote,
      p_client_maps_url: offlinePayload.clientMapsUrl,
      p_selected_institution: offlinePayload.selectedInstitution,
      p_neutrality_declared: offlinePayload.neutralityDeclared,
    });

    if (error) {
      await enqueueVisitReport(offlinePayload);
      clearFormAndDraft();
      setFeedback({
        kind: 'minor',
        text: `Weak connection (${error.message}). Visit queued safely offline on your phone and will sync automatically.`,
      });
      setSubmitting(false);
      return;
    }

    const res = data as {
      distance_meters?: number | null;
      within_geofence?: boolean | null;
      same_spot_flag?: boolean;
    } | null;

    clearFormAndDraft();

    const distPart =
      res?.distance_meters !== null && res?.distance_meters !== undefined
        ? ` (${formatDistance(res.distance_meters)} from zone)`
        : '';

    if (res?.same_spot_flag) {
      setFeedback({
        kind: 'minor',
        text: `Report saved & managers notified${distPart}. Note: GPS matched an earlier merchant location — supervisor review flag added.`,
      });
    } else if (res?.within_geofence === false) {
      setFeedback({
        kind: 'minor',
        text: `Report saved & managers notified${distPart}. Logged outside assigned zone radius.`,
      });
    } else {
      setFeedback({
        kind: 'major',
        text: `Merchant communication report saved & Supervisor/BD Manager notified${distPart}.`,
      });
    }

    setSubmitting(false);
    onVisitLogged();
  }

  async function handleMarkConvinced(visitId: string) {
    setUpdatingId(visitId);
    const supabase = createClient();
    const { error } = await supabase.rpc('update_visit_outcome', {
      p_visit_id: visitId,
      p_outcome: 'convinced',
    });
    setUpdatingId(null);
    if (error) {
      setFeedback({ kind: 'minor', text: `Could not update status: ${error.message}` });
      return;
    }
    onVisitLogged();
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-major">
            <MessageSquarePlus className="h-5 w-5 text-minor" />
            Merchant Communication & Field Pitch Report
          </h2>
          <p className="mt-1 text-xs text-slate-600 sm:text-sm">
            Drafts auto-save as you type, and reports queue safely offline if 3G/4G drops.
          </p>
        </div>

        <div className="w-full rounded-xl border border-major/20 bg-major-soft/70 p-3.5 sm:w-auto sm:min-w-[270px]">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1 text-xs font-bold text-major">
              <Target className="h-3.5 w-3.5 text-minor" /> Target Progress
            </span>
            <div className="inline-flex rounded-md bg-white p-0.5 text-[11px] font-semibold">
              {(['daily', 'weekly', 'monthly'] as PeriodTab[]).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setPeriod(tab)}
                  className={`rounded px-2 py-0.5 capitalize transition ${
                    period === tab ? 'bg-major text-white' : 'text-slate-600 hover:text-major'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-2 flex items-baseline justify-between text-xs font-semibold">
            <span className="text-major">
              {visitsDone} / {visitsTarget} visits
            </span>
            <span className={progressPct >= 75 ? 'text-major' : 'text-minor-dark'}>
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
            Convinced ({period}): <strong className="text-major">{convincedCount}</strong>
          </p>
        </div>
      </div>

      {restoredDraft && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-major/20 bg-major-soft px-3 py-2 text-xs text-major">
          <span>Restored your unsent draft from this phone.</span>
          <button
            type="button"
            onClick={clearFormAndDraft}
            className="inline-flex items-center gap-1 font-bold text-minor-dark hover:underline"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Clear Draft
          </button>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="mt-4 grid gap-3.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-2 sm:p-4"
      >
        <input
          required
          autoCapitalize="words"
          value={businessName}
          onChange={(e) => setBusinessName(e.target.value)}
          placeholder="Hotel, Restaurant, or Merchant Name *"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-minor focus:outline-none"
        />

        <select
          value={businessType}
          onChange={(e) => setBusinessType(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-minor focus:outline-none"
        >
          {BUSINESS_TYPES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>

        <input
          required
          autoCapitalize="words"
          value={contactName}
          onChange={(e) => setContactName(e.target.value)}
          placeholder="Person Spoken To (Owner / Manager) *"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-minor focus:outline-none"
        />

        <input
          type="tel"
          inputMode="tel"
          value={contactPhone}
          onChange={(e) => setContactPhone(e.target.value)}
          placeholder="Merchant Phone Number (e.g., 09...)"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-minor focus:outline-none"
        />

        <div className="sm:col-span-2">
          <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-600">
            <Building2 className="h-3.5 w-3.5 text-major" /> Merchant&apos;s Preferred Bank or Wallet (Optional)
          </label>
          <input
            list="eth-institutions"
            value={selectedInstitution}
            onChange={(e) => setSelectedInstitution(e.target.value)}
            placeholder="e.g., CBE, Telebirr, Dashen Bank, Awash Bank..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-minor focus:outline-none"
          />
          <datalist id="eth-institutions">
            {INSTITUTION_SUGGESTIONS.map((inst) => (
              <option key={inst} value={inst} />
            ))}
          </datalist>
        </div>

        {/* Dedicated Client Location Drop Space with Live GPS Accuracy */}
        <div className="rounded-lg border border-major/25 bg-white p-3.5 sm:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-xs font-bold uppercase text-major">
              <MapPin className="h-3.5 w-3.5 text-minor" /> Client Location Drop
            </label>
            <button
              type="button"
              disabled={pinning}
              onClick={() => void handlePinClientLocation()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-major px-3.5 py-2 text-xs font-semibold text-white hover:bg-major-dark disabled:opacity-50"
            >
              <MapPin className="h-3.5 w-3.5" />
              {pinning
                ? 'Locking GPS...'
                : pinnedCoords
                ? 'Re-Capture Client GPS Pin'
                : 'Capture Client GPS Pin'}
            </button>
          </div>

          {pinnedCoords && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md bg-major-soft px-3 py-2 text-xs text-major">
              <span className="font-mono font-semibold">
                GPS Locked: {pinnedCoords.lat.toFixed(5)}, {pinnedCoords.lng.toFixed(5)} (±{pinnedCoords.acc}m)
              </span>
              <a
                href={`https://www.google.com/maps?q=${pinnedCoords.lat},${pinnedCoords.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-minor-dark underline"
              >
                Preview Map <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}

          {gpsError && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md bg-minor-soft px-3 py-2 text-xs text-minor-dark">
              <span>{gpsError}</span>
              <button
                type="button"
                onClick={() => void handlePinClientLocation()}
                className="font-bold underline"
              >
                Retry GPS
              </button>
            </div>
          )}

          <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
            <input
              required
              value={clientLocationNote}
              onChange={(e) => setClientLocationNote(e.target.value)}
              placeholder="Client Area / Landmark * (e.g., Bole Medhanialem, beside Edna Mall)"
              className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-minor focus:outline-none"
            />
            <input
              value={clientMapsUrl}
              onChange={(e) => setClientMapsUrl(e.target.value)}
              placeholder="Optional Google Maps Link"
              className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-minor focus:outline-none"
            />
          </div>
        </div>

        {/* Persuasion Outcome (48px thumb-friendly buttons) */}
        <div className="sm:col-span-2">
          <label className="mb-1.5 block text-xs font-semibold uppercase text-slate-500">
            Communication Outcome
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => setOutcome('convinced')}
              className={`min-h-[48px] rounded-lg px-3 py-2.5 text-sm font-semibold transition ${
                outcome === 'convinced'
                  ? 'bg-major text-white'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-major-soft'
              }`}
            >
              Convinced — Agreed
            </button>
            <button
              type="button"
              onClick={() => setOutcome('follow_up')}
              className={`min-h-[48px] rounded-lg px-3 py-2.5 text-sm font-semibold transition ${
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
              className={`min-h-[48px] rounded-lg px-3 py-2.5 text-sm font-semibold transition ${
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
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-minor focus:outline-none"
          >
            <option value="">Select Main Challenge / Objection...</option>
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
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-minor focus:outline-none"
          />
        )}

        <textarea
          required
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Key merchant concern raised, response provided, and next step *"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-minor focus:outline-none sm:col-span-2"
        />

        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-major/25 bg-major-soft/70 p-3 text-xs text-major sm:col-span-2">
          <input
            required
            type="checkbox"
            checked={neutralityDeclared}
            onChange={(e) => setNeutralityDeclared(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-major"
          />
          <span>
            <strong>Accuracy & Neutrality Declaration:</strong> I confirm that this visit report is accurate and that the merchant was free to choose their preferred financial institution.
          </span>
        </label>

        <div className="flex justify-end sm:col-span-2">
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[48px] w-full rounded-lg bg-minor px-5 py-2.5 text-sm font-bold text-white hover:bg-minor-dark disabled:opacity-50 sm:w-auto"
          >
            {submitting ? 'Saving & Notifying Managers...' : 'Submit Communication Report'}
          </button>
        </div>
      </form>

      {feedback && (
        <div
          className={`mt-4 flex items-start gap-2 rounded-lg p-3 text-sm ${
            feedback.kind === 'major'
              ? 'bg-major-soft text-major'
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

      {/* Recent Reports vs. Follow-Up Queue */}
      <div className="mt-6 border-t border-slate-100 pt-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setListTab('recent')}
              className={`min-h-[36px] rounded-md px-3 py-1 transition ${
                listTab === 'recent' ? 'bg-major text-white' : 'text-slate-600 hover:text-major'
              }`}
            >
              Recent Reports ({visits.length})
            </button>
            <button
              type="button"
              onClick={() => setListTab('followups')}
              className={`min-h-[36px] rounded-md px-3 py-1 transition ${
                listTab === 'followups' ? 'bg-minor text-white' : 'text-slate-600 hover:text-major'
              }`}
            >
              Follow-Up Queue ({followUpQueue.length})
            </button>
          </div>
        </div>

        {(listTab === 'recent' ? visits.slice(0, 8) : followUpQueue.slice(0, 12)).length === 0 ? (
          <p className="text-xs text-slate-500">
            {listTab === 'followups'
              ? 'No merchants pending follow-up right now.'
              : 'No merchant reports logged yet.'}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {(listTab === 'recent' ? visits.slice(0, 8) : followUpQueue.slice(0, 12)).map((v) => {
              const mapUrl = getMapReviewUrl(v);
              return (
                <li key={v.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-major">{v.business_name}</span>
                      <span className="text-xs text-slate-500">({v.business_type})</span>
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
                      {v.same_spot_flag && (
                        <span className="rounded-full bg-minor px-2 py-0.5 text-[11px] font-semibold text-white">
                          Same-Spot GPS
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">{v.communication_notes}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                      {v.contact_phone && (
                        <a
                          href={`tel:${v.contact_phone}`}
                          className="inline-flex items-center gap-1 rounded bg-major-soft px-2 py-0.5 font-semibold text-major hover:bg-major hover:text-white"
                        >
                          <Phone className="h-3 w-3 text-minor" /> {v.contact_phone}
                        </a>
                      )}
                      {v.selected_institution && (
                        <span className="font-semibold text-major">
                          Bank/Wallet: {v.selected_institution}
                        </span>
                      )}
                      {v.client_location_note && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-minor" /> {v.client_location_note}
                        </span>
                      )}
                      {mapUrl && (
                        <a
                          href={mapUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-major hover:underline"
                        >
                          Map Pin <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {v.follow_up_date && (
                        <span className="inline-flex items-center gap-1 font-semibold text-minor-dark">
                          <CalendarClock className="h-3 w-3" /> Follow-up: {v.follow_up_date}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 text-right text-xs">
                    {v.outcome === 'follow_up' && (
                      <button
                        type="button"
                        disabled={updatingId === v.id}
                        onClick={() => void handleMarkConvinced(v.id)}
                        className="min-h-[36px] rounded-md bg-major px-3 py-1 text-xs font-semibold text-white hover:bg-major-dark disabled:opacity-50"
                      >
                        {updatingId === v.id ? 'Saving...' : 'Mark Convinced'}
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
                    <span className="text-[11px] text-slate-400">
                      {new Date(v.created_at).toLocaleString()}
                    </span>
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