'use client';

import { useMemo, useState } from 'react';
import { BarChart3, TrendingUp, Filter } from 'lucide-react';
import { getEthiopiaDateISO } from '@/lib/geo';
import type {
  DailyTrendPoint,
  MerchantVisitRecord,
  RepTargetPerformance,
  UserRole,
} from '@/types/database';

type PeriodKey = 'daily' | 'weekly' | 'monthly';

function getLast14EthiopiaDays(): string[] {
  const days: string[] = [];
  const now = new Date();
  for (let i = 13; i >= 0; i--) {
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
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  // 1. Aggregate 14-Day Trend Data
  const dailySeries = useMemo(() => {
    const days = getLast14EthiopiaDays();
    const map = new Map<string, { pitches: number; convinced: number; demos: number }>();
    days.forEach((d) => map.set(d, { pitches: 0, convinced: 0, demos: 0 }));

    trendRows.forEach((row) => {
      const bucket = map.get(row.day_date);
      if (bucket) {
        bucket.pitches += row.total_pitches;
        bucket.convinced += row.convinced_count;
        bucket.demos += row.demos_count;
      }
    });

    return days.map((date) => ({
      date,
      label: date.slice(5),
      ...(map.get(date) ?? { pitches: 0, convinced: 0, demos: 0 }),
    }));
  }, [trendRows]);

  const maxDailyVal = Math.max(4, ...dailySeries.map((d) => d.pitches));
  const activeDay =
    dailySeries.find((d) => d.date === selectedDay) ?? dailySeries[dailySeries.length - 1];

  // 2. EthQR Activation Funnel Data
  const funnelSteps = useMemo(() => {
    const total = visits.length;
    const demos = visits.filter((v) => v.ethqr_demo_done).length;
    const referred = visits.filter((v) => v.engagement_stage !== 'visited').length;
    const qrIssued = visits.filter((v) =>
      ['qr_issued', 'first_payment', 'active'].includes(v.engagement_stage)
    ).length;
    const firstPay = visits.filter((v) =>
      ['first_payment', 'active'].includes(v.engagement_stage)
    ).length;
    const active = visits.filter((v) => v.engagement_stage === 'active').length;

    const base = Math.max(1, total);
    return [
      { label: 'Merchants Pitched', count: total, pct: total > 0 ? 100 : 0, color: 'bg-major' },
      { label: 'ETB 1 Live Demo', count: demos, pct: Math.round((demos / base) * 100), color: 'bg-minor' },
      { label: 'Referred to Bank/Wallet', count: referred, pct: Math.round((referred / base) * 100), color: 'bg-major' },
      { label: 'EthQR Issued', count: qrIssued, pct: Math.round((qrIssued / base) * 100), color: 'bg-minor' },
      { label: 'First EthQR Payment', count: firstPay, pct: Math.round((firstPay / base) * 100), color: 'bg-major' },
      { label: 'Active (30 Days)', count: active, pct: Math.round((active / base) * 100), color: 'bg-minor' },
    ];
  }, [visits]);

  // 3. Rep Target Progress Chart Data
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
      const convinced =
        period === 'daily'
          ? r.convinced_today
          : period === 'weekly'
          ? r.convinced_week
          : r.convinced_month;
      const pct = target > 0 ? Math.min(100, Math.round((done / target) * 100)) : 0;
      return {
        id: r.rep_id,
        name: r.full_name,
        region: r.region_name ?? 'Unassigned',
        done,
        target,
        convinced,
        pct,
      };
    });
  }, [targetPerformance, period]);

  // SVG coordinates for the 14-day trend chart
  const chartWidth = 640;
  const chartHeight = 200;
  const padX = 28;
  const padY = 20;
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
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Graph 1: 14-Day Sales Activity & Conversion Trend */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-major">
              <TrendingUp className="h-5 w-5 text-minor" />
              {role === 'sales_rep'
                ? 'My 14-Day Sales Progress Trend'
                : '14-Day Sales Performance Progress'}
            </h2>
            <p className="text-xs text-slate-500">
              Navy bars = Total Merchant Pitches · Orange line = Convinced Merchants. Tap any day to inspect.
            </p>
          </div>

          {activeDay && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-major-soft/60 px-3 py-1.5 text-xs">
              <span className="font-bold text-major">{activeDay.date}</span>
              <span className="text-major">
                Pitches: <strong>{activeDay.pitches}</strong>
              </span>
              <span className="text-minor-dark">
                Convinced: <strong>{activeDay.convinced}</strong>
              </span>
              <span className="text-slate-600">
                ETB 1 Demos: <strong>{activeDay.demos}</strong>
              </span>
            </div>
          )}
        </div>

        <div className="mt-4 overflow-x-auto">
          <svg
            viewBox={`0 0 ${chartWidth} ${chartHeight + 24}`}
            className="h-56 w-full min-w-[520px]"
            role="img"
            aria-label="14-Day Sales Performance Graph"
          >
            {/* Horizontal grid lines */}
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
                  <text x={4} y={y + 4} fontSize="10" fill="#64748B">
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Pitch Bars (Deep Navy) */}
            {dailySeries.map((d, i) => {
              const barW = Math.max(12, stepX * 0.52);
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
                    height={Math.max(2, barH)}
                    rx={4}
                    fill={isSelected ? '#131826' : '#131826CC'}
                  />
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

            {/* Convinced Trend Line (EthSwitch Orange) */}
            <polyline
              fill="none"
              stroke="#E87722"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={linePoints}
            />

            {/* Convinced Data Dots */}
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

      {/* Graph 2: EthQR Activation Funnel Progress */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-major">
              <Filter className="h-4 w-4 text-minor" /> EthQR Activation Funnel
            </h2>
            <p className="text-xs text-slate-500">
              Conversion from initial pitch through ETB 1 demo to 30-day active merchant.
            </p>
          </div>
        </div>

        <div className="space-y-3">
          {funnelSteps.map((step) => (
            <div key={step.label}>
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-major">{step.label}</span>
                <span className="text-slate-600">
                  <strong className="text-major">{step.count}</strong> ({step.pct}%)
                </span>
              </div>
              <div className="mt-1 h-3 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full transition-all ${step.color}`}
                  style={{ width: `${Math.max(step.count > 0 ? 4 : 0, step.pct)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Graph 3: Sales Target Achievement Progress Graph */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-major">
              <BarChart3 className="h-4 w-4 text-minor" />
              {role === 'sales_rep' ? 'My Target Progress' : 'Target Achievement by PASA'}
            </h2>
            <p className="text-xs text-slate-500">
              Navy = On Track (70%+) · Orange = Needs Push.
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
                  <div className="truncate">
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
                <div className="mt-1 h-3 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all ${
                      bar.pct >= 70 ? 'bg-major' : 'bg-minor'
                    }`}
                    style={{ width: `${Math.max(bar.done > 0 ? 4 : 0, bar.pct)}%` }}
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