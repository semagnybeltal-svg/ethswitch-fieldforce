'use client';

import { useEffect, useState } from 'react';
import { CalendarCheck, Copy, CheckCircle2, Send } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatDualEthiopianClock, getEthiopiaDateISO } from '@/lib/geo';
import type {
  DailyPlanRecord,
  FieldIssueRecord,
  MerchantVisitRecord,
  Profile,
  StatusHistoryRecord,
} from '@/types/database';

export default function DailyWrapUpPanel({
  profile,
  todayPlan,
  history,
  visits,
  issues,
  onSaved,
}: {
  profile: Profile;
  todayPlan: DailyPlanRecord | null;
  history: StatusHistoryRecord[];
  visits: MerchantVisitRecord[];
  issues: FieldIssueRecord[];
  onSaved: () => void;
}) {
  const [targetArea, setTargetArea] = useState(todayPlan?.target_area ?? profile.locations?.name ?? '');
  const [followUps, setFollowUps] = useState(String(todayPlan?.follow_ups_scheduled ?? 3));
  const [activations, setActivations] = useState(String(todayPlan?.target_activations ?? 2));
  const [supportRequired, setSupportRequired] = useState(todayPlan?.support_required ?? '');
  const [declared, setDeclared] = useState(todayPlan?.neutrality_declared ?? true);

  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (todayPlan) {
      setTargetArea(todayPlan.target_area);
      setFollowUps(String(todayPlan.follow_ups_scheduled));
      setActivations(String(todayPlan.target_activations));
      setSupportRequired(todayPlan.support_required ?? '');
      setDeclared(todayPlan.neutrality_declared);
    }
  }, [todayPlan]);

  const todayISO = getEthiopiaDateISO();
  const todayVisits = visits.filter((v) => getEthiopiaDateISO(new Date(v.created_at)) === todayISO);
  const todayEvents = history.filter((h) => getEthiopiaDateISO(new Date(h.recorded_at)) === todayISO);
  const todayIssues = issues.filter((i) => getEthiopiaDateISO(new Date(i.created_at)) === todayISO);

  const checkIn = [...todayEvents].reverse().find((e) => e.status === 'checked_in');
  const checkOut = todayEvents.find((e) => e.status === 'checked_out');

  function buildTelegramText(): string {
    const inStr = checkIn
      ? `${formatDualEthiopianClock(checkIn.recorded_at).gregorian}${checkIn.is_late ? ' (Late)' : ''}`
      : 'Not checked in';
    const outStr = checkOut
      ? formatDualEthiopianClock(checkOut.recorded_at).gregorian
      : 'Not checked out';

    const demos = todayVisits.filter((v) => v.ethqr_demo_done).length;
    const convinced = todayVisits.filter((v) => v.outcome === 'convinced').length;
    const referred = todayVisits.filter((v) => v.engagement_stage !== 'visited').length;
    const qrIssued = todayVisits.filter((v) =>
      ['qr_issued', 'first_payment', 'active'].includes(v.engagement_stage)
    ).length;
    const firstTx = todayVisits.filter((v) =>
      ['first_payment', 'active'].includes(v.engagement_stage)
    ).length;

    const lines: string[] = [
      '#EthQR_Daily_Report',
      `Date: ${todayISO}`,
      `PASA: ${profile.full_name}`,
      `Territory: ${profile.locations ? `${profile.locations.region_name} — ${profile.locations.name}` : 'Unassigned'}`,
      `Check-in: ${inStr} | Check-out: ${outStr}`,
      '',
      'FIELD ACTIVITIES (Auto-verified from FieldForce)',
      `Merchants visited: ${todayVisits.length} / ${profile.daily_visit_target || 8}`,
      `ETB 1 live EthQR demos: ${demos}`,
      `Merchants convinced: ${convinced}`,
      `Referred to chosen bank/wallet: ${referred}`,
      `QR issued: ${qrIssued} | First EthQR tx: ${firstTx}`,
      '',
      `MERCHANTS ENGAGED TODAY (${todayVisits.length})`,
    ];

    if (todayVisits.length === 0) {
      lines.push('- No merchant pitches logged yet today');
    } else {
      todayVisits.forEach((m, idx) => {
        const pay = m.payment_methods?.length ? m.payment_methods.join(', ') : '-';
        lines.push(
          `${idx + 1}. ${m.business_name} (${m.business_type}) | ${m.client_location_note || '-'} | Pays: ${pay} | Stage: ${m.engagement_stage.replace('_', ' ')} | Bank/Wallet: ${m.selected_institution || '-'}${m.referral_id ? ` (${m.referral_id})` : ''}`
        );
      });
    }

    lines.push('');
    lines.push(
      `Field Issues Logged: ${todayIssues.length > 0 ? todayIssues.map((i) => `${i.category}: ${i.description}`).join('; ') : 'None'}`
    );
    lines.push(`Support Required: ${supportRequired.trim() || '-'}`);
    lines.push(
      `Next Working Day Plan: ${targetArea.trim() || '-'} | Follow-ups: ${followUps || '0'} | Target Activations: ${activations || '0'}`
    );
    lines.push(`Neutrality Declaration: ${declared ? 'Confirmed' : 'Pending'}`);
    return lines.join('\n');
  }

  async function handleSavePlan(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);

    const supabase = createClient();
    const { error } = await supabase.from('daily_plans').upsert(
      {
        rep_id: profile.id,
        plan_date: todayISO,
        target_area: targetArea.trim(),
        follow_ups_scheduled: Math.max(0, parseInt(followUps, 10) || 0),
        target_activations: Math.max(0, parseInt(activations, 10) || 0),
        support_required: supportRequired.trim() || null,
        neutrality_declared: declared,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'rep_id,plan_date' }
    );

    setSaving(false);
    if (error) {
      setStatusMsg(`Could not save plan: ${error.message}`);
      return;
    }
    setStatusMsg('Next-day plan saved to EthSwitch FieldForce.');
    onSaved();
  }

  async function handleCopyTelegram() {
    const text = buildTelegramText();
    setShowPreview(true);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setStatusMsg('Clipboard blocked by browser — select and copy the text shown below.');
    }
  }

  const telegramPreview = showPreview ? buildTelegramText() : '';

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-major">
            <CalendarCheck className="h-5 w-5 text-minor" />
            Next Working Day Plan & Telegram Wrap-Up
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Save tomorrow&apos;s plan and copy an auto-compiled #EthQR_Daily_Report for your Telegram group in one tap (no re-typing).
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleCopyTelegram()}
          className="inline-flex items-center gap-2 rounded-lg bg-minor px-4 py-2.5 text-sm font-semibold text-white hover:bg-minor-dark"
        >
          {copied ? <CheckCircle2 className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? 'Copied for Telegram!' : 'Copy for Telegram'}
        </button>
      </div>

      <form
        onSubmit={handleSavePlan}
        className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-3"
      >
        <div className="sm:col-span-3">
          <label className="mb-1 block text-xs font-semibold text-slate-600">
            Next Working Day Target Area *
          </label>
          <input
            required
            value={targetArea}
            onChange={(e) => setTargetArea(e.target.value)}
            placeholder="e.g., Bole Japan / Bahir Dar Lakefront Hotels"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-minor focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">
            Follow-Ups Scheduled
          </label>
          <input
            type="text"
            inputMode="numeric"
            value={followUps}
            onChange={(e) => setFollowUps(e.target.value.replace(/[^0-9]/g, ''))}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-minor focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">
            Merchants Targeted for Activation
          </label>
          <input
            type="text"
            inputMode="numeric"
            value={activations}
            onChange={(e) => setActivations(e.target.value.replace(/[^0-9]/g, ''))}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-minor focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">
            Support Required (Optional)
          </label>
          <input
            value={supportRequired}
            onChange={(e) => setSupportRequired(e.target.value)}
            placeholder="e.g., Bank follow-up or QR standees"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-minor focus:outline-none"
          />
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs text-major sm:col-span-2">
          <input
            required
            type="checkbox"
            checked={declared}
            onChange={(e) => setDeclared(e.target.checked)}
            className="h-4 w-4 accent-major"
          />
          I confirm today&apos;s report is accurate and merchant institution neutrality was maintained.
        </label>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-major px-4 py-2 text-xs font-semibold text-white hover:bg-major-dark disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Next-Day Plan'}
          </button>
        </div>
      </form>

      {statusMsg && (
        <p className="mt-3 rounded-lg bg-major-soft px-3 py-2 text-xs font-semibold text-major">
          {statusMsg}
        </p>
      )}

      {showPreview && (
        <div className="mt-4">
          <p className="mb-1.5 text-xs font-semibold uppercase text-slate-500">
            Ready to Paste in Telegram
          </p>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800">
            {telegramPreview}
          </pre>
        </div>
      )}
    </section>
  );
}