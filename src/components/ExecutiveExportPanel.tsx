'use client';

import { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Printer,
  Download,
  CalendarRange,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { getEthiopiaDateISO } from '@/lib/geo';
import {
  exportAttendanceCsv,
  exportVideoCallsCsv,
  exportVisitsCsv,
  openPrintableExecutiveBrief,
} from '@/lib/export-utils';
import type {
  MerchantVisitRecord,
  Profile,
  RepLatestStatus,
  StatusHistoryRecord,
  VideoCallRecord,
} from '@/types/database';

type RangePreset = 'today' | '7d' | '30d' | 'custom';
type ZoneScope = 'all' | 'addis' | 'regional';
type ExportAction = 'attendance' | 'visits' | 'calls' | 'pdf';

function offsetEthiopiaISO(daysBack: number): string {
  const d = new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000);
  return getEthiopiaDateISO(d);
}

export default function ExecutiveExportPanel({
  profile,
  latestStatuses,
}: {
  profile: Profile;
  latestStatuses: RepLatestStatus[];
}) {
  const [preset, setPreset] = useState<RangePreset>('7d');
  const [startDate, setStartDate] = useState(() => offsetEthiopiaISO(6));
  const [endDate, setEndDate] = useState(() => getEthiopiaDateISO());
  const [zoneScope, setZoneScope] = useState<ZoneScope>('all');
  const [selectedRepId, setSelectedRepId] = useState<string>('all');

  const [busyAction, setBusyAction] = useState<ExportAction | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ kind: 'major' | 'minor'; text: string } | null>(
    null
  );

  function applyPreset(next: RangePreset) {
    setPreset(next);
    const today = getEthiopiaDateISO();
    if (next === 'today') {
      setStartDate(today);
      setEndDate(today);
    } else if (next === '7d') {
      setStartDate(offsetEthiopiaISO(6));
      setEndDate(today);
    } else if (next === '30d') {
      setStartDate(offsetEthiopiaISO(29));
      setEndDate(today);
    }
  }

  const filteredReps = useMemo(() => {
    return latestStatuses.filter((r) => {
      if (zoneScope === 'addis' && r.region_name !== 'Addis Ababa') return false;
      if (zoneScope === 'regional' && r.region_name === 'Addis Ababa') return false;
      if (selectedRepId !== 'all' && r.rep_id !== selectedRepId) return false;
      return true;
    });
  }, [latestStatuses, zoneScope, selectedRepId]);

  const repLookup = useMemo(() => {
    const map = new Map<string, RepLatestStatus>();
    filteredReps.forEach((r) => map.set(r.rep_id, r));
    return map;
  }, [filteredReps]);

  function getDateBoundsUtc(): { fromIso: string; toIso: string; fileTag: string; label: string } {
    const s = startDate || getEthiopiaDateISO();
    const e = endDate || s;
    const orderedStart = s <= e ? s : e;
    const orderedEnd = s <= e ? e : s;
    // Ethiopia is UTC+03:00 year-round (no daylight saving)
    return {
      fromIso: `${orderedStart}T00:00:00+03:00`,
      toIso: `${orderedEnd}T23:59:59+03:00`,
      fileTag: orderedStart === orderedEnd ? orderedStart : `${orderedStart}_to_${orderedEnd}`,
      label: orderedStart === orderedEnd ? orderedStart : `${orderedStart} to ${orderedEnd}`,
    };
  }

  async function runExport(action: ExportAction) {
    setBusyAction(action);
    setStatusMessage(null);

    const supabase = createClient();
    const { fromIso, toIso, fileTag, label } = getDateBoundsUtc();
    const allowedIds = new Set(filteredReps.map((r) => r.rep_id));

    if (allowedIds.size === 0) {
      setStatusMessage({ kind: 'minor', text: 'No representatives match the selected filter.' });
      setBusyAction(null);
      return;
    }

    try {
      if (action === 'attendance') {
        const { data, error } = await supabase
          .from('status_history')
          .select('*')
          .gte('recorded_at', fromIso)
          .lte('recorded_at', toIso)
          .order('recorded_at', { ascending: false })
          .limit(2000);

        if (error) throw new Error(error.message);
        const rows = ((data ?? []) as StatusHistoryRecord[]).filter((r) => allowedIds.has(r.rep_id));
        if (rows.length === 0) {
          setStatusMessage({ kind: 'minor', text: `No attendance logs found for ${label}.` });
        } else {
          exportAttendanceCsv(rows, repLookup, fileTag);
          setStatusMessage({
            kind: 'major',
            text: `Downloaded ${rows.length} attendance record(s) for ${label}.`,
          });
        }
        setBusyAction(null);
        return;
      }

      if (action === 'visits') {
        const { data, error } = await supabase
          .from('merchant_visits')
          .select('*, rep:profiles!merchant_visits_rep_id_fkey(full_name, email)')
          .gte('created_at', fromIso)
          .lte('created_at', toIso)
          .order('created_at', { ascending: false })
          .limit(2000);

        if (error) throw new Error(error.message);
        const rows = ((data ?? []) as unknown as MerchantVisitRecord[]).filter((r) =>
          allowedIds.has(r.rep_id)
        );
        if (rows.length === 0) {
          setStatusMessage({ kind: 'minor', text: `No merchant visit reports found for ${label}.` });
        } else {
          exportVisitsCsv(rows, repLookup, fileTag);
          setStatusMessage({
            kind: 'major',
            text: `Downloaded ${rows.length} merchant visit report(s) for ${label}.`,
          });
        }
        setBusyAction(null);
        return;
      }

      if (action === 'calls') {
        const { data, error } = await supabase
          .from('video_calls')
          .select(
            '*, rep:profiles!video_calls_rep_id_fkey(full_name, email), answerer:profiles!video_calls_answered_by_fkey(full_name, email)'
          )
          .gte('created_at', fromIso)
          .lte('created_at', toIso)
          .order('created_at', { ascending: false })
          .limit(1000);

        if (error) throw new Error(error.message);
        const rows = ((data ?? []) as unknown as VideoCallRecord[]).filter((r) =>
          allowedIds.has(r.rep_id)
        );
        if (rows.length === 0) {
          setStatusMessage({ kind: 'minor', text: `No video call logs found for ${label}.` });
        } else {
          exportVideoCallsCsv(rows, repLookup, fileTag);
          setStatusMessage({
            kind: 'major',
            text: `Downloaded ${rows.length} video call record(s) for ${label}.`,
          });
        }
        setBusyAction(null);
        return;
      }

      // Printable / Save-as-PDF Executive Brief
      const [attRes, visRes, callRes] = await Promise.all([
        supabase
          .from('status_history')
          .select('*')
          .gte('recorded_at', fromIso)
          .lte('recorded_at', toIso)
          .limit(2000),
        supabase
          .from('merchant_visits')
          .select('*, rep:profiles!merchant_visits_rep_id_fkey(full_name, email)')
          .gte('created_at', fromIso)
          .lte('created_at', toIso)
          .limit(2000),
        supabase
          .from('video_calls')
          .select(
            '*, rep:profiles!video_calls_rep_id_fkey(full_name, email), answerer:profiles!video_calls_answered_by_fkey(full_name, email)'
          )
          .gte('created_at', fromIso)
          .lte('created_at', toIso)
          .limit(1000),
      ]);

      if (attRes.error) throw new Error(attRes.error.message);
      if (visRes.error) throw new Error(visRes.error.message);
      if (callRes.error) throw new Error(callRes.error.message);

      const attRows = ((attRes.data ?? []) as StatusHistoryRecord[]).filter((r) =>
        allowedIds.has(r.rep_id)
      );
      const visRows = ((visRes.data ?? []) as unknown as MerchantVisitRecord[]).filter((r) =>
        allowedIds.has(r.rep_id)
      );
      const callRows = ((callRes.data ?? []) as unknown as VideoCallRecord[]).filter((r) =>
        allowedIds.has(r.rep_id)
      );

      const todayISO = getEthiopiaDateISO();
      const missingToday = filteredReps
        .filter(
          (r) => !r.last_event_at || getEthiopiaDateISO(new Date(r.last_event_at)) !== todayISO
        )
        .map((r) => r.full_name);

      const territoryLabel =
        selectedRepId !== 'all'
          ? filteredReps[0]?.full_name ?? 'Selected Rep'
          : zoneScope === 'addis'
          ? 'Addis Ababa Zones'
          : zoneScope === 'regional'
          ? 'Regional Hubs'
          : 'All EthSwitch Territories';

      openPrintableExecutiveBrief({
        preparedBy: profile.full_name,
        roleLabel: profile.role === 'bd_manager' ? 'BD Manager' : 'Sales Supervisor',
        periodLabel: label,
        territoryLabel,
        totalReps: filteredReps.length,
        missingCheckInNames: missingToday,
        attendanceLogs: attRows,
        visits: visRows,
        calls: callRows,
        repLookup,
      });

      setStatusMessage({
        kind: 'major',
        text: `Executive Brief opened in a new tab for ${label}. Click "Print / Save as PDF" to download.`,
      });
    } catch (err) {
      setStatusMessage({
        kind: 'minor',
        text: err instanceof Error ? err.message : 'Export failed. Please try again.',
      });
    }

    setBusyAction(null);
  }

  return (
    <section
      id="exports"
      className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-major sm:text-lg">
            <FileSpreadsheet className="h-5 w-5 shrink-0 text-minor" />
            Executive Exports (CSV / Excel) & Printable PDF Brief
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Filter by date, territory, or sales rep and export management reports in 1 tap.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
          {(
            [
              { id: 'today', label: 'Today' },
              { id: '7d', label: '7 Days' },
              { id: '30d', label: '30 Days' },
              { id: 'custom', label: 'Custom' },
            ] as { id: RangePreset; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => applyPreset(item.id)}
              className={`min-h-[34px] rounded-lg px-2.5 py-1 transition ${
                preset === item.id ? 'bg-major text-white' : 'text-slate-600 hover:text-major'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Filter Controls */}
      <div className="mt-4 grid min-w-0 grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="min-w-0">
          <label className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase text-slate-500">
            <CalendarRange className="h-3 w-3 text-minor" /> Start Date
          </label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setPreset('custom');
              setStartDate(e.target.value);
            }}
            className="min-w-0 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-major focus:border-minor focus:outline-none"
          />
        </div>

        <div className="min-w-0">
          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
            End Date
          </label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setPreset('custom');
              setEndDate(e.target.value);
            }}
            className="min-w-0 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-major focus:border-minor focus:outline-none"
          />
        </div>

        <div className="min-w-0">
          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
            Territory Scope
          </label>
          <select
            value={zoneScope}
            onChange={(e) => {
              setZoneScope(e.target.value as ZoneScope);
              setSelectedRepId('all');
            }}
            className="min-w-0 w-full max-w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-major focus:border-minor focus:outline-none"
          >
            <option value="all">All Territories</option>
            <option value="addis">Addis Ababa Only</option>
            <option value="regional">Regional Hubs Only</option>
          </select>
        </div>

        <div className="min-w-0">
          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
            Sales Representative
          </label>
          <select
            value={selectedRepId}
            onChange={(e) => setSelectedRepId(e.target.value)}
            className="min-w-0 w-full max-w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-major focus:border-minor focus:outline-none"
          >
            <option value="all">All Matching Reps ({filteredReps.length})</option>
            {latestStatuses.map((r) => (
              <option key={r.rep_id} value={r.rep_id}>
                {r.full_name} ({r.region_name ?? 'Unassigned'})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 1-Click Export Buttons */}
      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => void runExport('attendance')}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-major px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-major-dark disabled:opacity-50"
        >
          <Download className="h-4 w-4 text-minor" />
          {busyAction === 'attendance' ? 'Exporting...' : 'Attendance CSV'}
        </button>

        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => void runExport('visits')}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-major px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-major-dark disabled:opacity-50"
        >
          <Download className="h-4 w-4 text-minor" />
          {busyAction === 'visits' ? 'Exporting...' : 'Merchant Visits CSV'}
        </button>

        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => void runExport('calls')}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border-2 border-major bg-white px-4 py-2.5 text-xs font-bold text-major transition hover:bg-major-soft disabled:opacity-50"
        >
          <Download className="h-4 w-4 text-minor" />
          {busyAction === 'calls' ? 'Exporting...' : 'Video Calls CSV'}
        </button>

        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => void runExport('pdf')}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-minor px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-minor-dark disabled:opacity-50"
        >
          <Printer className="h-4 w-4" />
          {busyAction === 'pdf' ? 'Building Brief...' : 'Print / Save PDF Brief'}
        </button>
      </div>

      {statusMessage && (
        <div
          className={`mt-3.5 flex items-start gap-2 rounded-xl p-3 text-xs font-semibold ${
            statusMessage.kind === 'major'
              ? 'bg-major-soft text-major'
              : 'bg-minor-soft text-minor-dark'
          }`}
        >
          {statusMessage.kind === 'major' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-major" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-minor" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}
    </section>
  );
}