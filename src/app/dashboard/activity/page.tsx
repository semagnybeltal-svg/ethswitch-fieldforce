'use client';

import { useEffect, useState, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { getEthiopiaDateISO } from '@/lib/geo';
import VisitReportPanel from '@/components/VisitReportPanel';
import DailyWrapUpPanel from '@/components/DailyWrapUpPanel';
import RepActivityMonitor from '@/components/RepActivityMonitor';
import type {
  DailyPlanRecord,
  FieldIssueRecord,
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
  const [targetPerformance, setTargetPerformance] = useState<RepTargetPerformance[]>([]);
  const [loading, setLoading] = useState(true);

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
          .limit(80),
        supabase
          .from('field_issues')
          .select('*, rep:profiles!field_issues_rep_id_fkey(full_name, email)')
          .order('created_at', { ascending: false })
          .limit(40),
        supabase.from('daily_plans').select('*').order('updated_at', { ascending: false }).limit(40),
        supabase.from('v_rep_target_performance').select('*'),
      ]);

    setVisits((visitRows ?? []) as unknown as MerchantVisitRecord[]);
    setIssues((issueRows ?? []) as unknown as FieldIssueRecord[]);
    setPlans((planRows ?? []) as DailyPlanRecord[]);
    setTargetPerformance((targetRows ?? []) as RepTargetPerformance[]);

    if (typedProfile.role === 'sales_rep') {
      const { data: statusRows } = await supabase
        .from('status_history')
        .select('*')
        .eq('rep_id', typedProfile.id)
        .order('recorded_at', { ascending: false })
        .limit(20);
      setHistory((statusRows ?? []) as StatusHistoryRecord[]);
    } else {
      const [{ data: statusRows }, { data: repRows }] = await Promise.all([
        supabase.from('status_history').select('*').order('recorded_at', { ascending: false }).limit(80),
        supabase.from('v_rep_latest_status').select('*').order('full_name'),
      ]);
      setHistory((statusRows ?? []) as StatusHistoryRecord[]);
      setReps((repRows ?? []) as RepLatestStatus[]);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (loading || !profile) {
    return <div className="py-16 text-center text-sm text-slate-500">Loading field activities...</div>;
  }

  const todayISO = getEthiopiaDateISO();
  const todayPlan = plans.find((p) => p.rep_id === profile.id && p.plan_date === todayISO) ?? null;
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
        <DailyWrapUpPanel
          profile={profile}
          todayPlan={todayPlan}
          history={history}
          visits={visits}
          issues={issues}
          onSaved={loadData}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <RepActivityMonitor
        reps={reps}
        statusLogs={history}
        visits={visits}
        issues={issues}
        plans={plans}
        isBdManager={profile.role === 'bd_manager'}
      />
    </div>
  );
}