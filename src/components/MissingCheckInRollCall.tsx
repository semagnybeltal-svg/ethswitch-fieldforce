'use client';

import { useEffect, useMemo, useState } from 'react';
import { BellRing, CheckCircle2, Clock, Mail, AlertTriangle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  formatDualEthiopianClock,
  getEthiopiaClockParts,
  getEthiopiaDateISO,
} from '@/lib/geo';
import type { RepLatestStatus, StatusHistoryRecord } from '@/types/database';

export default function MissingCheckInRollCall({
  latestStatuses,
  todayCheckInLogs = [],
}: {
  latestStatuses: RepLatestStatus[];
  todayCheckInLogs?: StatusHistoryRecord[];
}) {
  const [nowClock, setNowClock] = useState(() => formatDualEthiopianClock(new Date()));
  const [eatMinutes, setEatMinutes] = useState(() => {
    const p = getEthiopiaClockParts(new Date());
    return p.hour * 60 + p.minute;
  });
  const [alertingRepId, setAlertingRepId] = useState<string | null>(null);
  const [alertedIds, setAlertedIds] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      setNowClock(formatDualEthiopianClock(now));
      const p = getEthiopiaClockParts(now);
      setEatMinutes(p.hour * 60 + p.minute);
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const todayISO = getEthiopiaDateISO();

  // Combine today's status_history check-ins + latestStatuses to find who has checked in today
  const checkedInTodaySet = useMemo(() => {
    const set = new Set<string>();
    todayCheckInLogs.forEach((log) => {
      if (
        log.status === 'checked_in' &&
        getEthiopiaDateISO(new Date(log.recorded_at)) === todayISO
      ) {
        set.add(log.rep_id);
      }
    });
    latestStatuses.forEach((rep) => {
      if (
        rep.last_event_at &&
        getEthiopiaDateISO(new Date(rep.last_event_at)) === todayISO
      ) {
        set.add(rep.rep_id);
      }
    });
    return set;
  }, [latestStatuses, todayCheckInLogs, todayISO]);

  const missingReps = useMemo(
    () => latestStatuses.filter((rep) => !checkedInTodaySet.has(rep.rep_id)),
    [latestStatuses, checkedInTodaySet]
  );

  // Ethiopian clock milestones: 3:00 LT = 09:00 EAT (540m), 3:15 LT = 09:15 EAT (555m)
  const isPastRollCall = eatMinutes >= 9 * 60 + 15;
  const isPastCutoff = eatMinutes >= 9 * 60;

  async function handlePingRep(rep: RepLatestStatus) {
    setAlertingRepId(rep.rep_id);
    setFeedback(null);
    const supabase = createClient();
    const { error } = await supabase.rpc('send_checkin_reminder', {
      p_rep_id: rep.rep_id,
      p_note: null,
    });
    setAlertingRepId(null);

    if (error) {
      setFeedback(`Could not send alert to ${rep.full_name}: ${error.message}`);
      return;
    }

    setAlertedIds((prev) => ({ ...prev, [rep.rep_id]: true }));
    setFeedback(`Urgent 3:15 LT check-in alert sent to ${rep.full_name}'s notification bell.`);
  }

  async function handlePingAllMissing() {
    setAlertingRepId('all');
    setFeedback(null);
    const supabase = createClient();
    let sent = 0;

    for (const rep of missingReps) {
      if (alertedIds[rep.rep_id]) continue;
      const { error } = await supabase.rpc('send_checkin_reminder', {
        p_rep_id: rep.rep_id,
        p_note: null,
      });
      if (!error) {
        sent += 1;
        setAlertedIds((prev) => ({ ...prev, [rep.rep_id]: true }));
      }
    }

    setAlertingRepId(null);
    setFeedback(
      sent > 0
        ? `Sent urgent check-in alerts to ${sent} missing representative${sent === 1 ? '' : 's'}.`
        : 'All missing representatives have already been alerted.'
    );
  }

  if (latestStatuses.length === 0) return null;

  if (missingReps.length === 0) {
    return (
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-major/20 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-major-soft text-major">
            <CheckCircle2 className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-major">
              3:15 LT Roll Call: 100% Checked In Today
            </h2>
            <p className="text-xs text-slate-500">
              All {latestStatuses.length} monitored sales representatives have recorded attendance today ({nowClock.ethiopian}).
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      className={`rounded-2xl border-2 p-4 shadow-sm sm:p-5 ${
        isPastRollCall
          ? 'border-minor bg-minor-soft/45'
          : isPastCutoff
          ? 'border-minor/50 bg-white'
          : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              isPastRollCall ? 'bg-minor text-white' : 'bg-major-soft text-major'
            }`}
          >
            {isPastRollCall ? (
              <AlertTriangle className="h-5 w-5" />
            ) : (
              <Clock className="h-5 w-5" />
            )}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-extrabold text-major sm:text-base">
                {isPastRollCall
                  ? `3:15 LT Missing Check-In Roll Call (${missingReps.length} Missing)`
                  : isPastCutoff
                  ? `Past 3:00 LT Cutoff — ${missingReps.length} Not Checked In Yet`
                  : `Morning Roll Call (${checkedInTodaySet.size} / ${latestStatuses.length} Checked In)`}
              </h2>
              <span className="rounded-full bg-major px-2.5 py-0.5 text-[10px] font-bold text-white">
                Now: {nowClock.ethiopian}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              {isPastRollCall
                ? 'These sales representatives have not checked in after the 3:00 LT cutoff. Send an instant alert to their dashboard.'
                : 'Target check-in is 3:00 LT (9:00 AM EAT). Overdue escalation triggers automatically at 3:15 LT.'}
            </p>
          </div>
        </div>

        {missingReps.length > 1 && (
          <button
            type="button"
            disabled={alertingRepId !== null}
            onClick={() => void handlePingAllMissing()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-minor px-3.5 py-2 text-xs font-bold text-white hover:bg-minor-dark disabled:opacity-50"
          >
            <BellRing className="h-4 w-4" />
            {alertingRepId === 'all' ? 'Sending...' : 'Alert All Missing'}
          </button>
        )}
      </div>

      {feedback && (
        <p className="mt-3 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-major shadow-xs">
          {feedback}
        </p>
      )}

      <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {missingReps.map((rep) => {
          const alreadySent = Boolean(alertedIds[rep.rep_id]);
          const lastSeen = rep.last_event_at
            ? `${getEthiopiaDateISO(new Date(rep.last_event_at))}`
            : 'Never checked in';

          return (
            <div
              key={rep.rep_id}
              className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-major">{rep.full_name}</p>
                <p className="truncate text-[11px] text-slate-500">
                  {rep.region_name ?? 'Unassigned'}
                  {rep.assigned_location_name ? ` — ${rep.assigned_location_name}` : ''}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">Last activity: {lastSeen}</p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={alertingRepId === rep.rep_id || alreadySent}
                  onClick={() => void handlePingRep(rep)}
                  className={`inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition disabled:opacity-60 ${
                    alreadySent
                      ? 'bg-major-soft text-major'
                      : 'bg-major text-white hover:bg-major-dark'
                  }`}
                >
                  <BellRing className="h-3.5 w-3.5" />
                  {alreadySent
                    ? 'Alert Sent'
                    : alertingRepId === rep.rep_id
                    ? 'Sending...'
                    : 'Send Alert'}
                </button>

                <a
                  href={`mailto:${rep.email}?subject=EthSwitch%203:00%20LT%20Check-In%20Reminder`}
                  aria-label={`Email ${rep.full_name}`}
                  className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-major hover:bg-major-soft"
                >
                  <Mail className="h-4 w-4" />
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}