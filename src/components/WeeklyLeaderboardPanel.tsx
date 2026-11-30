'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Trophy, Flame, Award, Medal, RefreshCw } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useLanguage } from '@/contexts/LanguageContext';
import type { LeaderboardEntry, Profile } from '@/types/database';

type ScopeFilter = 'all' | 'my_team' | 'addis' | 'regional';
type SortMetric = 'score' | 'convinced' | 'target' | 'streak';

export default function WeeklyLeaderboardPanel({ profile }: { profile: Profile }) {
  const { lang } = useLanguage();
  const isAm = lang === 'am';

  const [rows, setRows] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [scope, setScope] = useState<ScopeFilter>(
    profile.role === 'sales_supervisor' ? 'my_team' : 'all'
  );
  const [sortBy, setSortBy] = useState<SortMetric>('score');

  const loadLeaderboard = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    const supabase = createClient();
    const { data, error } = await supabase.rpc('get_weekly_leaderboard');
    if (!error && Array.isArray(data)) {
      setRows(data as LeaderboardEntry[]);
    }
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void loadLeaderboard(false);
  }, [loadLeaderboard]);

  const filtered = useMemo(() => {
    const base = rows.filter((r) => {
      if (scope === 'my_team') return r.supervisor_id === profile.id;
      if (scope === 'addis') return r.region_name === 'Addis Ababa';
      if (scope === 'regional') return r.region_name !== 'Addis Ababa';
      return true;
    });

    return [...base].sort((a, b) => {
      if (sortBy === 'convinced') {
        return b.convinced_week - a.convinced_week || b.conversion_rate - a.conversion_rate;
      }
      if (sortBy === 'target') {
        return b.target_pct - a.target_pct || b.visits_week - a.visits_week;
      }
      if (sortBy === 'streak') {
        return b.on_time_streak - a.on_time_streak || b.on_time_week_days - a.on_time_week_days;
      }
      return b.leaderboard_score - a.leaderboard_score || b.convinced_week - a.convinced_week;
    });
  }, [rows, scope, sortBy, profile.id]);

  // Addis Ababa vs Regional comparison summary
  const regionComparison = useMemo(() => {
    const addis = rows.filter((r) => r.region_name === 'Addis Ababa');
    const regional = rows.filter((r) => r.region_name !== 'Addis Ababa');

    const summarize = (list: LeaderboardEntry[]) => {
      const visits = list.reduce((acc, r) => acc + r.visits_week, 0);
      const convinced = list.reduce((acc, r) => acc + r.convinced_week, 0);
      const avgStreak =
        list.length > 0
          ? (list.reduce((acc, r) => acc + r.on_time_streak, 0) / list.length).toFixed(1)
          : '0.0';
      return { reps: list.length, visits, convinced, avgStreak };
    };

    return {
      addis: summarize(addis),
      regional: summarize(regional),
    };
  }, [rows]);

  const myRow =
    profile.role === 'sales_rep' ? rows.find((r) => r.rep_id === profile.id) ?? null : null;
  const myRank = myRow ? rows.findIndex((r) => r.rep_id === profile.id) + 1 : null;

  if (loading) {
    return (
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 text-center text-xs text-slate-500 shadow-sm">
        {isAm ? 'ሳምንታዊ ደረጃ በመጫን ላይ...' : 'Loading weekly leaderboard & 3:00 LT streaks...'}
      </section>
    );
  }

  if (rows.length === 0) return null;

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-minor-soft text-minor">
            <Trophy className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-extrabold text-major sm:text-lg">
              {isAm
                ? 'ሳምንታዊ የአፈጻጸም ደረጃ እና የ3:00 ኢት ሰዓት አክባሪነት'
                : 'Weekly Leaderboard & 3:00 LT On-Time Streaks'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {isAm
                ? 'ባለፉት 7 ቀናት የተስማሙ ነጋዴዎች፣ የጉብኝት ግብ እና ተከታታይ የ3:00 ኢት ሰዓት አክባሪነት።'
                : 'Rolling 7-day conversions, target progress, and consecutive on-time 3:00 LT check-in streaks.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={refreshing}
          onClick={() => void loadLeaderboard(true)}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-major/25 bg-major-soft/60 px-3 py-1.5 text-xs font-bold text-major hover:bg-major hover:text-white disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          {isAm ? 'አድስ' : 'Refresh'}
        </button>
      </div>

      {/* Personal 3:00 LT Streak Banner for Sales Reps */}
      {myRow && myRank && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-minor/40 bg-major p-4 text-white">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-minor text-white">
              <Flame className="h-6 w-6" />
            </span>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-minor-soft">
                {isAm ? 'የእርስዎ ሳምንታዊ ደረጃ' : 'Your Current Standing'}
              </p>
              <p className="text-base font-extrabold">
                #{myRank} {isAm ? 'ከ' : 'of'} {rows.length} · {myRow.on_time_streak}{' '}
                {isAm ? 'ቀን ተከታታይ 3:00 ኢት ሰዓት አክባሪ' : 'Day On-Time Streak (3:00 LT)'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="rounded-lg bg-white/10 px-3 py-1.5">
              {myRow.visits_week} / {myRow.weekly_visit_target} {isAm ? 'ጉብኝት' : 'Visits'}
            </span>
            <span className="rounded-lg bg-minor px-3 py-1.5">
              {myRow.convinced_week} {isAm ? 'የተስማሙ' : 'Convinced'} ({myRow.conversion_rate}%)
            </span>
          </div>
        </div>
      )}

      {/* Filters & Sort Controls */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
          {(
            [
              { id: 'all', label: isAm ? 'ሁሉም' : 'All EthSwitch', show: true },
              {
                id: 'my_team',
                label: isAm ? 'የእኔ ቡድን' : 'My Team',
                show: profile.role === 'sales_supervisor',
              },
              { id: 'addis', label: isAm ? 'አዲስ አበባ' : 'Addis Ababa', show: true },
              { id: 'regional', label: isAm ? 'ክልሎች' : 'Regions', show: true },
            ] as { id: ScopeFilter; label: string; show: boolean }[]
          )
            .filter((item) => item.show)
            .map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScope(tab.id)}
                className={`min-h-[34px] rounded-lg px-3 py-1 transition ${
                  scope === tab.id ? 'bg-major text-white' : 'text-slate-600 hover:text-major'
                }`}
              >
                {tab.label}
              </button>
            ))}
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-minor/30 bg-minor-soft/40 p-1 text-xs font-semibold">
          {(
            [
              { id: 'score', label: isAm ? 'ጠቅላላ ነጥብ' : 'Overall' },
              { id: 'convinced', label: isAm ? 'የተስማሙ' : 'Convinced' },
              { id: 'target', label: isAm ? 'ግብ %' : 'Target %' },
              { id: 'streak', label: isAm ? '3:00 ኢት ቅደም ተከተል' : '3:00 LT Streak' },
            ] as { id: SortMetric; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSortBy(tab.id)}
              className={`min-h-[34px] rounded-lg px-2.5 py-1 transition ${
                sortBy === tab.id ? 'bg-minor text-white' : 'text-minor-dark hover:bg-white/70'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Regional Standings Strip */}
      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs">
          <div>
            <p className="font-bold text-major">Addis Ababa ({regionComparison.addis.reps} reps)</p>
            <p className="text-[11px] text-slate-500">
              Avg 3:00 LT Streak: <strong className="text-minor-dark">{regionComparison.addis.avgStreak}d</strong>
            </p>
          </div>
          <div className="text-right">
            <p className="font-extrabold text-major">{regionComparison.addis.convinced} Convinced</p>
            <p className="text-[11px] text-slate-500">{regionComparison.addis.visits} weekly visits</p>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs">
          <div>
            <p className="font-bold text-major">Regional Hubs ({regionComparison.regional.reps} reps)</p>
            <p className="text-[11px] text-slate-500">
              Avg 3:00 LT Streak:{' '}
              <strong className="text-minor-dark">{regionComparison.regional.avgStreak}d</strong>
            </p>
          </div>
          <div className="text-right">
            <p className="font-extrabold text-major">
              {regionComparison.regional.convinced} Convinced
            </p>
            <p className="text-[11px] text-slate-500">{regionComparison.regional.visits} weekly visits</p>
          </div>
        </div>
      </div>

      {/* Ranked Leaderboard List */}
      {filtered.length === 0 ? (
        <p className="mt-4 rounded-xl bg-slate-50 py-6 text-center text-xs text-slate-500">
          No representatives found in this filter.
        </p>
      ) : (
        <div className="mt-4 space-y-2.5">
          {filtered.slice(0, 12).map((rep, idx) => {
            const rank = idx + 1;
            const isSelf = rep.rep_id === profile.id;
            const isTop3 = rank <= 3;

            const badges: { label: string; tone: 'major' | 'minor' }[] = [];
            if (rep.on_time_streak >= 5) {
              badges.push({ label: 'Iron Punctuality (5d+)', tone: 'major' });
            } else if (rep.on_time_streak >= 3) {
              badges.push({ label: '3:00 LT Streak', tone: 'minor' });
            }
            if (rep.convinced_week >= 3 && rep.conversion_rate >= 50) {
              badges.push({ label: 'Top Closer', tone: 'major' });
            }
            if (rep.target_pct >= 100) {
              badges.push({ label: 'Target Hit', tone: 'minor' });
            }

            return (
              <div
                key={rep.rep_id}
                className={`rounded-xl border p-3.5 transition ${
                  isSelf
                    ? 'border-2 border-minor bg-minor-soft/35'
                    : isTop3
                    ? 'border-major/25 bg-major-soft/30'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {/* Rank & Rep Identity */}
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold ${
                        rank === 1
                          ? 'bg-minor text-white shadow-xs'
                          : rank === 2
                          ? 'bg-major text-white'
                          : rank === 3
                          ? 'bg-major-soft text-major border border-major/30'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {rank <= 3 ? <Medal className="h-4 w-4" /> : `#${rank}`}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-extrabold text-major">
                          {rank}. {rep.full_name}
                        </span>
                        {isSelf && (
                          <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold text-white">
                            You
                          </span>
                        )}
                        {badges.map((b) => (
                          <span
                            key={b.label}
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              b.tone === 'major'
                                ? 'bg-major text-white'
                                : 'bg-minor-soft text-minor-dark'
                            }`}
                          >
                            <Award className="h-3 w-3" /> {b.label}
                          </span>
                        ))}
                      </div>
                      <p className="truncate text-[11px] text-slate-500">
                        {rep.region_name}
                        {rep.location_name !== 'Unassigned' ? ` — ${rep.location_name}` : ''}
                      </p>
                    </div>
                  </div>

                  {/* Metrics Strip */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <div className="rounded-lg bg-white px-2.5 py-1.5 text-center border border-slate-200">
                      <p className="text-[10px] font-bold uppercase text-slate-400">3:00 LT Streak</p>
                      <p className="flex items-center justify-center gap-1 font-extrabold text-minor-dark">
                        <Flame className="h-3.5 w-3.5 text-minor" />
                        {rep.on_time_streak}d
                      </p>
                    </div>

                    <div className="rounded-lg bg-white px-2.5 py-1.5 text-center border border-slate-200">
                      <p className="text-[10px] font-bold uppercase text-slate-400">Convinced</p>
                      <p className="font-extrabold text-major">
                        {rep.convinced_week}{' '}
                        <span className="text-[10px] font-semibold text-slate-400">
                          ({rep.conversion_rate}%)
                        </span>
                      </p>
                    </div>

                    <div className="rounded-lg bg-white px-2.5 py-1.5 text-center border border-slate-200">
                      <p className="text-[10px] font-bold uppercase text-slate-400">Weekly Target</p>
                      <p className="font-extrabold text-major">
                        {rep.visits_week}/{rep.weekly_visit_target}{' '}
                        <span
                          className={`text-[10px] ${
                            rep.target_pct >= 70 ? 'text-major' : 'text-minor-dark'
                          }`}
                        >
                          ({rep.target_pct}%)
                        </span>
                      </p>
                    </div>

                    <div className="rounded-lg bg-major px-2.5 py-1.5 text-center text-white">
                      <p className="text-[10px] font-bold uppercase text-slate-300">Score</p>
                      <p className="font-extrabold">{rep.leaderboard_score}</p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}