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
  Zap,
  Building2,
  ArrowRight,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { captureCurrentPosition, formatDistance } from '@/lib/geo';
import type {
  EngagementStage,
  MerchantVisitRecord,
  Profile,
  RepTargetPerformance,
  VisitOutcome,
} from '@/types/database';

type PeriodTab = 'daily' | 'weekly' | 'monthly';
type ListViewTab = 'recent' | 'followups';

const BUSINESS_TYPES = [
  'Hotel',
  'Restaurant / Cafe',
  'Supermarket',
  'Retail Shop',
  'Pharmacy',
  'Fuel Station',
  'Services',
];

const PAYMENT_METHODS = [
  'Cash',
  'Same bank/wallet transfer',
  'Other bank/wallet transfer',
  'Bank/wallet own QR',
  'EthQR',
];

const ENGAGEMENT_STAGES: { value: EngagementStage; label: string }[] = [
  { value: 'visited', label: 'Visited' },
  { value: 'referred', label: 'Referred' },
  { value: 'qr_issued', label: 'QR Issued' },
  { value: 'first_payment', label: 'First Payment' },
  { value: 'active', label: 'Active (30d)' },
];

const NEXT_STAGE_MAP: Record<EngagementStage, EngagementStage | null> = {
  visited: 'referred',
  referred: 'qr_issued',
  qr_issued: 'first_payment',
  first_payment: 'active',
  active: null,
};

const STAGE_LABELS: Record<EngagementStage, string> = {
  visited: 'Visited',
  referred: 'Referred',
  qr_issued: 'QR Issued',
  first_payment: 'First Payment',
  active: 'Active (30d)',
};

const OBJECTION_PRESETS = [
  'Merchant objection or hesitation',
  'Delay by financial institution',
  'EthQR issuance pending',
  'Owner / decision-maker unavailable',
  'Already using another bank QR',
  'Needs bank account / KYC documents first',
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

function isPendingOver5Days(visit: MerchantVisitRecord): boolean {
  if (visit.engagement_stage !== 'referred') return false;
  const refDate = new Date(visit.referred_at ?? visit.created_at).getTime();
  return Date.now() - refDate > 5 * 24 * 60 * 60 * 1000;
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
  const [autoCreateLead, setAutoCreateLead] = useState(true);

  // Phase 1 EthQR Funnel & Neutrality fields
  const [ethqrDemoDone, setEthqrDemoDone] = useState(false);
  const [paymentMethods, setPaymentMethods] = useState<string[]>(['Cash']);
  const [engagementStage, setEngagementStage] = useState<EngagementStage>('referred');
  const [selectedInstitution, setSelectedInstitution] = useState('');
  const [referralId, setReferralId] = useState('');
  const [neutralityDeclared, setNeutralityDeclared] = useState(false);

  // Dedicated Client Location for Manager Review
  const [clientLocationNote, setClientLocationNote] = useState('');
  const [clientMapsUrl, setClientMapsUrl] = useState('');
  const [pinnedCoords, setPinnedCoords] = useState<{ lat: number; lng: number; acc: number } | null>(null);
  const [pinning, setPinning] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [advancingId, setAdvancingId] = useState<string | null>(null);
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

  const demosDone =
    period === 'daily'
      ? targetPerf?.demos_today ?? 0
      : period === 'weekly'
      ? targetPerf?.demos_week ?? 0
      : targetPerf?.demos_month ?? 0;

  const convincedCount =
    period === 'daily'
      ? targetPerf?.convinced_today ?? 0
      : period === 'weekly'
      ? targetPerf?.convinced_week ?? 0
      : targetPerf?.convinced_month ?? 0;

  const progressPct = visitsTarget > 0 ? Math.min(100, Math.round((visitsDone / visitsTarget) * 100)) : 0;

  const followUpQueue = visits.filter((v) => v.engagement_stage !== 'active');

  function togglePaymentMethod(method: string) {
    setPaymentMethods((prev) =>
      prev.includes(method) ? prev.filter((m) => m !== method) : [...prev, method]
    );
  }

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
    if (!neutralityDeclared) {
      setFeedback({
        kind: 'minor',
        text: 'Please tick the EthSwitch neutrality declaration before submitting.',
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
      p_ethqr_demo_done: ethqrDemoDone,
      p_payment_methods: paymentMethods,
      p_engagement_stage: engagementStage,
      p_selected_institution: selectedInstitution.trim() || null,
      p_referral_id: referralId.trim().toUpperCase() || null,
      p_neutrality_declared: neutralityDeclared,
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
    setEthqrDemoDone(false);
    setPaymentMethods(['Cash']);
    setSelectedInstitution('');
    setReferralId('');
    setNeutralityDeclared(false);

    const parts: string[] = ['Pitch saved & Supervisor/BD Manager notified'];
    if (res?.merchant_created) parts.push('— added to EthQR Pipeline');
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

  async function handleAdvanceStage(visit: MerchantVisitRecord) {
    const nextStage = NEXT_STAGE_MAP[visit.engagement_stage];
    if (!nextStage) return;
    setAdvancingId(visit.id);
    const supabase = createClient();
    const { error } = await supabase.rpc('update_visit_stage', {
      p_visit_id: visit.id,
      p_stage: nextStage,
      p_selected_institution: visit.selected_institution,
      p_referral_id: visit.referral_id,
    });
    setAdvancingId(null);
    if (error) {
      setFeedback({ kind: 'minor', text: `Could not update stage: ${error.message}` });
      return;
    }
    onVisitLogged();
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-major">
            <MessageSquarePlus className="h-5 w-5 text-minor" />
            Merchant Engagement & EthQR Pitch Report
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Log once: every pitch automatically updates your targets, Follow-Up Queue, Telegram report, and notifies your Supervisor & BD Manager.
          </p>
        </div>

        {/* Rep Daily / Weekly / Monthly Target Progress */}
        <div className="min-w-[270px] rounded-xl border border-major/20 bg-major-soft/70 p-3.5">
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
              {visitsDone} / {visitsTarget} pitches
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
            Convinced: <strong className="text-major">{convincedCount}</strong> · ETB 1 Demos:{' '}
            <strong className="text-minor-dark">{demosDone}</strong>
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-5 grid gap-3.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2"
      >
        <input
          required
          autoCapitalize="words"
          value={businessName}
          onChange={(e) => setBusinessName(e.target.value)}
          placeholder="Hotel, Restaurant, or Merchant Name *"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-minor focus:outline-none"
        />

        <select
          value={businessType}
          onChange={(e) => setBusinessType(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-minor focus:outline-none"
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
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-minor focus:outline-none"
        />

        <input
          type="tel"
          inputMode="tel"
          value={contactPhone}
          onChange={(e) => setContactPhone(e.target.value)}
          placeholder="Merchant Phone Number (e.g., 09...)"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-minor focus:outline-none"
        />

        {/* Current Payment Methods Accepted */}
        <div className="sm:col-span-2">
          <label className="mb-1.5 block text-xs font-bold uppercase text-slate-500">
            Current Payment Methods Accepted (Tap all that apply)
          </label>
          <div className="flex flex-wrap gap-2">
            {PAYMENT_METHODS.map((method) => {
              const active = paymentMethods.includes(method);
              return (
                <button
                  key={method}
                  type="button"
                  onClick={() => togglePaymentMethod(method)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-minor text-white'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-minor-soft'
                  }`}
                >
                  {active ? '● ' : '○ '}
                  {method}
                </button>
              );
            })}
          </div>
        </div>

        {/* ETB 1 Live Demo Toggle + 5-Stage EthQR Lifecycle */}
        <div className="rounded-lg border border-slate-200 bg-white p-3.5 sm:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-major">
              <input
                type="checkbox"
                checked={ethqrDemoDone}
                onChange={(e) => setEthqrDemoDone(e.target.checked)}
                className="h-4 w-4 accent-minor"
              />
              <Zap className="h-4 w-4 text-minor" />
              Completed Live ETB 1 EthQR Demo Payment with Merchant
            </label>
          </div>

          <div className="mt-3">
            <label className="mb-1.5 block text-xs font-bold uppercase text-slate-500">
              Current EthQR Engagement Stage
            </label>
            <div className="flex flex-wrap gap-2">
              {ENGAGEMENT_STAGES.map((st) => {
                const selected = engagementStage === st.value;
                return (
                  <button
                    key={st.value}
                    type="button"
                    onClick={() => setEngagementStage(st.value)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      selected
                        ? 'bg-major text-white'
                        : 'border border-slate-300 bg-slate-50 text-slate-700 hover:bg-major-soft'
                    }`}
                  >
                    {selected ? '☑ ' : '☐ '}
                    {st.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                <Building2 className="h-3.5 w-3.5 text-major" /> Merchant&apos;s Chosen Bank or Wallet (EthSwitch stays neutral)
              </label>
              <input
                list="eth-institutions"
                value={selectedInstitution}
                onChange={(e) => setSelectedInstitution(e.target.value)}
                placeholder="e.g., CBE, Telebirr, Dashen, Awash..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-minor focus:outline-none"
              />
              <datalist id="eth-institutions">
                {INSTITUTION_SUGGESTIONS.map((inst) => (
                  <option key={inst} value={inst} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Bank / Wallet Referral ID (if referred)
              </label>
              <input
                autoCapitalize="characters"
                value={referralId}
                onChange={(e) => setReferralId(e.target.value)}
                placeholder="e.g., REF-AA-0042"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-minor focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Dedicated Client Location Drop Space for Review */}
        <div className="rounded-lg border border-major/25 bg-white p-3.5 sm:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-xs font-bold uppercase text-major">
              <MapPin className="h-3.5 w-3.5 text-minor" /> Client Location Drop (For Supervisor & BDM Review)
            </label>
            <button
              type="button"
              disabled={pinning}
              onClick={() => void handlePinClientLocation()}
              className="inline-flex items-center gap-1.5 rounded-md bg-major px-3 py-1.5 text-xs font-semibold text-white hover:bg-major-dark disabled:opacity-50"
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
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md bg-major-soft px-3 py-1.5 text-xs text-major">
              <span className="font-mono font-semibold">
                Pinned: {pinnedCoords.lat.toFixed(5)}, {pinnedCoords.lng.toFixed(5)} (±{pinnedCoords.acc}m)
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

          <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
            <input
              required
              value={clientLocationNote}
              onChange={(e) => setClientLocationNote(e.target.value)}
              placeholder="Client Area / Landmark * (e.g., Bole Medhanialem, beside Edna Mall)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-minor focus:outline-none"
            />
            <input
              value={clientMapsUrl}
              onChange={(e) => setClientMapsUrl(e.target.value)}
              placeholder="Optional Google Maps Link (paste share link if available)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-minor focus:outline-none"
            />
          </div>
        </div>

        {/* Persuasion Outcome */}
        <div className="sm:col-span-2">
          <label className="mb-1.5 block text-xs font-semibold uppercase text-slate-500">
            Communication Outcome
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => {
                setOutcome('convinced');
                if (engagementStage === 'visited') setEngagementStage('referred');
              }}
              className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                outcome === 'convinced'
                  ? 'bg-major text-white'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-major-soft'
              }`}
            >
              Convinced — Allow EthQR
            </button>
            <button
              type="button"
              onClick={() => {
                setOutcome('follow_up');
                setEngagementStage('visited');
              }}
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
              onClick={() => {
                setOutcome('not_interested');
                setEngagementStage('visited');
              }}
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
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-minor focus:outline-none"
          />
        )}

        <textarea
          required
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Key merchant concern raised, response provided, and next step *"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-minor focus:outline-none sm:col-span-2"
        />

        {outcome === 'convinced' && (
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 sm:col-span-2">
            <input
              type="checkbox"
              checked={autoCreateLead}
              onChange={(e) => setAutoCreateLead(e.target.checked)}
              className="h-4 w-4 accent-major"
            />
            Automatically add this convinced merchant to the EthQR Registration Pipeline below
          </label>
        )}

        {/* Mandatory Neutrality Declaration */}
        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-major/25 bg-major-soft/70 p-3 text-xs text-major sm:col-span-2">
          <input
            required
            type="checkbox"
            checked={neutralityDeclared}
            onChange={(e) => setNeutralityDeclared(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-major"
          />
          <span>
            <strong>Neutrality Declaration:</strong> I confirm that this report is accurate and that I maintained EthSwitch neutrality by allowing the merchant to freely choose their preferred bank or wallet.
          </span>
        </label>

        <div className="flex justify-end sm:col-span-2">
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-minor px-5 py-2.5 text-sm font-semibold text-white hover:bg-minor-dark disabled:opacity-50"
          >
            {submitting ? 'Saving & Notifying Managers...' : 'Submit Pitch Report'}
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

      {/* Recent Reports vs. Merchants to Follow Up Queue */}
      <div className="mt-6 border-t border-slate-100 pt-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setListTab('recent')}
              className={`rounded-md px-3 py-1 transition ${
                listTab === 'recent' ? 'bg-major text-white' : 'text-slate-600 hover:text-major'
              }`}
            >
              Recent Pitch Reports ({visits.length})
            </button>
            <button
              type="button"
              onClick={() => setListTab('followups')}
              className={`rounded-md px-3 py-1 transition ${
                listTab === 'followups' ? 'bg-minor text-white' : 'text-slate-600 hover:text-major'
              }`}
            >
              Merchants to Follow Up ({followUpQueue.length})
            </button>
          </div>
          <span className="text-[11px] text-slate-400">
            {listTab === 'followups' ? 'Merchants stay here until they reach Active (30d)' : 'Latest logged pitches'}
          </span>
        </div>

        {(listTab === 'recent' ? visits.slice(0, 8) : followUpQueue.slice(0, 12)).length === 0 ? (
          <p className="text-xs text-slate-500">
            {listTab === 'followups'
              ? 'All logged merchants have reached Active status.'
              : 'No merchant pitches logged yet.'}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {(listTab === 'recent' ? visits.slice(0, 8) : followUpQueue.slice(0, 12)).map((v) => {
              const mapUrl = getMapReviewUrl(v);
              const nextStage = NEXT_STAGE_MAP[v.engagement_stage];
              const overdueSla = isPendingOver5Days(v);
              return (
                <li key={v.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-major">{v.business_name}</span>
                      <span className="text-xs text-slate-500">({v.business_type})</span>
                      <span className="rounded-full bg-major-soft px-2 py-0.5 text-[11px] font-semibold text-major">
                        {STAGE_LABELS[v.engagement_stage] ?? v.engagement_stage}
                      </span>
                      {v.ethqr_demo_done && (
                        <span className="rounded-full bg-minor-soft px-2 py-0.5 text-[11px] font-semibold text-minor-dark">
                          ETB 1 Demo
                        </span>
                      )}
                      {overdueSla && (
                        <span className="rounded-full bg-minor px-2 py-0.5 text-[11px] font-bold text-white">
                          Bank SLA Over 5 Days
                        </span>
                      )}
                      {v.same_spot_flag && (
                        <span className="rounded-full bg-minor-soft px-2 py-0.5 text-[11px] font-semibold text-minor-dark">
                          Same-Spot GPS
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">{v.communication_notes}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                      {v.selected_institution && (
                        <span className="font-semibold text-major">
                          Bank/Wallet: {v.selected_institution}
                          {v.referral_id ? ` (${v.referral_id})` : ''}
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
                    {nextStage && (
                      <button
                        type="button"
                        disabled={advancingId === v.id}
                        onClick={() => void handleAdvanceStage(v)}
                        className="inline-flex items-center gap-1 rounded-md border border-major bg-white px-2.5 py-1 text-[11px] font-semibold text-major hover:bg-major hover:text-white disabled:opacity-50"
                      >
                        {advancingId === v.id ? 'Updating...' : `Mark ${STAGE_LABELS[nextStage]}`}
                        <ArrowRight className="h-3 w-3" />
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