'use client';

import { useEffect, useState, useCallback } from 'react';
import { CalendarCheck, Send } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { getEthiopiaDateISO } from '@/lib/geo';
import { QUEUE_SYNCED_EVENT } from '@/lib/offline-queue';
import VisitReportPanel from '@/components/VisitReportPanel';
import RepActivityMonitor from '@/components/RepActivityMonitor';
import FieldTerritoryMap from '@/components/FieldTerritoryMap';
import type {
  DailyPlanRecord,
  FieldIssueRecord,
  LocationRecord,
  MerchantVisitRecord,
  Profile,
  RepLatestStatus,
  RepTargetPerformance,
  StatusHistoryRecord,
} from '@/types/database';

export default function FieldActivityPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [history, setHistory] = useState<StatusHistoryRecord[]>([]);
  const [visits, setVisits] = useState<MerchantVisitRecord[]>([]);
  const [issues, setIssues] = useState<FieldIssueRecord[]>([]);
  const [plans, setPlans] = useState<DailyPlanRecord[]>([]);
  const [reps, setReps] = useState<RepLatestStatus[]>([]);
  const [locations, setLocations] = useState<LocationRecord[]>([]);
  const [targetPerformance, setTargetPerformance] = useState<RepTargetPerformance[]>([]);
  const [loading, setLoading] = useState(true);

  const [targetArea, setTargetArea] = useState('');
  const [followUps, setFollowUps] = useState('3');
  const [targetConversions, setTargetConversions] = useState('2');
  const [supportRequired, setSupportRequired] = useState('');
  const [savingPlan, setSavingPlan] = useState(false);
  const [planMessage, setPlanMessage] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    const { data: prof } = await supabase
      .from('profiles')
      .select('*, locations(*)')
      .eq('id', user.id)
      .single();

    if (!prof) {
      setLoading(false);
      return;
    }

    const typedProfile = prof as unknown as Profile;
    setProfile(typedProfile);

    const [{ data: visitRows }, { data: issueRows }, { data: planRows }, { data: targetRows }] =
      await Promise.all([
        supabase
          .from('merchant_visits')
          .select('*, rep:profiles!merchant_visits_rep_id_fkey(full_name, email)')
          .order('created_at', { ascending: false })
          .limit(120),
        supabase
          .from('field_issues')
          .select('*, rep:profiles!field_issues_rep_id_fkey(full_name, email)')
          .order('created_at', { ascending: false })
          .limit(40),
        supabase.from('daily_plans').select('*').order('updated_at', { ascending: false }).limit(40),
        supabase.from('v_rep_target_performance').select('*'),
      ]);

    const typedPlans = (planRows ?? []) as DailyPlanRecord[];
    setVisits((visitRows ?? []) as unknown as MerchantVisitRecord[]);
    setIssues((issueRows ?? []) as unknown as FieldIssueRecord[]);
    setPlans(typedPlans);
    setTargetPerformance((targetRows ?? []) as RepTargetPerformance[]);

    if (typedProfile.role === 'sales_rep') {
      const todayISO = getEthiopiaDateISO();
      const existingPlan = typedPlans.find(
        (p) => p.rep_id === typedProfile.id && p.plan_date === todayISO
      );
      if (existingPlan) {
        setTargetArea(existingPlan.target_area);
        setFollowUps(String(existingPlan.follow_ups_scheduled));
        setTargetConversions(String(existingPlan.target_activations));
        setSupportRequired(existingPlan.support_required ?? '');
      } else {
        setTargetArea(typedProfile.locations?.name ?? '');
      }

      const { data: statusRows } = await supabase
        .from('status_history')
        .select('*')
        .eq('rep_id', typedProfile.id)
        .order('recorded_at', { ascending: false })
        .limit(20);
      setHistory((statusRows ?? []) as StatusHistoryRecord[]);
    } else {
      const [{ data: statusRows }, { data: repRows }, { data: locRows }] = await Promise.all([
        supabase.from('status_history').select('*').order('recorded_at', { ascending: false }).limit(80),
        supabase.from('v_rep_latest_status').select('*').order('full_name'),
        supabase.from('locations').select('*').eq('is_active', true).order('region_name').order('name'),
      ]);
      setHistory((statusRows ?? []) as StatusHistoryRecord[]);
      setReps((repRows ?? []) as RepLatestStatus[]);
      setLocations((locRows ?? []) as LocationRecord[]);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
    function handleSynced() {
      void loadData();
    }
    window.addEventListener(QUEUE_SYNCED_EVENT, handleSynced);
    return () => window.removeEventListener(QUEUE_SYNCED_EVENT, handleSynced);
  }, [loadData]);

  async function handleSavePlan(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSavingPlan(true);
    setPlanMessage(null);

    const supabase = createClient();
    const { error } = await supabase.from('daily_plans').upsert(
      {
        rep_id: profile.id,
        plan_date: getEthiopiaDateISO(),
        target_area: targetArea.trim(),
        follow_ups_scheduled: Math.max(0, parseInt(followUps, 10) || 0),
        target_activations: Math.max(0, parseInt(targetConversions, 10) || 0),
        support_required: supportRequired.trim() || null,
        neutrality_declared: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'rep_id,plan_date' }
    );

    setSavingPlan(false);
    if (error) {
      setPlanMessage(`Could not save plan: ${error.message}`);
      return;
    }
    setPlanMessage('Next working day plan saved for your supervisor.');
    void loadData();
  }

  if (loading || !profile) {
    return <div className="py-16 text-center text-sm text-slate-500">Loading field activities...</div>;
  }

  const ownTargetPerf = targetPerformance.find((r) => r.rep_id === profile.id) ?? null;

  if (profile.role === 'sales_rep') {
    return (
      <div className="space-y-6">
        <VisitReportPanel
          profile={profile}
          visits={visits}
          targetPerf={ownTargetPerf}
          onVisitLogged={loadData}
        />

        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="flex items-center gap-2 text-lg font-bold text-major">
            <CalendarCheck className="h-5 w-5 text-minor" />
            Next Working Day Field Plan
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Share your planned territory and follow-up goals with your Sales Supervisor.
          </p>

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
                placeholder="e.g., Bole Medhanialem / Bahir Dar Lakefront"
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
                Target Conversions
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={targetConversions}
                onChange={(e) => setTargetConversions(e.target.value.replace(/[^0-9]/g, ''))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-minor focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Support Needed (Optional)
              </label>
              <input
                value={supportRequired}
                onChange={(e) => setSupportRequired(e.target.value)}
                placeholder="Any supervisor support needed..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-minor focus:outline-none"
              />
            </div>

            <div className="flex justify-end sm:col-span-3">
              <button
                type="submit"
                disabled={savingPlan}
                className="inline-flex items-center gap-1.5 rounded-lg bg-major px-4 py-2 text-xs font-semibold text-white hover:bg-major-dark disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {savingPlan ? 'Saving...' : 'Save Next-Day Plan'}
              </button>
            </div>
          </form>

          {planMessage && (
            <p className="mt-3 rounded-lg bg-major-soft px-3 py-2 text-xs font-semibold text-major">
              {planMessage}
            </p>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <FieldTerritoryMap
        locations={locations}
        reps={reps}
        visits={visits}
        isBdManager={profile.role === 'bd_manager'}
      />

      <RepActivityMonitor
        reps={reps}
        statusLogs={history}
        visits={visits}
        issues={issues}
        plans={plans}
        isBdManager={profile.role === 'bd_manager'}
        onUpdated={loadData}
      />
    </div>
  );
}