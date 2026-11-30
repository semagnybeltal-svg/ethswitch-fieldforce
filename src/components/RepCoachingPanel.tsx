'use client';

import { useCallback, useEffect, useState } from 'react';
import { ClipboardList, CheckCircle2, CalendarClock } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatDualEthiopianClock } from '@/lib/geo';
import { useLanguage } from '@/contexts/LanguageContext';
import type {
  CoachingCategory,
  CoachingNoteRecord,
  CoachingRating,
  Profile,
} from '@/types/database';

const CATEGORY_LABELS: Record<CoachingCategory, string> = {
  weekly_review: 'Weekly Performance Review',
  strength: 'Strength / Recognition',
  improvement: 'Improvement Area',
  action_plan: 'Sales Coaching Action Plan',
  attendance_coaching: '3:00 LT Attendance Coaching',
};

const RATING_STYLES: Record<CoachingRating, { label: string; style: string }> = {
  exceeding: { label: 'Exceeding Target', style: 'bg-major text-white' },
  on_track: { label: 'On Track', style: 'bg-major-soft text-major' },
  needs_support: { label: 'Needs Support', style: 'bg-minor text-white' },
};

export default function RepCoachingPanel({ profile }: { profile: Profile }) {
  const { lang } = useLanguage();
  const isAm = lang === 'am';

  const [notes, setNotes] = useState<CoachingNoteRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [ackingId, setAckingId] = useState<string | null>(null);

  const loadSharedNotes = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('coaching_notes')
      .select('*, author:profiles!coaching_notes_author_id_fkey(full_name, role)')
      .eq('rep_id', profile.id)
      .eq('shared_with_rep', true)
      .order('created_at', { ascending: false })
      .limit(10);

    setNotes((data ?? []) as unknown as CoachingNoteRecord[]);
    setLoading(false);
  }, [profile.id]);

  useEffect(() => {
    void loadSharedNotes();

    const supabase = createClient();
    const channel = supabase
      .channel(`rep-coaching-${profile.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'coaching_notes',
          filter: `rep_id=eq.${profile.id}`,
        },
        () => {
          void loadSharedNotes();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadSharedNotes, profile.id]);

  async function handleAcknowledge(noteId: string) {
    setAckingId(noteId);
    const supabase = createClient();
    await supabase.rpc('acknowledge_coaching_note', { p_note_id: noteId });
    setAckingId(null);
    void loadSharedNotes();
  }

  if (loading || notes.length === 0) return null;

  const unconfirmedCount = notes.filter((n) => !n.rep_acknowledged_at).length;

  return (
    <section className="rounded-2xl border-2 border-major/25 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-major text-white">
            <ClipboardList className="h-5 w-5 text-minor" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-extrabold text-major sm:text-base">
                {isAm ? 'የሱፐርቫይዘር መመሪያ እና የሥራ ዕቅድ' : 'Coaching Feedback & Action Plans'}
              </h2>
              {unconfirmedCount > 0 && (
                <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold text-white">
                  {unconfirmedCount} {isAm ? 'አዲስ' : 'New'}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {isAm
                ? 'ከሱፐርቫይዘርዎ ወይም ከማናጀርዎ የተላኩ የማሻሻያ ሀሳቦች እና ግቦች።'
                : 'Action items and performance guidance shared by your Supervisor or BD Manager.'}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-3.5 space-y-3">
        {notes.map((note) => {
          const dual = formatDualEthiopianClock(note.created_at);
          const badge = RATING_STYLES[note.rating] ?? RATING_STYLES.on_track;
          const confirmed = Boolean(note.rep_acknowledged_at);

          return (
            <div
              key={note.id}
              className={`rounded-xl border p-3.5 ${
                !confirmed
                  ? 'border-2 border-minor/50 bg-minor-soft/30'
                  : 'border-slate-200 bg-slate-50/70'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.style}`}>
                      {badge.label}
                    </span>
                    <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      {CATEGORY_LABELS[note.category]}
                    </span>
                  </div>

                  {note.strengths && (
                    <p className="mt-1.5 text-xs text-slate-700">
                      <strong className="text-major">
                        {isAm ? 'ጠንካራ ጎኖች:' : 'Strengths:'}
                      </strong>{' '}
                      {note.strengths}
                    </p>
                  )}

                  {note.improvement_areas && (
                    <p className="mt-1 text-xs text-slate-700">
                      <strong className="text-minor-dark">
                        {isAm ? 'መሻሻል ያለባቸው:' : 'Focus Areas:'}
                      </strong>{' '}
                      {note.improvement_areas}
                    </p>
                  )}

                  <p className="mt-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-major">
                    <strong>{isAm ? 'የሚወሰድ እርምጃ:' : 'Action Plan:'}</strong> {note.action_items}
                  </p>

                  <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                    <span>
                      {isAm ? 'ከ:' : 'From:'}{' '}
                      <strong className="text-major">
                        {note.author?.full_name ?? 'Supervisor / Manager'}
                      </strong>
                    </span>
                    <span>
                      {dual.ethiopian} · {new Date(note.created_at).toLocaleDateString()}
                    </span>
                    {note.next_review_date && (
                      <span className="inline-flex items-center gap-1 font-semibold text-minor-dark">
                        <CalendarClock className="h-3 w-3" />{' '}
                        {isAm ? 'ቀጣይ ግምገማ:' : 'Next Review:'} {note.next_review_date}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={confirmed || ackingId === note.id}
                  onClick={() => void handleAcknowledge(note.id)}
                  className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition disabled:opacity-80 ${
                    confirmed
                      ? 'bg-major-soft text-major'
                      : 'bg-major text-white hover:bg-major-dark'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4 text-minor" />
                  {confirmed
                    ? isAm
                      ? 'ተረጋግጧል'
                      : 'Acknowledged'
                    : ackingId === note.id
                    ? '...'
                    : isAm
                    ? 'ተረድቻለሁ'
                    : 'Acknowledge'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}