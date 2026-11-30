'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ClipboardList,
  Lock,
  Plus,
  Trash2,
  CalendarClock,
  CheckCircle2,
  AlertTriangle,
  Share2,
  EyeOff,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatDualEthiopianClock } from '@/lib/geo';
import type {
  CoachingCategory,
  CoachingNoteRecord,
  CoachingRating,
  Profile,
  RepLatestStatus,
} from '@/types/database';

const CATEGORY_LABELS: Record<CoachingCategory, string> = {
  weekly_review: 'Weekly Performance Review',
  strength: 'Strength / Recognition',
  improvement: 'Improvement Area',
  action_plan: 'Sales Coaching Action Plan',
  attendance_coaching: '3:00 LT Attendance Coaching',
};

const RATING_LABELS: Record<CoachingRating, { label: string; style: string }> = {
  exceeding: { label: 'Exceeding Target', style: 'bg-major text-white' },
  on_track: { label: 'On Track', style: 'bg-major-soft text-major' },
  needs_support: { label: 'Needs Support', style: 'bg-minor text-white' },
};

export default function CoachingNotesPanel({
  profile,
  reps,
}: {
  profile: Profile;
  reps: RepLatestStatus[];
}) {
  const [notes, setNotes] = useState<CoachingNoteRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [filterRepId, setFilterRepId] = useState<string>('all');
  const [repId, setRepId] = useState<string>(reps[0]?.rep_id ?? '');
  const [category, setCategory] = useState<CoachingCategory>('weekly_review');
  const [rating, setRating] = useState<CoachingRating>('on_track');
  const [strengths, setStrengths] = useState('');
  const [improvementAreas, setImprovementAreas] = useState('');
  const [actionItems, setActionItems] = useState('');
  const [nextReviewDate, setNextReviewDate] = useState('');
  const [shareWithRep, setShareWithRep] = useState(true);

  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'major' | 'minor'; text: string } | null>(null);

  useEffect(() => {
    if (!repId && reps.length > 0) {
      setRepId(reps[0].rep_id);
    }
  }, [reps, repId]);

  const loadNotes = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('coaching_notes')
      .select(
        '*, author:profiles!coaching_notes_author_id_fkey(full_name, role), rep:profiles!coaching_notes_rep_id_fkey(full_name, email)'
      )
      .order('created_at', { ascending: false })
      .limit(50);

    setNotes((data ?? []) as unknown as CoachingNoteRecord[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadNotes();
  }, [loadNotes]);

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!repId) {
      setFeedback({ kind: 'minor', text: 'Select a sales representative first.' });
      return;
    }

    setSaving(true);
    setFeedback(null);

    const supabase = createClient();
    const { error } = await supabase.rpc('add_coaching_note', {
      p_rep_id: repId,
      p_category: category,
      p_rating: rating,
      p_strengths: strengths.trim() || null,
      p_improvement_areas: improvementAreas.trim() || null,
      p_action_items: actionItems.trim(),
      p_next_review_date: nextReviewDate || null,
      p_shared_with_rep: shareWithRep,
    });

    setSaving(false);
    if (error) {
      setFeedback({ kind: 'minor', text: error.message });
      return;
    }

    setStrengths('');
    setImprovementAreas('');
    setActionItems('');
    setNextReviewDate('');
    setFeedback({
      kind: 'major',
      text: shareWithRep
        ? 'Coaching action plan sent! The sales rep can now view it on their dashboard and received a notification.'
        : 'Private coaching note saved (visible only to Supervisors & BD Manager).',
    });
    void loadNotes();
  }

  async function handleToggleShare(note: CoachingNoteRecord) {
    const nextShared = !note.shared_with_rep;
    setTogglingId(note.id);
    setFeedback(null);

    const supabase = createClient();
    const { error } = await supabase.rpc('toggle_coaching_note_share', {
      p_note_id: note.id,
      p_shared: nextShared,
    });

    setTogglingId(null);
    if (error) {
      setFeedback({ kind: 'minor', text: error.message });
      return;
    }

    setFeedback({
      kind: 'major',
      text: nextShared
        ? `Shared with ${note.rep?.full_name ?? 'Sales Rep'} and sent a Notification Bell alert.`
        : 'Note switched back to Private (hidden from Sales Rep).',
    });
    void loadNotes();
  }

  async function handleDeleteNote(noteId: string) {
    setDeletingId(noteId);
    const supabase = createClient();
    const { error } = await supabase.from('coaching_notes').delete().eq('id', noteId);
    setDeletingId(null);
    if (error) {
      setFeedback({ kind: 'minor', text: error.message });
      return;
    }
    void loadNotes();
  }

  if (profile.role === 'sales_rep') return null;

  const visibleNotes =
    filterRepId === 'all' ? notes : notes.filter((n) => n.rep_id === filterRepId);

  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-major sm:text-lg">
              <ClipboardList className="h-5 w-5 shrink-0 text-minor" />
              Supervisor Coaching & Action Plans
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-major-soft px-2.5 py-0.5 text-[10px] font-bold text-major">
              <Share2 className="h-3 w-3 text-minor" /> Shareable or Private
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Send coaching action plans directly to a sales rep&apos;s dashboard, or uncheck sharing to keep internal management notes private.
          </p>
        </div>

        <select
          value={filterRepId}
          onChange={(e) => setFilterRepId(e.target.value)}
          className="min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-major focus:border-minor focus:outline-none"
        >
          <option value="all">Filter Log: All Reps ({notes.length})</option>
          {reps.map((r) => (
            <option key={r.rep_id} value={r.rep_id}>
              {r.full_name}
            </option>
          ))}
        </select>
      </div>

      {/* Add Coaching Note Form */}
      <form
        onSubmit={handleAddNote}
        className="mt-4 grid min-w-0 grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-2 sm:p-4 lg:grid-cols-3"
      >
        <div className="min-w-0">
          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
            Sales Representative *
          </label>
          <select
            required
            value={repId}
            onChange={(e) => setRepId(e.target.value)}
            className="min-w-0 w-full max-w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-major focus:border-minor focus:outline-none"
          >
            <option value="">Select Sales Rep...</option>
            {reps.map((r) => (
              <option key={r.rep_id} value={r.rep_id}>
                {r.full_name} ({r.region_name ?? 'Unassigned'})
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
            Coaching Category
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as CoachingCategory)}
            className="min-w-0 w-full max-w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-major focus:border-minor focus:outline-none"
          >
            {(Object.keys(CATEGORY_LABELS) as CoachingCategory[]).map((key) => (
              <option key={key} value={key}>
                {CATEGORY_LABELS[key]}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
            Next Check-In Date (Optional)
          </label>
          <input
            type="date"
            value={nextReviewDate}
            onChange={(e) => setNextReviewDate(e.target.value)}
            className="min-w-0 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-major focus:border-minor focus:outline-none"
          />
        </div>

        <div className="sm:col-span-2 lg:col-span-3">
          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
            Current Performance Assessment
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'exceeding', label: 'Exceeding Target' },
                { id: 'on_track', label: 'On Track' },
                { id: 'needs_support', label: 'Needs Support' },
              ] as { id: CoachingRating; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRating(opt.id)}
                className={`min-h-[42px] rounded-xl px-2.5 py-2 text-xs font-bold transition ${
                  rating === opt.id
                    ? opt.id === 'needs_support'
                      ? 'bg-minor text-white'
                      : 'bg-major text-white'
                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-major-soft'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="min-w-0 sm:col-span-1 lg:col-span-1">
          <input
            value={strengths}
            onChange={(e) => setStrengths(e.target.value)}
            placeholder="Strengths observed (optional)"
            className="min-w-0 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-major focus:border-minor focus:outline-none"
          />
        </div>

        <div className="min-w-0 sm:col-span-1 lg:col-span-2">
          <input
            value={improvementAreas}
            onChange={(e) => setImprovementAreas(e.target.value)}
            placeholder="Improvement areas (e.g., handling merchant fee objections, 3:00 LT punctuality)"
            className="min-w-0 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-major focus:border-minor focus:outline-none"
          />
        </div>

        <textarea
          required
          rows={2}
          value={actionItems}
          onChange={(e) => setActionItems(e.target.value)}
          placeholder="Agreed coaching action items & follow-up goals *"
          className="min-w-0 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-major focus:border-minor focus:outline-none sm:col-span-2 lg:col-span-3"
        />

        {/* Share with Rep Toggle */}
        <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-major/20 bg-white px-3.5 py-2.5 text-xs text-major sm:col-span-2 lg:col-span-3">
          <input
            type="checkbox"
            checked={shareWithRep}
            onChange={(e) => setShareWithRep(e.target.checked)}
            className="h-4 w-4 shrink-0 accent-minor"
          />
          <span>
            <strong>Share with Sales Rep &amp; Send Alert</strong> — displays this coaching note on the rep&apos;s Overview dashboard and alerts their Notification Bell. (Uncheck to keep Private.)
          </span>
        </label>

        <div className="flex justify-end sm:col-span-2 lg:col-span-3">
          <button
            type="submit"
            disabled={saving}
            className={`inline-flex min-h-[46px] w-full items-center justify-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50 sm:w-auto ${
              shareWithRep ? 'bg-minor hover:bg-minor-dark' : 'bg-major hover:bg-major-dark'
            }`}
          >
            <Plus className="h-4 w-4" />
            {saving
              ? 'Saving...'
              : shareWithRep
              ? 'Send Coaching Plan to Rep'
              : 'Save Private Coaching Note'}
          </button>
        </div>
      </form>

      {feedback && (
        <div
          className={`mt-3 flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold ${
            feedback.kind === 'major'
              ? 'bg-major-soft text-major'
              : 'bg-minor-soft text-minor-dark'
          }`}
        >
          {feedback.kind === 'major' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-major" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-minor" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Coaching Log History */}
      <div className="mt-5">
        {loading ? (
          <p className="py-6 text-center text-xs text-slate-500">Loading coaching log...</p>
        ) : visibleNotes.length === 0 ? (
          <p className="rounded-xl bg-slate-50 py-6 text-center text-xs text-slate-500">
            No coaching notes recorded yet for this selection.
          </p>
        ) : (
          <div className="space-y-3">
            {visibleNotes.map((note) => {
              const dual = formatDualEthiopianClock(note.created_at);
              const badge = RATING_LABELS[note.rating] ?? RATING_LABELS.on_track;
              const isShared = Boolean(note.shared_with_rep);
              const canModify =
                profile.role === 'bd_manager' || note.author_id === profile.id;

              return (
                <div
                  key={note.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-major">
                          {note.rep?.full_name ?? 'Sales Rep'}
                        </span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.style}`}>
                          {badge.label}
                        </span>
                        <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          {CATEGORY_LABELS[note.category]}
                        </span>
                        {isShared ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-minor-soft px-2 py-0.5 text-[10px] font-bold text-minor-dark">
                            <Share2 className="h-3 w-3" /> Shared with Rep
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                            <Lock className="h-3 w-3" /> Private Only
                          </span>
                        )}
                        {note.rep_acknowledged_at && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-major-soft px-2 py-0.5 text-[10px] font-bold text-major">
                            <CheckCircle2 className="h-3 w-3 text-minor" /> Rep Confirmed
                          </span>
                        )}
                      </div>

                      {note.strengths && (
                        <p className="mt-1.5 text-xs text-slate-700">
                          <strong className="text-major">Strengths:</strong> {note.strengths}
                        </p>
                      )}
                      {note.improvement_areas && (
                        <p className="mt-1 text-xs text-slate-700">
                          <strong className="text-minor-dark">Improvement Areas:</strong>{' '}
                          {note.improvement_areas}
                        </p>
                      )}
                      <p className="mt-1.5 rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-xs text-major">
                        <strong>Action Items:</strong> {note.action_items}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                        <span>Logged by {note.author?.full_name ?? 'Supervisor'}</span>
                        <span>
                          {dual.ethiopian} · {new Date(note.created_at).toLocaleDateString()}
                        </span>
                        {note.next_review_date && (
                          <span className="inline-flex items-center gap-1 font-semibold text-minor-dark">
                            <CalendarClock className="h-3 w-3" /> Next Review: {note.next_review_date}
                          </span>
                        )}
                      </div>
                    </div>

                    {canModify && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={togglingId === note.id}
                          onClick={() => void handleToggleShare(note)}
                          className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition disabled:opacity-50 ${
                            isShared
                              ? 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-100'
                              : 'bg-minor text-white hover:bg-minor-dark'
                          }`}
                        >
                          {isShared ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5" /> Make Private
                            </>
                          ) : (
                            <>
                              <Share2 className="h-3.5 w-3.5" /> Share with Rep
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={deletingId === note.id}
                          onClick={() => void handleDeleteNote(note.id)}
                          aria-label="Delete coaching note"
                          className="rounded-lg p-2 text-slate-400 hover:bg-minor-soft hover:text-minor-dark disabled:opacity-40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}