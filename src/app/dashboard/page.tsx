'use client';

import { useEffect, useState, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { getEthiopiaDateISO } from '@/lib/geo';
import OfflineSyncBanner from '@/components/OfflineSyncBanner';
import AttendancePanel from '@/components/AttendancePanel';
import VisitReportPanel from '@/components/VisitReportPanel';
import DailyWrapUpPanel from '@/components/DailyWrapUpPanel';
import FieldIssuePanel from '@/components/FieldIssuePanel';
import MerchantWorkspace from '@/components/MerchantWorkspace';
import TeamMonitorPanel from '@/components/TeamMonitorPanel';
import type {
  DailyPlanRecord,
  FieldIssueRecord,
  LocationRecord,
  MerchantRecord,
  MerchantVisitRecord,
  Profile,
  RepLatestStatus,
  RepPerformance,
  RepTargetPerformance,
  StatusHistoryRecord,
} from '@/types/database';

export default function DashboardPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [history, setHistory] = useState<StatusHistoryRecord[]>([]);
  const [visits, setVisits] = useState<MerchantVisitRecord[]>([]);
  const [issues, setIssues] = useState<FieldIssueRecord[]>([]);
  const [todayPlan, setTodayPlan] = useState<DailyPlanRecord | null>(null);
  const [merchants, setMerchants] = useState<MerchantRecord[]>([]);
  const [latestStatuses, setLatestStatuses] = useState<RepLatestStatus[]>([]);
  const [targetPerformance, setTargetPerformance] = useState<RepTargetPerformance[]>([]);
  const [performance, setPerformance] = useState<RepPerformance[]>([]);
  const [locations, setLocations] = useState<LocationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoadError(null);
    const supabase = createClient();
    const {
      data: { user },
      error: userErr,
    } = await supabase.auth.getUser();

    if (userErr || !user) {
      setLoadError(userErr?.message ?? 'Session expired. Please sign out and sign in again.');
      setLoading(false);
      return;
    }

    const { data: prof, error: profErr } = await supabase
      .from('profiles')
      .select('*, locations(*)')
      .eq('id', user.id)
      .single();

    if (profErr || !prof) {
      setLoadError(profErr?.message ?? 'Profile record not found in public.profiles.');
      setLoading(false);
      return;
    }

    const typedProfile = prof as unknown as Profile;
    setProfile(typedProfile);

    const [{ data: merchantRows }, { data: visitRows }, { data: issueRows }, { data: targetRows }] =
      await Promise.all([
        supabase
          .from('merchants')
          .select('*, initiator:profiles!merchants_initiated_by_fkey(full_name, email)')
          .order('created_at', { ascending: false }),
        supabase
          .from('merchant_visits')
          .select('*, rep:profiles!merchant_visits_rep_id_fkey(full_name, email)')
          .order('created_at', { ascending: false })
          .limit(60),
        supabase
          .from('field_issues')
          .select('*, rep:profiles!field_issues_rep_id_fkey(full_name, email)')
          .order('created_at', { ascending: false })
          .limit(30),
        supabase.from('v_rep_target_performance').select('*').order('visits_today', { ascending: false }),
      ]);

    setMerchants((merchantRows ?? []) as unknown as MerchantRecord[]);
    setVisits((visitRows ?? []) as unknown as MerchantVisitRecord[]);
    setIssues((issueRows ?? []) as unknown as FieldIssueRecord[]);
    setTargetPerformance((targetRows ?? []) as RepTargetPerformance[]);

    if (typedProfile.role === 'sales_rep') {
      const todayISO = getEthiopiaDateISO();
      const [{ data: statusRows }, { data: planRow }] = await Promise.all([
        supabase
          .from('status_history')
          .select('*')
          .eq('rep_id', typedProfile.id)
          .order('recorded_at', { ascending: false })
          .limit(15),
        supabase
          .from('daily_plans')
          .select('*')
          .eq('rep_id', typedProfile.id)
          .eq('plan_date', todayISO)
          .maybeSingle(),
      ]);
      setHistory((statusRows ?? []) as StatusHistoryRecord[]);
      setTodayPlan((planRow ?? null) as DailyPlanRecord | null);
    } else {
      const [{ data: statusView }, { data: perfView }, { data: locationRows }] = await Promise.all([
        supabase.from('v_rep_latest_status').select('*').order('full_name'),
        supabase.from('v_rep_performance').select('*').order('approved_count', { ascending: false }),
        supabase.from('locations').select('*').eq('is_active', true).order('region_name').order('name'),
      ]);
      setLatestStatuses((statusView ?? []) as RepLatestStatus[]);
      setPerformance((perfView ?? []) as RepPerformance[]);
      setLocations((locationRows ?? []) as LocationRecord[]);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (loading) {
    return <div className="py-16 text-center text-sm text-slate-500">Loading EthSwitch workspace...</div>;
  }

  if (loadError || !profile) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-minor bg-minor-soft p-6 text-sm text-minor-dark">
        <p className="font-bold">Could not load workspace</p>
        <p className="mt-1">{loadError ?? 'Unknown profile error.'}</p>
      </div>
    );
  }

  const ownTargetPerf = targetPerformance.find((r) => r.rep_id === profile.id) ?? null;

  return (
    <div className="space-y-6">
      <OfflineSyncBanner onSynced={loadData} />

      {profile.role === 'sales_rep' && (
        <>
          <AttendancePanel profile={profile} recentHistory={history} onEventRecorded={loadData} />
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
          <FieldIssuePanel profile={profile} issues={issues} onUpdated={loadData} />
          <MerchantWorkspace profile={profile} merchants={merchants} onUpdated={loadData} />
        </>
      )}

      {profile.role === 'sales_supervisor' && (
        <>
          <TeamMonitorPanel
            title="Supervised Team"
            latestStatuses={latestStatuses}
            targetPerformance={targetPerformance}
            recentVisits={visits}
            performance={performance}
          />
          <FieldIssuePanel profile={profile} issues={issues} onUpdated={loadData} />
          <MerchantWorkspace profile={profile} merchants={merchants} onUpdated={loadData} />
        </>
      )}

      {profile.role === 'bd_manager' && (
        <>
          <TeamMonitorPanel
            title="All EthSwitch Zones & PASAs"
            latestStatuses={latestStatuses}
            targetPerformance={targetPerformance}
            recentVisits={visits}
            performance={performance}
            locations={locations}
            canAssignZone={true}
            onUpdated={loadData}
          />
          <FieldIssuePanel profile={profile} issues={issues} onUpdated={loadData} />
          <MerchantWorkspace profile={profile} merchants={merchants} onUpdated={loadData} />
        </>
      )}
    </div>
  );
}