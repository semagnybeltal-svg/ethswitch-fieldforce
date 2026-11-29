'use client';

import { useMemo, useState } from 'react';
import { BarChart3, TrendingUp, PieChart } from 'lucide-react';
import { getEthiopiaDateISO } from '@/lib/geo';
import type {
  DailyTrendPoint,
  MerchantVisitRecord,
  RepTargetPerformance,
  UserRole,
} from '@/types/database';

type PeriodKey = 'daily' | 'weekly' | 'monthly';
type RangeDays = 7 | 14;

function getLastNEthiopiaDays(count: number): string[] {
  const days: string[] = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    days.push(getEthiopiaDateISO(d));
  }
  return days;
}

export default function PerformanceCharts({
  trendRows,
  targetPerformance,
  visits,
  role,
}: {
  trendRows: DailyTrendPoint[];
  targetPerformance: RepTargetPerformance[];
  visits: MerchantVisitRecord[];
  role: UserRole;
}) {
  const [period, setPeriod] = useState<PeriodKey>('daily');
  const [rangeDays, setRangeDays] = useState<RangeDays>(7);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const dailySeries = useMemo(() => {
    const days = getLastNEthiopiaDays(rangeDays);
    const map = new Map<string, { pitches: number; convinced: number }>();
    days.forEach((d) => map.set(d, { pitches: 0, convinced: 0 }));

    trendRows.forEach((row) => {
      const bucket = map.get(row.day_date);
      if (bucket) {
        bucket.pitches += row.total_pitches;
        bucket.convinced += row.convinced_count;
      }
    });

    return days.map((date) => ({
      date,
      label: date.slice(5),
      ...(map.get(date) ?? { pitches: 0, convinced: 0 }),
    }));
  }, [trendRows, rangeDays]);

  const maxDailyVal = Math.max(4, ...dailySeries.map((d) => d.pitches));
  const activeDay =
    dailySeries.find((d) => d.date === selectedDay) ?? dailySeries[dailySeries.length - 1];

  const outcomeSteps = useMemo(() => {
    const total = visits.length;
    const convinced = visits.filter((v) => v.outcome === 'convinced').length;
    const followUp = visits.filter((v) => v.outcome === 'follow_up').length;
    const notInterested = visits.filter((v) => v.outcome === 'not_interested').length;
    const inZone = visits.filter((v) => v.within_geofence === true).length;

    const base = Math.max(1, total);
    return [
      { label: 'Total Merchant Visits', count: total, pct: total > 0 ? 100 : 0, color: 'bg-major' },
      { label: 'Convinced Merchants', count: convinced, pct: Math.round((convinced / base) * 100), color: 'bg-major' },
      { label: 'Interested — Follow-Up', count: followUp, pct: Math.round((followUp / base) * 100), color: 'bg-minor' },
      { label: 'Not Interested Yet', count: notInterested, pct: Math.round((notInterested / base) * 100), color: 'bg-slate-400' },
      { label: 'Verified In-Zone Visits', count: inZone, pct: Math.round((inZone / base) * 100), color: 'bg-major' },
    ];
  }, [visits]);

  const repBars = useMemo(() => {
    return targetPerformance.map((r) => {
      const done =
        period === 'daily'
          ? r.visits_today
          : period === 'weekly'
          ? r.visits_week
          : r.visits_month;
      const target =
        period === 'daily'
          ? r.daily_visit_target || 8
          : period === 'weekly'
          ? r.weekly_visit_target || 40
          : r.monthly_visit_target || 160;
      const pct = target > 0 ? Math.min(100, Math.round((done / target) * 100)) : 0;
      return {
        id: r.rep_id,
        name: r.full_name,
        region: r.region_name ?? 'Unassigned',
        done,
        target,
        pct,
      };
    });
  }, [targetPerformance, period]);

  const chartWidth = rangeDays === 7 ? 380 : 640;
  const chartHeight = 180;
  const padX = 24;
  const padY = 18;
  const innerW = chartWidth - padX * 2;
  const innerH = chartHeight - padY * 2;
  const stepX = innerW / dailySeries.length;

  const linePoints = dailySeries
    .map((d, i) => {
      const x = padX + i * stepX + stepX / 2;
      const y = padY + innerH - (d.convinced / maxDailyVal) * innerH;
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <div className="grid min-w-0 gap-5 lg:grid-cols-2">
      {/* Graph 1: Sales Activity & Conversion Trend */}
      <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5 lg:col-span-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="flex items-center gap-2 text-base font-bold text-major">
              <TrendingUp className="h-5 w-5 shrink-0 text-minor" />
              <span>
                {role === 'sales_rep'
                  ? 'My Sales Progress Graph'
                  : 'Sales Performance Progress'}
              </span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Navy bars = Visits · Orange line = Convinced. Tap any day to inspect.
            </p>
          </div>

          <div className="inline-flex shrink-0 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
            {([7, 14] as RangeDays[]).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setRangeDays(n)}
                className={`rounded-md px-2.5 py-1 transition ${
                  rangeDays === n ? 'bg-major text-white' : 'text-slate-600 hover:text-major'
                }`}
              >
                {n}D
              </button>
            ))}
          </div>
        </div>

        {activeDay && (
          <div className="mt-3 inline-flex flex-wrap items-center gap-3 rounded-xl border border-major/15 bg-major-soft/70 px-3 py-1.5 text-xs">
            <span className="font-bold text-major">{activeDay.date}</span>
            <span className="text-major">
              Visits: <strong>{activeDay.pitches}</strong>
            </span>
            <span className="text-minor-dark">
              Convinced: <strong>{activeDay.convinced}</strong>
            </span>
          </div>
        )}

        <div className="mt-3 w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${chartWidth} ${chartHeight + 24}`}
            className={rangeDays === 7 ? 'h-48 w-full' : 'h-52 w-full min-w-[500px]'}
            role="img"
            aria-label="Sales Performance Graph"
          >
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = padY + innerH - ratio * innerH;
              const val = Math.round(maxDailyVal * ratio);
              return (
                <g key={ratio}>
                  <line
                    x1={padX}
                    y1={y}
                    x2={chartWidth - padX}
                    y2={y}
                    stroke="#E2E8F0"
                    strokeDasharray="3 3"
                  />
                  <text x={2} y={y + 4} fontSize="10" fill="#64748B">
                    {val}
                  </text>
                </g>
              );
            })}

            {dailySeries.map((d, i) => {
              const barW = Math.min(26, Math.max(12, stepX * 0.5));
              const barH = (d.pitches / maxDailyVal) * innerH;
              const x = padX + i * stepX + (stepX - barW) / 2;
              const y = padY + innerH - barH;
              const isSelected = activeDay?.date === d.date;

              return (
                <g
                  key={d.date}
                  onMouseEnter={() => setSelectedDay(d.date)}
                  onClick={() => setSelectedDay(d.date)}
                  className="cursor-pointer"
                >
                  <rect
                    x={x}
                    y={y}
                    width={barW}
                    height={Math.max(3, barH)}
                    rx={5}
                    fill={isSelected ? '#131826' : '#131826B8'}
                  />
                  {d.pitches > 0 && (
                    <text
                      x={x + barW / 2}
                      y={Math.max(12, y - 4)}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="700"
                      fill="#131826"
                    >
                      {d.pitches}
                    </text>
                  )}
                  <text
                    x={x + barW / 2}
                    y={chartHeight + 12}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight={isSelected ? '700' : '500'}
                    fill={isSelected ? '#E87722' : '#64748B'}
                  >
                    {d.label}
                  </text>
                </g>
              );
            })}

            <polyline
              fill="none"
              stroke="#E87722"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={linePoints}
            />

            {dailySeries.map((d, i) => {
              const x = padX + i * stepX + stepX / 2;
              const y = padY + innerH - (d.convinced / maxDailyVal) * innerH;
              return (
                <circle
                  key={`dot-${d.date}`}
                  cx={x}
                  cy={y}
                  r={activeDay?.date === d.date ? 5.5 : 4}
                  fill="#FFFFFF"
                  stroke="#E87722"
                  strokeWidth="2.5"
                  onMouseEnter={() => setSelectedDay(d.date)}
                  onClick={() => setSelectedDay(d.date)}
                  className="cursor-pointer"
                />
              );
            })}
          </svg>
        </div>
      </section>

      {/* Graph 2: Merchant Persuasion Outcomes */}
      <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-4">
          <h2 className="flex items-center gap-2 text-base font-bold text-major">
            <PieChart className="h-4 w-4 shrink-0 text-minor" /> Merchant Persuasion Breakdown
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Communication outcomes and verified territory visits.
          </p>
        </div>

        <div className="space-y-3">
          {outcomeSteps.map((step) => (
            <div key={step.label}>
              <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                <span className="truncate text-major">{step.label}</span>
                <span className="shrink-0 text-slate-600">
                  <strong className="text-major">{step.count}</strong> ({step.pct}%)
                </span>
              </div>
              <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full transition-all ${step.color}`}
                  style={{ width: `${Math.max(step.count > 0 ? 5 : 0, step.pct)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Graph 3: Sales Target Achievement Progress Graph */}
      <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-major">
              <BarChart3 className="h-4 w-4 shrink-0 text-minor" />
              {role === 'sales_rep' ? 'My Target Progress' : 'Target Achievement by Rep'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Navy = On Track (70%+) · Orange = Needs Coaching.
            </p>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
            {(['daily', 'weekly', 'monthly'] as PeriodKey[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setPeriod(tab)}
                className={`rounded-md px-2.5 py-1 capitalize transition ${
                  period === tab ? 'bg-major text-white' : 'text-slate-600 hover:text-major'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {repBars.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">No performance data yet.</p>
        ) : (
          <div className="space-y-3.5">
            {repBars.slice(0, 8).map((bar) => (
              <div key={bar.id}>
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <div className="min-w-0 truncate">
                    <span className="font-bold text-major">{bar.name}</span>
                    <span className="ml-1.5 text-[11px] text-slate-400">({bar.region})</span>
                  </div>
                  <span className="shrink-0 font-semibold text-major">
                    {bar.done} / {bar.target}{' '}
                    <span className={bar.pct >= 70 ? 'text-major' : 'text-minor-dark'}>
                      ({bar.pct}%)
                    </span>
                  </span>
                </div>
                <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all ${
                      bar.pct >= 70 ? 'bg-major' : 'bg-minor'
                    }`}
                    style={{ width: `${Math.max(bar.done > 0 ? 5 : 0, bar.pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}