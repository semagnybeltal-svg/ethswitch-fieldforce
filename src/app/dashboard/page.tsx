'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  AlertTriangle,
  Activity,
  QrCode,
  Users,
  MessageSquarePlus,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import OfflineSyncBanner from '@/components/OfflineSyncBanner';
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
  const lateToday = latestStatuses.filter((r) => r.last_is_late).length;
  const totalPitchesToday = targetPerformance.reduce((a, r) => a + r.visits_today, 0);
  const totalTargetToday = targetPerformance.reduce((a, r) => a + (r.daily_visit_target || 8), 0);
  const totalDemosMonth = targetPerformance.reduce((a, r) => a + r.demos_month, 0);
  const totalBankSlaOver5d = targetPerformance.reduce((a, r) => a + r.pending_over_5d_count, 0);

  return (
    <div className="space-y-6">
      <OfflineSyncBanner onSynced={loadData} />

      {/* Top Executive KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border-l-4 border-major bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">
            {isManager ? 'Active PASAs Today' : 'My Pitches Today'}
          </p>
          <p className="mt-1 text-2xl font-extrabold text-major">
            {isManager
              ? `${activeToday} / ${latestStatuses.length}`
              : `${totalPitchesToday} / ${totalTargetToday}`}
          </p>
        </div>

        <div className="rounded-xl border-l-4 border-major bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">
            {isManager ? 'Team Pitches Today' : 'My ETB 1 Demos (Month)'}
          </p>
          <p className="mt-1 text-2xl font-extrabold text-major">
            {isManager ? `${totalPitchesToday} / ${totalTargetToday}` : totalDemosMonth}
          </p>
        </div>

        <div className="rounded-xl border-l-4 border-minor bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">
            {isManager ? 'ETB 1 Demos (Month)' : 'Bank SLA Over 5 Days'}
          </p>
          <p className="mt-1 text-2xl font-extrabold text-minor-dark">
            {isManager ? totalDemosMonth : totalBankSlaOver5d}
          </p>
        </div>

        <div className="rounded-xl border-l-4 border-minor bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">Open Field Issues</p>
          <p className="mt-1 text-2xl font-extrabold text-minor-dark">{issues.length}</p>
        </div>
      </div>

      {/* For Sales Rep: Quick Daily Attendance right on Overview */}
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

      {/* Manager Attention Strip (Only Relevant Alerts — Full Details on Next Pages) */}
      {isManager && (issues.length > 0 || lateToday > 0 || totalBankSlaOver5d > 0) && (
        <section className="rounded-xl border border-minor/40 bg-minor-soft/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-minor" />
              <div>
                <h3 className="text-sm font-bold text-major">Attention Required Today</h3>
                <p className="mt-0.5 text-xs text-slate-700">
                  {lateToday > 0 && `${lateToday} late check-in(s) · `}
                  {totalBankSlaOver5d > 0 && `${totalBankSlaOver5d} referral(s) pending bank > 5 days · `}
                  {issues.length > 0 && `${issues.length} open field issue(s) waiting for response`}
                </p>
              </div>
            </div>
            <Link
              href="/dashboard/activity"
              className="inline-flex items-center gap-1.5 rounded-lg bg-major px-3.5 py-2 text-xs font-semibold text-white hover:bg-major-dark"
            >
              Inspect Rep Activities <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>
      )}

      {/* Fast Navigation Cards to Next Pages */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
            {isManager ? 'Rep Activity Monitor' : 'Log Pitch & Telegram Report'}
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            {isManager
              ? 'Review every individual sales rep check-in, pitch, map pin, and next-day plan.'
              : 'Submit EthQR pitches, drop client locations, manage follow-ups, and copy Telegram wrap-up.'}
          </p>
        </Link>

        <Link
          href="/dashboard/merchants"
          className="group rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-minor"
        >
          <div className="flex items-center justify-between">
            <QrCode className="h-5 w-5 text-major" />
            <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-1 group-hover:text-minor" />
          </div>
          <h3 className="mt-3 text-sm font-bold text-major">EthQR Pipeline & Field Issues</h3>
          <p className="mt-1 text-xs text-slate-500">
            Manage QR registrations, scan merchant codes, and report or resolve field escalations.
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
              {profile.role === 'bd_manager' ? 'Team Control & Email Accounts' : 'My Supervised Team'}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {profile.role === 'bd_manager'
                ? 'Add sales reps by email, assign supervisors & 57 zones, and adjust targets.'
                : 'Track your team targets, attendance windows, and Telegram summaries.'}
            </p>
          </Link>
        )}
      </div>
    </div>
  );
}