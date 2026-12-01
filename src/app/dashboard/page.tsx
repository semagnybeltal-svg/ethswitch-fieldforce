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
  CheckCircle2,
  Target,
  Clock,
  FileSpreadsheet,
  Trophy,
  Video,
  TrendingUp,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatDualEthiopianClock, getEthiopiaDateISO } from '@/lib/geo';
import { QUEUE_SYNCED_EVENT } from '@/lib/offline-queue';
import { useLanguage } from '@/contexts/LanguageContext';
import AttendancePanel from '@/components/AttendancePanel';
import PerformanceCharts from '@/components/PerformanceCharts';
import MissingCheckInRollCall from '@/components/MissingCheckInRollCall';
import FollowUpAlertPanel from '@/components/FollowUpAlertPanel';
import BroadcastAnnouncementsPanel from '@/components/BroadcastAnnouncementsPanel';
import WeeklyLeaderboardPanel from '@/components/WeeklyLeaderboardPanel';
import RepCoachingPanel from '@/components/RepCoachingPanel';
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
  const { t, lang } = useLanguage();
  const isAm = lang === 'am';

  const [profile, setProfile] = useState<Profile | null>(null);
  const [history, setHistory] = useState<StatusHistoryRecord[]>([]);
  const [todayCheckIns, setTodayCheckIns] = useState<StatusHistoryRecord[]>([]);
  const [visits, setVisits] = useState<MerchantVisitRecord[]>([]);
  const [issues, setIssues] = useState<FieldIssueRecord[]>([]);
  const [trendRows, setTrendRows] = useState<DailyTrendPoint[]>([]);
  const [latestStatuses, setLatestStatuses] = useState<RepLatestStatus[]>([]);
  const [targetPerformance, setTargetPerformance] = useState<RepTargetPerformance[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [clock, setClock] = useState(() => formatDualEthiopianClock(new Date()));

  useEffect(() => {
    const timer = setInterval(() => setClock(formatDualEthiopianClock(new Date())), 30000);
    return () => clearInterval(timer);
  }, []);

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
      const todayStart = `${getEthiopiaDateISO()}T00:00:00+03:00`;
      const [{ data: statusView }, { data: todayRows }] = await Promise.all([
        supabase.from('v_rep_latest_status').select('*').order('full_name'),
        supabase
          .from('status_history')
          .select('*')
          .eq('status', 'checked_in')
          .gte('recorded_at', todayStart)
          .limit(300),
      ]);
      setLatestStatuses((statusView ?? []) as RepLatestStatus[]);
      setTodayCheckIns((todayRows ?? []) as StatusHistoryRecord[]);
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

  const activePct =
    latestStatuses.length > 0 ? Math.round((activeToday / latestStatuses.length) * 100) : 0;
  const visitPct =
    totalTargetToday > 0 ? Math.min(100, Math.round((totalVisitsToday / totalTargetToday) * 100)) : 0;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Executive Welcome Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-major via-[#1B243B] to-major p-4 text-white shadow-md sm:p-5">
        <div className="pointer-events-none absolute -top-10 -right-10 h-36 w-36 rounded-full bg-minor/20 blur-2xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-minor-soft">
              <Clock className="h-3.5 w-3.5 text-minor" />
              <span>{clock.ethiopian}</span>
              <span className="text-white/50">·</span>
              <span className="text-white/80">{clock.gregorian}</span>
            </div>
            <h1 className="mt-2 text-lg font-extrabold tracking-tight sm:mt-2.5 sm:text-xl">
              {t('welcomeBack')}, {profile.full_name.split(' ')[0]}
            </h1>
            <p className="mt-0.5 text-xs text-slate-300">
              {profile.role === 'bd_manager'
                ? t('heroBdmSub')
                : profile.role === 'sales_supervisor'
                ? t('heroSupSub')
                : profile.locations
                ? `${t('assignedTerritory')}: ${profile.locations.region_name} — ${profile.locations.name}`
                : t('heroRepFallback')}
            </p>
          </div>

          <div className="hidden flex-wrap items-center gap-2 sm:flex">
            {isManager && (
              <Link
                href="/dashboard/team#exports"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-white/20"
              >
                <FileSpreadsheet className="h-4 w-4 text-minor" /> {t('exportsPdf')}
              </Link>
            )}
            <Link
              href={isManager ? '/dashboard/team' : '/dashboard/activity'}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-minor px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-minor-dark"
            >
              {isManager ? (
                <>
                  <Users className="h-4 w-4" /> {t('manageTeam')}
                </>
              ) : (
                <>
                  <MessageSquarePlus className="h-4 w-4" /> {t('logMerchantVisit')}
                </>
              )}
            </Link>
          </div>
        </div>
      </section>

      {/* Mobile App Horizontal Scrollable Quick-Action Pills */}
      <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3 pb-1 md:hidden">
        {!isManager ? (
          <>
            <a
              href="#attendance"
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full bg-major px-3.5 py-2 text-xs font-bold text-white shadow-xs"
            >
              <Clock className="h-3.5 w-3.5 text-minor" />
              {isAm ? 'ሰዓት ምዝገባ' : 'Check-In'}
            </a>
            <Link
              href="/dashboard/activity"
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full bg-minor px-3.5 py-2 text-xs font-bold text-white shadow-xs"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              {isAm ? 'ጉብኝት መዝግብ' : 'Log Visit'}
            </Link>
            <Link
              href="/dashboard/calls"
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-major/20 bg-white px-3.5 py-2 text-xs font-bold text-major"
            >
              <Video className="h-3.5 w-3.5 text-minor" />
              {isAm ? 'ቪዲዮ ድጋፍ' : 'Video Call'}
            </Link>
            <a
              href="#leaderboard"
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-major/20 bg-white px-3.5 py-2 text-xs font-bold text-major"
            >
              <Trophy className="h-3.5 w-3.5 text-minor" />
              {isAm ? 'ደረጃ' : 'Leaderboard'}
            </a>
            <a
              href="#graphs"
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-major/20 bg-white px-3.5 py-2 text-xs font-bold text-major"
            >
              <TrendingUp className="h-3.5 w-3.5 text-minor" />
              {isAm ? 'ግራፎች' : 'Graphs'}
            </a>
          </>
        ) : (
          <>
            <Link
              href="/dashboard/activity"
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full bg-major px-3.5 py-2 text-xs font-bold text-white shadow-xs"
            >
              <Activity className="h-3.5 w-3.5 text-minor" />
              {isAm ? 'ካርታ እና እንቅስቃሴ' : 'Field Map'}
            </Link>
            <Link
              href="/dashboard/team#exports"
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full bg-minor px-3.5 py-2 text-xs font-bold text-white shadow-xs"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {t('exportsPdf')}
            </Link>
            <Link
              href="/dashboard/calls"
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-major/20 bg-white px-3.5 py-2 text-xs font-bold text-major"
            >
              <Video className="h-3.5 w-3.5 text-minor" />
              {isAm ? 'ቪዲዮ ጥሪ' : 'Calls'}
            </Link>
            <a
              href="#leaderboard"
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-major/20 bg-white px-3.5 py-2 text-xs font-bold text-major"
            >
              <Trophy className="h-3.5 w-3.5 text-minor" />
              {isAm ? 'ደረጃ' : 'Leaderboard'}
            </a>
            <a
              href="#graphs"
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-major/20 bg-white px-3.5 py-2 text-xs font-bold text-major"
            >
              <TrendingUp className="h-3.5 w-3.5 text-minor" />
              {isAm ? 'ግራፎች' : 'Graphs'}
            </a>
            <Link
              href="/dashboard/merchants"
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-major/20 bg-white px-3.5 py-2 text-xs font-bold text-major"
            >
              <Wrench className="h-3.5 w-3.5 text-minor" />
              {isAm ? 'ችግሮች' : 'Issues'}
            </Link>
          </>
        )}
      </div>

      {/* Horizontal Swipeable App KPI Strip on Phones, 4-Column Grid on Desktop */}
      <div className="no-scrollbar -mx-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-1 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 md:pb-0 lg:grid-cols-4">
        <div className="min-w-[162px] shrink-0 snap-start rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm md:min-w-0">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              {isManager ? t('kpiActiveReps') : t('kpiMyVisits')}
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-major-soft text-major">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-extrabold text-major">
            {isManager ? activeToday : totalVisitsToday}
            <span className="ml-1 text-sm font-semibold text-slate-400">
              / {isManager ? latestStatuses.length : totalTargetToday}
            </span>
          </p>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-major"
              style={{ width: `${isManager ? activePct : visitPct}%` }}
            />
          </div>
        </div>

        <div className="min-w-[162px] shrink-0 snap-start rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm md:min-w-0">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              {isManager ? t('kpiTeamVisits') : t('kpiConvinced')}
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-minor-soft text-minor">
              <Target className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-extrabold text-major">
            {isManager ? totalVisitsToday : totalConvincedToday}
            {isManager && (
              <span className="ml-1 text-sm font-semibold text-slate-400">
                / {totalTargetToday}
              </span>
            )}
          </p>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-minor"
              style={{ width: `${isManager ? visitPct : totalConvincedToday > 0 ? 100 : 0}%` }}
            />
          </div>
        </div>

        <div className="min-w-[162px] shrink-0 snap-start rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm md:min-w-0">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              {isManager ? t('kpiConvinced') : t('kpiMonthGoal')}
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-major-soft text-major">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-extrabold text-major">
            {isManager ? totalConvincedToday : profile.monthly_visit_target || 160}
          </p>
          <p className="mt-1.5 text-[11px] font-medium text-slate-400">
            {isManager ? t('agreedToday') : t('monthlyTargetSub')}
          </p>
        </div>

        <div className="min-w-[162px] shrink-0 snap-start rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm md:min-w-0">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              {t('kpiOpenIssues')}
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-minor-soft text-minor">
              <AlertTriangle className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-extrabold text-minor-dark">{issues.length}</p>
          <p className="mt-1.5 text-[11px] font-medium text-slate-400">
            {issues.length === 0 ? t('allClearToday') : t('needsFollowUp')}
          </p>
        </div>
      </div>

      {/* Broadcast Announcements (Manager Composer + Rep Read Receipts) */}
      <BroadcastAnnouncementsPanel profile={profile} monitoredReps={latestStatuses} />

      {/* For Sales Rep: Shared Supervisor Coaching Action Plans */}
      {profile.role === 'sales_rep' && <RepCoachingPanel profile={profile} />}

      {/* For Sales Rep: Today's & Overdue Follow-Up Alerts */}
      {profile.role === 'sales_rep' && (
        <FollowUpAlertPanel visits={visits} onUpdated={loadData} />
      )}

      {/* For Supervisors & BD Manager: 3:15 LT Missing Check-In Roll Call */}
      {isManager && (
        <MissingCheckInRollCall
          latestStatuses={latestStatuses}
          todayCheckInLogs={todayCheckIns}
        />
      )}

      {/* For Sales Rep: Quick 3:00 LT / 11:30 LT Attendance right on Overview */}
      {profile.role === 'sales_rep' && (
        <div id="attendance" className="scroll-mt-20">
          <AttendancePanel profile={profile} recentHistory={history} onEventRecorded={loadData} />
        </div>
      )}

      {/* Weekly Leaderboard & 3:00 LT On-Time Attendance Streaks */}
      <div id="leaderboard" className="scroll-mt-20">
        <WeeklyLeaderboardPanel profile={profile} />
      </div>

      {/* Interactive Sales Performance Progress Graphs */}
      <div id="graphs" className="scroll-mt-20">
        <PerformanceCharts
          trendRows={trendRows}
          targetPerformance={targetPerformance}
          visits={visits}
          role={profile.role}
        />
      </div>

      {/* Manager Attention Strip */}
      {isManager && (issues.length > 0 || lateOrEarlyToday > 0) && (
        <section className="rounded-2xl border border-minor/40 bg-minor-soft/70 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-minor" />
              <div>
                <h3 className="text-sm font-bold text-major">{t('attentionTitle')}</h3>
                <p className="mt-0.5 text-xs text-slate-700">
                  {lateOrEarlyToday > 0 &&
                    `${lateOrEarlyToday} late check-in (after 3:00 LT) or early check-out (before 11:30 LT) · `}
                  {issues.length > 0 && `${issues.length} open field issue(s) waiting for response`}
                </p>
              </div>
            </div>
            <Link
              href="/dashboard/team"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-major px-3.5 py-2 text-xs font-semibold text-white hover:bg-major-dark"
            >
              {t('reviewAttendanceTeam')} <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>
      )}

      {/* Fast Navigation Cards (Desktop & Tablet) */}
      <div className="hidden gap-4 sm:grid sm:grid-cols-2 lg:grid-cols-3">
        <Link
          href="/dashboard/activity"
          className="group rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:border-minor"
        >
          <div className="flex items-center justify-between">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-minor-soft text-minor">
              {isManager ? (
                <Activity className="h-5 w-5" />
              ) : (
                <MessageSquarePlus className="h-5 w-5" />
              )}
            </span>
            <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-1 group-hover:text-minor" />
          </div>
          <h3 className="mt-3 text-sm font-bold text-major">
            {isManager ? t('cardActivityMgrTitle') : t('cardActivityRepTitle')}
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            {isManager ? t('cardActivityMgrDesc') : t('cardActivityRepDesc')}
          </p>
        </Link>

        <Link
          href="/dashboard/merchants"
          className="group rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:border-minor"
        >
          <div className="flex items-center justify-between">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-major-soft text-major">
              <Wrench className="h-5 w-5" />
            </span>
            <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-1 group-hover:text-minor" />
          </div>
          <h3 className="mt-3 text-sm font-bold text-major">{t('cardIssuesTitle')}</h3>
          <p className="mt-1 text-xs text-slate-500">{t('cardIssuesDesc')}</p>
        </Link>

        {isManager && (
          <Link
            href="/dashboard/team#exports"
            className="group rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:border-minor"
          >
            <div className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-minor-soft text-minor">
                <FileSpreadsheet className="h-5 w-5" />
              </span>
              <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-1 group-hover:text-minor" />
            </div>
            <h3 className="mt-3 text-sm font-bold text-major">{t('cardExportsTitle')}</h3>
            <p className="mt-1 text-xs text-slate-500">{t('cardExportsDesc')}</p>
          </Link>
        )}
      </div>
    </div>
  );
}