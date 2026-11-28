'use client';

import { useState } from 'react';
import { MessageSquarePlus, Target, CheckCircle2, AlertTriangle, CalendarClock } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { captureCurrentPosition, formatDistance } from '@/lib/geo';
import type { MerchantVisitRecord, Profile, VisitOutcome } from '@/types/database';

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

function isSameEthiopiaDay(iso: string) {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Addis_Ababa' });
  return fmt.format(new Date(iso)) === fmt.format(new Date());
}

export default function VisitReportPanel({
  profile,
  visits,
  onVisitLogged,
}: {
  profile: Profile;
  visits: MerchantVisitRecord[];
  onVisitLogged: () => void;
}) {
  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState('Restaurant / Cafe');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [outcome, setOutcome] = useState<VisitOutcome>('convinced');
  const [objectionReason, setObjectionReason] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [notes, setNotes] = useState('');
  const [autoCreateLead, setAutoCreateLead] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'major' | 'minor'; text: string } | null>(null);

  const todayVisits = visits.filter((v) => isSameEthiopiaDay(v.created_at));
  const convincedToday = todayVisits.filter((v) => v.outcome === 'convinced').length;
  const dailyTarget = profile.daily_visit_target || 8;
  const progressPct = Math.min(100, Math.round((todayVisits.length / dailyTarget) * 100));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    const geo = await captureCurrentPosition();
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
      p_latitude: geo.ok ? geo.latitude : null,
      p_longitude: geo.ok ? geo.longitude : null,
      p_create_qr_lead: outcome === 'convinced' && autoCreateLead,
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

    const parts: string[] = ['Merchant pitch report saved'];
    if (res?.merchant_created) parts.push('and added to ETHQR Merchant Pipeline');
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
            Log every hotel, restaurant, or shop you speak with about accepting ETHQR payments.
          </p>
        </div>

        <div className="min-w-[210px] rounded-lg border border-major/20 bg-major-soft p-3">
          <div className="flex items-center justify-between text-xs font-semibold text-major-dark">
            <span className="flex items-center gap-1">
              <Target className="h-3.5 w-3.5" /> Today&apos;s Target
            </span>
            <span>
              {todayVisits.length} / {dailyTarget} visits
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white">
            <div
              className="h-full rounded-full bg-major transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] font-medium text-slate-700">
            Convinced today: <strong className="text-major-dark">{convincedToday}</strong>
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
            {submitting ? 'Capturing GPS & Saving...' : 'Submit Communication Report'}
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
            {visits.slice(0, 8).map((v) => (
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
                  {(v.objection_reason || v.follow_up_date) && (
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-minor-dark">
                      {v.objection_reason && <span>Feedback: {v.objection_reason}</span>}
                      {v.follow_up_date && (
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <CalendarClock className="h-3 w-3" /> Follow-up: {v.follow_up_date}
                        </span>
                      )}
                    </p>
                  )}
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
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}