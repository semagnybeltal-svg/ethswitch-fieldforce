'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarClock, Phone, CheckCircle2, ArrowRight, MapPin } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { getEthiopiaDateISO } from '@/lib/geo';
import { useLanguage } from '@/contexts/LanguageContext';
import type { MerchantVisitRecord } from '@/types/database';

export default function FollowUpAlertPanel({
  visits,
  onUpdated,
}: {
  visits: MerchantVisitRecord[];
  onUpdated: () => void;
}) {
  const { t } = useLanguage();
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const todayISO = getEthiopiaDateISO();

  const dueItems = useMemo(() => {
    return visits
      .filter((v) => v.outcome === 'follow_up' && Boolean(v.follow_up_date))
      .filter((v) => (v.follow_up_date ?? '') <= todayISO)
      .sort((a, b) => (a.follow_up_date ?? '').localeCompare(b.follow_up_date ?? ''));
  }, [visits, todayISO]);

  if (dueItems.length === 0) {
    return null;
  }

  const overdueCount = dueItems.filter((v) => (v.follow_up_date ?? '') < todayISO).length;

  async function handleMarkConvinced(visitId: string) {
    setUpdatingId(visitId);
    setErrorMsg(null);
    const supabase = createClient();
    const { error } = await supabase.rpc('update_visit_outcome', {
      p_visit_id: visitId,
      p_outcome: 'convinced',
    });
    setUpdatingId(null);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    onUpdated();
  }

  return (
    <section className="rounded-2xl border-2 border-minor/60 bg-minor-soft/50 p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-minor text-white">
            <CalendarClock className="h-5 w-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-extrabold text-major sm:text-base">
                {t('followUpTitle')} ({dueItems.length})
              </h2>
              {overdueCount > 0 && (
                <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold text-white">
                  {overdueCount} {t('followUpOverdue')}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-700">{t('followUpSub')}</p>
          </div>
        </div>

        <Link
          href="/dashboard/activity"
          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-major shadow-xs hover:bg-major hover:text-white"
        >
          {t('followUpOpenAll')} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {errorMsg && (
        <p className="mt-3 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-minor-dark">
          {errorMsg}
        </p>
      )}

      <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
        {dueItems.slice(0, 6).map((v) => {
          const isOverdue = (v.follow_up_date ?? '') < todayISO;
          return (
            <div
              key={v.id}
              className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs"
            >
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-bold text-major">{v.business_name}</p>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      isOverdue
                        ? 'bg-minor text-white'
                        : 'bg-major-soft text-major'
                    }`}
                  >
                    {isOverdue ? t('followUpOverdue') : t('followUpDueToday')} · {v.follow_up_date}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  {v.contact_name} ({v.business_type})
                </p>
                {v.client_location_note && (
                  <p className="mt-1 flex items-center gap-1 truncate text-[11px] text-slate-500">
                    <MapPin className="h-3 w-3 shrink-0 text-minor" />
                    <span className="truncate">{v.client_location_note}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                {v.contact_phone && (
                  <a
                    href={`tel:${v.contact_phone}`}
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-major/25 bg-major-soft px-3 py-1.5 text-xs font-bold text-major hover:bg-major hover:text-white"
                  >
                    <Phone className="h-3.5 w-3.5 text-minor" /> {t('followUpCall')}
                  </a>
                )}
                <button
                  type="button"
                  disabled={updatingId === v.id}
                  onClick={() => void handleMarkConvinced(v.id)}
                  className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-major px-3 py-1.5 text-xs font-bold text-white hover:bg-major-dark disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-minor" />
                  {updatingId === v.id ? t('followUpSaving') : t('followUpMarkConvinced')}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}