import { formatDistance, formatDualEthiopianClock, getEthiopiaDateISO } from '@/lib/geo';
import type {
  MerchantVisitRecord,
  RepLatestStatus,
  StatusHistoryRecord,
  VideoCallRecord,
} from '@/types/database';

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][]
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  // UTF-8 BOM guarantees Microsoft Excel renders Amharic & special characters cleanly
  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function exportAttendanceCsv(
  logs: StatusHistoryRecord[],
  repLookup: Map<string, RepLatestStatus>,
  rangeLabel: string
): void {
  const headers = [
    'Date (Ethiopia)',
    'Ethiopian Clock (LT)',
    'Standard Time (EAT)',
    'Sales Representative',
    'Email',
    'Region',
    'Assigned Zone',
    'Attendance Status',
    'Late (After 3:00 LT)',
    'Early Out (Before 11:30 LT)',
    'Distance From Zone',
    'Within Geofence',
    'GPS Coordinates',
    'Supervisor Review',
    'Rep Note',
    'Supervisor Remark',
  ];

  const rows = logs.map((log) => {
    const rep = repLookup.get(log.rep_id);
    const dual = formatDualEthiopianClock(log.recorded_at);
    const coords =
      log.latitude !== null && log.longitude !== null
        ? `${log.latitude.toFixed(5)}, ${log.longitude.toFixed(5)}`
        : '';

    return [
      getEthiopiaDateISO(new Date(log.recorded_at)),
      dual.ethiopian,
      dual.gregorian,
      rep?.full_name ?? 'Sales Rep',
      rep?.email ?? '',
      rep?.region_name ?? 'Unassigned',
      rep?.assigned_location_name ?? 'Unassigned',
      log.status.replace('_', ' '),
      log.is_late ? 'Yes' : 'No',
      log.is_early_checkout ? 'Yes' : 'No',
      log.distance_meters !== null ? formatDistance(log.distance_meters) : '',
      log.within_geofence === null ? '' : log.within_geofence ? 'Yes' : 'No',
      coords,
      log.review_status ?? 'pending',
      log.notes ?? '',
      log.supervisor_note ?? '',
    ];
  });

  downloadCsv(`ethswitch-attendance-${rangeLabel}.csv`, headers, rows);
}

export function exportVisitsCsv(
  visits: MerchantVisitRecord[],
  repLookup: Map<string, RepLatestStatus>,
  rangeLabel: string
): void {
  const headers = [
    'Date (Ethiopia)',
    'Ethiopian Clock (LT)',
    'Sales Representative',
    'Region',
    'Business Name',
    'Business Type',
    'Contact Person',
    'Contact Phone',
    'Outcome',
    'Preferred Bank / Wallet',
    'Challenge / Objection',
    'Follow-Up Date',
    'Client Landmark',
    'Google Maps Link',
    'Distance From Zone',
    'Within Geofence',
    'Same-Spot GPS Flag',
    'Communication Notes',
  ];

  const rows = visits.map((v) => {
    const rep = repLookup.get(v.rep_id);
    const dual = formatDualEthiopianClock(v.created_at);
    const mapUrl =
      v.client_maps_url && /^https?:\/\//i.test(v.client_maps_url.trim())
        ? v.client_maps_url.trim()
        : v.latitude !== null && v.longitude !== null
        ? `https://www.google.com/maps?q=${v.latitude},${v.longitude}`
        : '';

    return [
      getEthiopiaDateISO(new Date(v.created_at)),
      dual.ethiopian,
      v.rep?.full_name ?? rep?.full_name ?? 'Sales Rep',
      rep?.region_name ?? 'Unassigned',
      v.business_name,
      v.business_type,
      v.contact_name,
      v.contact_phone ?? '',
      v.outcome.replace('_', ' '),
      v.selected_institution ?? '',
      v.objection_reason ?? '',
      v.follow_up_date ?? '',
      v.client_location_note ?? '',
      mapUrl,
      v.distance_meters !== null ? formatDistance(v.distance_meters) : '',
      v.within_geofence === null ? '' : v.within_geofence ? 'Yes' : 'No',
      v.same_spot_flag ? 'Yes (Flagged)' : 'No',
      v.communication_notes,
    ];
  });

  downloadCsv(`ethswitch-merchant-visits-${rangeLabel}.csv`, headers, rows);
}

export function exportVideoCallsCsv(
  calls: VideoCallRecord[],
  repLookup: Map<string, RepLatestStatus>,
  rangeLabel: string
): void {
  const headers = [
    'Date (Ethiopia)',
    'Ethiopian Clock (LT)',
    'Sales Representative',
    'Region',
    'Handled By',
    'Priority',
    'Status',
    'Duration (Seconds)',
    'Topic',
    'Resolution Note',
    'Decline Note',
  ];

  const rows = calls.map((c) => {
    const rep = repLookup.get(c.rep_id);
    const dual = formatDualEthiopianClock(c.created_at);
    return [
      getEthiopiaDateISO(new Date(c.created_at)),
      dual.ethiopian,
      c.rep?.full_name ?? rep?.full_name ?? 'Sales Rep',
      rep?.region_name ?? 'Unassigned',
      c.answerer?.full_name ?? '',
      c.priority,
      c.status,
      c.duration_seconds ?? 0,
      c.topic,
      c.resolution_note ?? '',
      c.decline_note ?? '',
    ];
  });

  downloadCsv(`ethswitch-video-calls-${rangeLabel}.csv`, headers, rows);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface ExecutiveBriefInput {
  preparedBy: string;
  roleLabel: string;
  periodLabel: string;
  territoryLabel: string;
  totalReps: number;
  missingCheckInNames: string[];
  attendanceLogs: StatusHistoryRecord[];
  visits: MerchantVisitRecord[];
  calls: VideoCallRecord[];
  repLookup: Map<string, RepLatestStatus>;
}

export function openPrintableExecutiveBrief(input: ExecutiveBriefInput): void {
  const checkIns = input.attendanceLogs.filter((l) => l.status === 'checked_in');
  const lateCheckIns = checkIns.filter((l) => l.is_late).length;
  const earlyCheckOuts = input.attendanceLogs.filter(
    (l) => l.status === 'checked_out' && l.is_early_checkout
  ).length;
  const onTimePct =
    checkIns.length > 0
      ? Math.round(((checkIns.length - lateCheckIns) / checkIns.length) * 100)
      : 100;

  const totalVisits = input.visits.length;
  const convinced = input.visits.filter((v) => v.outcome === 'convinced').length;
  const followUps = input.visits.filter((v) => v.outcome === 'follow_up').length;
  const notInterested = input.visits.filter((v) => v.outcome === 'not_interested').length;
  const conversionPct = totalVisits > 0 ? Math.round((convinced / totalVisits) * 100) : 0;
  const flaggedGps = input.visits.filter((v) => v.same_spot_flag || v.within_geofence === false).length;

  // Per-rep summary table
  const perRepMap = new Map<
    string,
    { name: string; region: string; visits: number; convinced: number; checkIns: number; late: number }
  >();
  input.repLookup.forEach((rep) => {
    perRepMap.set(rep.rep_id, {
      name: rep.full_name,
      region: rep.region_name ?? 'Unassigned',
      visits: 0,
      convinced: 0,
      checkIns: 0,
      late: 0,
    });
  });

  input.visits.forEach((v) => {
    const row = perRepMap.get(v.rep_id);
    if (row) {
      row.visits += 1;
      if (v.outcome === 'convinced') row.convinced += 1;
    }
  });
  checkIns.forEach((c) => {
    const row = perRepMap.get(c.rep_id);
    if (row) {
      row.checkIns += 1;
      if (c.is_late) row.late += 1;
    }
  });

  const repRows = Array.from(perRepMap.values()).sort((a, b) => b.visits - a.visits);

  // Top merchant objections
  const objectionCounts = new Map<string, number>();
  input.visits.forEach((v) => {
    const reason = v.objection_reason?.trim();
    if (reason) {
      objectionCounts.set(reason, (objectionCounts.get(reason) ?? 0) + 1);
    }
  });
  const topObjections = Array.from(objectionCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  const generatedAt = formatDualEthiopianClock(new Date());

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>EthSwitch FieldForce — Executive Brief</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px;
      font-family: "Century Gothic", "Segoe UI", Arial, sans-serif;
      color: #131826;
      background: #F4F6FA;
    }
    .sheet {
      max-width: 920px;
      margin: 0 auto;
      background: #FFFFFF;
      border-radius: 14px;
      overflow: hidden;
      border: 1px solid #CBD5E1;
    }
    .topbar {
      background: #131826;
      color: #FFFFFF;
      padding: 22px 28px;
      border-bottom: 4px solid #E87722;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
    }
    .topbar h1 { margin: 0; font-size: 20px; }
    .topbar p { margin: 4px 0 0; font-size: 12px; color: #CBD5E1; }
    .print-btn {
      background: #E87722;
      color: #FFFFFF;
      border: none;
      border-radius: 8px;
      padding: 10px 18px;
      font-weight: 700;
      font-size: 12px;
      cursor: pointer;
    }
    .content { padding: 24px 28px; }
    .meta {
      display: flex;
      flex-wrap: wrap;
      gap: 18px;
      font-size: 12px;
      color: #475569;
      margin-bottom: 18px;
      padding-bottom: 12px;
      border-bottom: 1px solid #E2E8F0;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 12px;
      margin-bottom: 22px;
    }
    .kpi {
      border: 1px solid #E2E8F0;
      border-left: 4px solid #131826;
      border-radius: 10px;
      padding: 12px 14px;
      background: #F8FAFC;
    }
    .kpi.orange { border-left-color: #E87722; }
    .kpi .label { font-size: 10px; text-transform: uppercase; color: #64748B; font-weight: 700; }
    .kpi .value { font-size: 22px; font-weight: 800; margin-top: 4px; color: #131826; }
    .kpi .sub { font-size: 11px; color: #64748B; margin-top: 2px; }
    h2 {
      font-size: 14px;
      margin: 22px 0 10px;
      color: #131826;
      border-left: 4px solid #E87722;
      padding-left: 10px;
    }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { padding: 8px 10px; text-align: left; border-bottom: 1px solid #E2E8F0; }
    th { background: #EEF1F6; color: #131826; font-size: 11px; text-transform: uppercase; }
    .pill {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      background: #FFF1E6;
      color: #C25A0E;
    }
    .ok-pill { background: #EEF1F6; color: #131826; }
    .alert-box {
      background: #FFF1E6;
      border: 1px solid #FDBA74;
      border-radius: 10px;
      padding: 12px 14px;
      font-size: 12px;
      color: #9A3412;
      margin-bottom: 16px;
    }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .sheet { border: none; border-radius: 0; }
      .print-btn { display: none; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="topbar">
      <div>
        <h1>EthSwitch FieldForce — Executive Performance Brief</h1>
        <p>${escapeHtml(input.periodLabel)} · ${escapeHtml(input.territoryLabel)}</p>
      </div>
      <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
    </div>

    <div class="content">
      <div class="meta">
        <div><strong>Prepared By:</strong> ${escapeHtml(input.preparedBy)} (${escapeHtml(input.roleLabel)})</div>
        <div><strong>Generated:</strong> ${escapeHtml(getEthiopiaDateISO())} · ${escapeHtml(generatedAt.ethiopian)} (${escapeHtml(generatedAt.gregorian)})</div>
        <div><strong>Monitored Reps:</strong> ${input.totalReps}</div>
      </div>

      ${
        input.missingCheckInNames.length > 0
          ? `<div class="alert-box"><strong>Missing Check-Ins Today (3:00 LT Cutoff):</strong> ${escapeHtml(
              input.missingCheckInNames.join(', ')
            )}</div>`
          : ''
      }

      <div class="kpi-grid">
        <div class="kpi">
          <div class="label">Merchant Visits</div>
          <div class="value">${totalVisits}</div>
          <div class="sub">${convinced} Convinced (${conversionPct}%)</div>
        </div>
        <div class="kpi orange">
          <div class="label">Follow-Up Pipeline</div>
          <div class="value">${followUps}</div>
          <div class="sub">${notInterested} Not Interested</div>
        </div>
        <div class="kpi">
          <div class="label">On-Time Attendance</div>
          <div class="value">${onTimePct}%</div>
          <div class="sub">${lateCheckIns} Late (3:00 LT) · ${earlyCheckOuts} Early Out</div>
        </div>
        <div class="kpi orange">
          <div class="label">Support & Integrity</div>
          <div class="value">${input.calls.length} Calls</div>
          <div class="sub">${flaggedGps} GPS Integrity Flag(s)</div>
        </div>
      </div>

      <h2>Sales Representative Performance Summary</h2>
      <table>
        <thead>
          <tr>
            <th>Representative</th>
            <th>Region</th>
            <th>Visits</th>
            <th>Convinced</th>
            <th>Conversion</th>
            <th>Check-Ins</th>
            <th>Late (After 3:00 LT)</th>
          </tr>
        </thead>
        <tbody>
          ${
            repRows.length === 0
              ? '<tr><td colspan="7">No representatives in this filter.</td></tr>'
              : repRows
                  .map((r) => {
                    const rate = r.visits > 0 ? Math.round((r.convinced / r.visits) * 100) : 0;
                    return `<tr>
                      <td><strong>${escapeHtml(r.name)}</strong></td>
                      <td>${escapeHtml(r.region)}</td>
                      <td>${r.visits}</td>
                      <td>${r.convinced}</td>
                      <td><span class="pill ok-pill">${rate}%</span></td>
                      <td>${r.checkIns}</td>
                      <td>${r.late > 0 ? `<span class="pill">${r.late} Late</span>` : '0'}</td>
                    </tr>`;
                  })
                  .join('')
          }
        </tbody>
      </table>

      <h2>Top Merchant Objections & Field Blockers</h2>
      ${
        topObjections.length === 0
          ? '<p style="font-size:12px;color:#64748B;">No merchant objections recorded during this period.</p>'
          : `<table>
              <thead><tr><th>Objection / Challenge</th><th>Occurrences</th></tr></thead>
              <tbody>
                ${topObjections
                  .map(
                    ([reason, count]) =>
                      `<tr><td>${escapeHtml(reason)}</td><td><strong>${count}</strong></td></tr>`
                  )
                  .join('')}
              </tbody>
            </table>`
      }
    </div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const blobUrl = URL.createObjectURL(blob);
  const win = window.open(blobUrl, '_blank');
  if (!win) {
    alert('Your browser blocked the print preview tab. Allow pop-ups for this site and tap again.');
  }
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
}