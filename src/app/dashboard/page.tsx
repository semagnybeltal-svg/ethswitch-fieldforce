'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  AlertTriangle,
  Activity,
  Wrench,
  Users,
  MessageSquarePlus,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { QUEUE_SYNCED_EVENT } from '@/lib/offline-queue';
import AttendancePanel from '@/components/AttendancePanel';
import PerformanceCharts from '@/components/PerformanceCharts';
import type {
  DailyTrendPoint,
  FieldIssueRecord,
  MerchantVisitRecord,
  Profile,
  RepLatestStatus,
  RepTargetPerformance,
  StatusHistoryRecord,
} from '@/types/database';

export default function DashboardOverviewPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [history, setHistory] = useState<StatusHistoryRecord[]>([]);
  const [visits, setVisits] = useState<MerchantVisitRecord[]>([]);
  const [issues, setIssues] = useState<FieldIssueRecord[]>([]);
  const [trendRows, setTrendRows] = useState<DailyTrendPoint[]>([]);
  const [latestStatuses, setLatestStatuses] = useState<RepLatestStatus[]>([]);
  const [targetPerformance, setTargetPerformance] = useState<RepTargetPerformance[]>([]);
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

    const [{ data: visitRows }, { data: issueRows }, { data: targetRows }, { data: trendData }] =
      await Promise.all([
        supabase
          .from('merchant_visits')
          .select('*, rep:profiles!merchant_visits_rep_id_fkey(full_name, email)')
          .order('created_at', { ascending: false })
          .limit(120),
        supabase
          .from('field_issues')
          .select('*, rep:profiles!field_issues_rep_id_fkey(full_name, email)')
          .neq('status', 'resolved')
          .order('created_at', { ascending: false })
          .limit(20),
        supabase.from('v_rep_target_performance').select('*').order('visits_today', { ascending: false }),
        supabase.from('v_daily_activity_trend').select('*'),
      ]);

    setVisits((visitRows ?? []) as unknown as MerchantVisitRecord[]);
    setIssues((issueRows ?? []) as unknown as FieldIssueRecord[]);
    setTargetPerformance((targetRows ?? []) as RepTargetPerformance[]);
    setTrendRows((trendData ?? []) as DailyTrendPoint[]);

    if (typedProfile.role === 'sales_rep') {
      const { data: statusRows } = await supabase
        .from('status_history')
        .select('*')
        .eq('rep_id', typedProfile.id)
        .order('recorded_at', { ascending: false })
        .limit(10);
      setHistory((statusRows ?? []) as StatusHistoryRecord[]);
    } else {
      const { data: statusView } = await supabase
        .from('v_rep_latest_status')
        .select('*')
        .order('full_name');
      setLatestStatuses((statusView ?? []) as RepLatestStatus[]);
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

  if (loading) {
    return <div className="py-16 text-center text-sm text-slate-500">Loading EthSwitch overview...</div>;
  }

  if (loadError || !profile) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-minor bg-minor-soft p-6 text-sm text-minor-dark">
        <p className="font-bold">Could not load workspace</p>
        <p className="mt-1">{loadError ?? 'Unknown profile error.'}</p>
      </div>
    );
  }

  const isManager = profile.role === 'sales_supervisor' || profile.role === 'bd_manager';
  const activeToday = latestStatuses.filter(
    (r) => r.current_status === 'checked_in' || r.current_status === 'in_field'
  ).length;
  const lateOrEarlyToday = latestStatuses.filter(
    (r) => r.last_is_late || r.last_is_early_checkout
  ).length;
  const totalVisitsToday = targetPerformance.reduce((a, r) => a + r.visits_today, 0);
  const totalTargetToday = targetPerformance.reduce((a, r) => a + (r.daily_visit_target || 8), 0);
  const totalConvincedToday = targetPerformance.reduce((a, r) => a + r.convinced_today, 0);

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Top Executive KPI Strip (2x2 on phones, 4x1 on desktop) */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-xl border-l-4 border-major bg-white p-4 shadow-sm sm:p-5">
          <p className="text-[11px] font-semibold uppercase text-slate-500">
            {isManager ? 'Active Reps Today' : 'My Visits Today'}
          </p>
          <p className="mt-1 text-xl font-extrabold text-major sm:text-2xl">
            {isManager
              ? `${activeToday} / ${latestStatuses.length}`
              : `${totalVisitsToday} / ${totalTargetToday}`}
          </p>
        </div>

        <div className="rounded-xl border-l-4 border-major bg-white p-4 shadow-sm sm:p-5">
          <p className="text-[11px] font-semibold uppercase text-slate-500">
            {isManager ? 'Team Visits Today' : 'Convinced Today'}
          </p>
          <p className="mt-1 text-xl font-extrabold text-major sm:text-2xl">
            {isManager ? `${totalVisitsToday} / ${totalTargetToday}` : totalConvincedToday}
          </p>
        </div>

        <div className="rounded-xl border-l-4 border-major bg-white p-4 shadow-sm sm:p-5">
          <p className="text-[11px] font-semibold uppercase text-slate-500">
            {isManager ? 'Convinced Today' : 'Monthly Target'}
          </p>
          <p className="mt-1 text-xl font-extrabold text-major sm:text-2xl">
            {isManager ? totalConvincedToday : `${profile.monthly_visit_target || 160}`}
          </p>
        </div>

        <div className="rounded-xl border-l-4 border-minor bg-white p-4 shadow-sm sm:p-5">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Open Issues</p>
          <p className="mt-1 text-xl font-extrabold text-minor-dark sm:text-2xl">{issues.length}</p>
        </div>
      </div>

      {/* For Sales Rep: Quick 3:00 LT / 11:30 LT Attendance right on Overview */}
      {profile.role === 'sales_rep' && (
        <AttendancePanel profile={profile} recentHistory={history} onEventRecorded={loadData} />
      )}

      {/* Interactive Sales Performance Progress Graphs */}
      <PerformanceCharts
        trendRows={trendRows}
        targetPerformance={targetPerformance}
        visits={visits}
        role={profile.role}
      />

      {/* Manager Attention Strip */}
      {isManager && (issues.length > 0 || lateOrEarlyToday > 0) && (
        <section className="rounded-xl border border-minor/40 bg-minor-soft/40 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-minor" />
              <div>
                <h3 className="text-sm font-bold text-major">Supervisor Attention Required Today</h3>
                <p className="mt-0.5 text-xs text-slate-700">
                  {lateOrEarlyToday > 0 &&
                    `${lateOrEarlyToday} late check-in (after 3:00 LT) or early check-out (before 11:30 LT) · `}
                  {issues.length > 0 && `${issues.length} open field issue(s) waiting for response`}
                </p>
              </div>
            </div>
            <Link
              href="/dashboard/team"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-major px-3.5 py-2 text-xs font-semibold text-white hover:bg-major-dark"
            >
              Review Attendance & Team <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>
      )}

      {/* Fast Navigation Cards */}
      <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        <Link
          href="/dashboard/activity"
          className="group rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-minor"
        >
          <div className="flex items-center justify-between">
            {isManager ? (
              <Activity className="h-5 w-5 text-minor" />
            ) : (
              <MessageSquarePlus className="h-5 w-5 text-minor" />
            )}
            <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-1 group-hover:text-minor" />
          </div>
          <h3 className="mt-3 text-sm font-bold text-major">
            {isManager ? 'Rep Activity Monitor' : 'Log Merchant Visits & Plan'}
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            {isManager
              ? 'Approve or flag check-ins, inspect every merchant visit, map pin, and next-day plan.'
              : 'Submit merchant communication reports, drop client map pins, and save tomorrow’s plan.'}
          </p>
        </Link>

        <Link
          href="/dashboard/merchants"
          className="group rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-minor"
        >
          <div className="flex items-center justify-between">
            <Wrench className="h-5 w-5 text-major" />
            <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-1 group-hover:text-minor" />
          </div>
          <h3 className="mt-3 text-sm font-bold text-major">Field Issues & Escalations</h3>
          <p className="mt-1 text-xs text-slate-500">
            Report urgent blockers from the field or respond and resolve open escalations.
          </p>
        </Link>

        {isManager && (
          <Link
            href="/dashboard/team"
            className="group rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-minor"
          >
            <div className="flex items-center justify-between">
              <Users className="h-5 w-5 text-minor" />
              <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-1 group-hover:text-minor" />
            </div>
            <h3 className="mt-3 text-sm font-bold text-major">
              {profile.role === 'bd_manager' ? 'Team Control & Email Accounts' : 'Attendance Control & Team'}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {profile.role === 'bd_manager'
                ? 'Add sales reps by email, assign supervisors & 57 zones, and control attendance & targets.'
                : 'Control your team’s 3:00 LT / 11:30 LT check-in and check-out logs and track targets.'}
            </p>
          </Link>
        )}
      </div>
    </div>
  );
}