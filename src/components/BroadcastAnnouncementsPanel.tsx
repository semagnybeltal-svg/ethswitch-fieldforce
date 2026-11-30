'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Megaphone,
  CheckCircle2,
  Send,
  Plus,
  X,
  Eye,
  Archive,
  AlertTriangle,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatDualEthiopianClock } from '@/lib/geo';
import { useLanguage } from '@/contexts/LanguageContext';
import type {
  AnnouncementAudience,
  BroadcastAnnouncementRecord,
  IssuePriority,
  Profile,
  RepLatestStatus,
} from '@/types/database';

const AUDIENCE_LABELS: Record<AnnouncementAudience, string> = {
  all: 'All Sales Reps',
  addis: 'Addis Ababa Only',
  regional: 'Regional Hubs Only',
  my_team: 'My Supervised Team',
};

export default function BroadcastAnnouncementsPanel({
  profile,
  monitoredReps = [],
}: {
  profile: Profile;
  monitoredReps?: RepLatestStatus[];
}) {
  const { t } = useLanguage();
  const isManager = profile.role === 'sales_supervisor' || profile.role === 'bd_manager';
  const isBdManager = profile.role === 'bd_manager';

  const [items, setItems] = useState<BroadcastAnnouncementRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [showComposer, setShowComposer] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [priority, setPriority] = useState<IssuePriority>('normal');
  const [audience, setAudience] = useState<AnnouncementAudience>(
    isBdManager ? 'all' : 'my_team'
  );
  const [publishing, setPublishing] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'major' | 'minor'; text: string } | null>(null);

  const [ackingId, setAckingId] = useState<string | null>(null);
  const [archivingId, setArchivingId] = useState<string | null>(null);
  const [expandedReceiptsId, setExpandedReceiptsId] = useState<string | null>(null);

  const loadAnnouncements = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('broadcast_announcements')
      .select(
        '*, author:profiles!broadcast_announcements_author_id_fkey(full_name, role), reads:announcement_reads(announcement_id, user_id, read_at, reader:profiles!announcement_reads_user_id_fkey(full_name, email))'
      )
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(10);

    setItems((data ?? []) as unknown as BroadcastAnnouncementRecord[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadAnnouncements();

    const supabase = createClient();
    const channel = supabase
      .channel(`broadcast-announcements-${profile.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'broadcast_announcements' },
        () => {
          void loadAnnouncements();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'announcement_reads' },
        () => {
          void loadAnnouncements();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadAnnouncements, profile.id]);

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    setPublishing(true);
    setFeedback(null);

    const supabase = createClient();
    const { error } = await supabase.rpc('publish_broadcast_announcement', {
      p_title: title.trim(),
      p_body: body.trim(),
      p_priority: priority,
      p_target_audience: isBdManager ? audience : 'my_team',
    });

    setPublishing(false);
    if (error) {
      setFeedback({ kind: 'minor', text: error.message });
      return;
    }

    setTitle('');
    setBody('');
    setPriority('normal');
    setShowComposer(false);
    setFeedback({
      kind: 'major',
      text: 'Broadcast sent! Targeted sales reps received an instant alert.',
    });
    void loadAnnouncements();
  }

  async function handleAcknowledge(annId: string) {
    setAckingId(annId);
    const supabase = createClient();
    const { error } = await supabase.rpc('acknowledge_announcement', {
      p_announcement_id: annId,
    });
    setAckingId(null);
    if (error) {
      setFeedback({ kind: 'minor', text: error.message });
      return;
    }
    void loadAnnouncements();
  }

  async function handleArchive(annId: string) {
    setArchivingId(annId);
    const supabase = createClient();
    const { error } = await supabase.rpc('archive_announcement', {
      p_announcement_id: annId,
    });
    setArchivingId(null);
    if (error) {
      setFeedback({ kind: 'minor', text: error.message });
      return;
    }
    void loadAnnouncements();
  }

  function getTargetedReps(ann: BroadcastAnnouncementRecord): RepLatestStatus[] {
    if (ann.target_audience === 'addis') {
      return monitoredReps.filter((r) => r.region_name === 'Addis Ababa');
    }
    if (ann.target_audience === 'regional') {
      return monitoredReps.filter((r) => r.region_name !== 'Addis Ababa');
    }
    return monitoredReps;
  }

  if (loading) return null;
  if (!isManager && items.length === 0) return null;

  const unreadCount = !isManager
    ? items.filter((ann) => !(ann.reads ?? []).some((r) => r.user_id === profile.id)).length
    : 0;

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-major-soft text-major">
            <Megaphone className="h-5 w-5 text-minor" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-extrabold text-major sm:text-base">
                {t('broadcastTitle')}
              </h2>
              {!isManager && unreadCount > 0 && (
                <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold text-white">
                  {unreadCount} New
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {isManager ? t('broadcastSubMgr') : t('broadcastSubRep')}
            </p>
          </div>
        </div>

        {isManager && (
          <button
            type="button"
            onClick={() => setShowComposer((prev) => !prev)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-major px-3.5 py-2 text-xs font-bold text-white hover:bg-major-dark"
          >
            {showComposer ? (
              <>
                <X className="h-4 w-4" /> {t('broadcastCancelBtn')}
              </>
            ) : (
              <>
                <Plus className="h-4 w-4 text-minor" /> {t('broadcastNewBtn')}
              </>
            )}
          </button>
        )}
      </div>

      {/* Manager Broadcast Composer */}
      {isManager && showComposer && (
        <form
          onSubmit={handlePublish}
          className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4"
        >
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Announcement Headline * (e.g., New Hotel Campaign Priority This Week)"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-major focus:border-minor focus:outline-none"
          />

          <textarea
            required
            rows={2}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write clear instructions for your field sales team *"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-major focus:border-minor focus:outline-none"
          />

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPriority('normal')}
                className={`min-h-[42px] rounded-xl px-3 py-2 text-xs font-bold ${
                  priority === 'normal'
                    ? 'bg-major text-white'
                    : 'border border-slate-300 bg-white text-slate-700'
                }`}
              >
                {t('broadcastNormal')}
              </button>
              <button
                type="button"
                onClick={() => setPriority('urgent')}
                className={`min-h-[42px] rounded-xl px-3 py-2 text-xs font-bold ${
                  priority === 'urgent'
                    ? 'bg-minor text-white'
                    : 'border border-slate-300 bg-white text-slate-700'
                }`}
              >
                {t('broadcastUrgent')}
              </button>
            </div>

            {isBdManager ? (
              <select
                value={audience}
                onChange={(e) => setAudience(e.target.value as AnnouncementAudience)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-major focus:border-minor focus:outline-none"
              >
                <option value="all">Target: All Sales Reps</option>
                <option value="addis">Target: Addis Ababa Only</option>
                <option value="regional">Target: Regional Hubs Only</option>
              </select>
            ) : (
              <div className="flex items-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600">
                Target: My Supervised Team
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={publishing}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-minor px-5 py-2.5 text-xs font-bold text-white hover:bg-minor-dark disabled:opacity-50 sm:w-auto"
            >
              <Send className="h-3.5 w-3.5" />
              {publishing ? t('broadcastSending') : t('broadcastPostBtn')}
            </button>
          </div>
        </form>
      )}

      {feedback && (
        <div
          className={`mt-3 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold ${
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

      {/* Active Announcements List */}
      {items.length === 0 ? (
        <p className="mt-4 rounded-xl bg-slate-50 px-4 py-5 text-center text-xs text-slate-500">
          {t('broadcastEmpty')}
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {items.map((ann) => {
            const reads = ann.reads ?? [];
            const iHaveRead = reads.some((r) => r.user_id === profile.id);
            const dual = formatDualEthiopianClock(ann.created_at);
            const canArchive = isBdManager || ann.author_id === profile.id;

            const targetedReps = isManager ? getTargetedReps(ann) : [];
            const readUserIds = new Set(reads.map((r) => r.user_id));
            const confirmedReps = targetedReps.filter((r) => readUserIds.has(r.rep_id));
            const pendingReps = targetedReps.filter((r) => !readUserIds.has(r.rep_id));
            const isExpanded = expandedReceiptsId === ann.id;

            return (
              <div
                key={ann.id}
                className={`rounded-xl border p-3.5 ${
                  ann.priority === 'urgent' && !iHaveRead && !isManager
                    ? 'border-2 border-minor bg-minor-soft/45'
                    : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {ann.priority === 'urgent' && (
                        <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                          {t('broadcastUrgent')}
                        </span>
                      )}
                      <span className="text-sm font-extrabold text-major">{ann.title}</span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 border border-slate-200">
                        {AUDIENCE_LABELS[ann.target_audience]}
                      </span>
                    </div>
                    <p className="mt-1 whitespace-pre-line text-xs text-slate-700">{ann.body}</p>
                    <p className="mt-1.5 text-[11px] text-slate-400">
                      {ann.author?.full_name ?? 'Management'} · {dual.ethiopian} (
                      {new Date(ann.created_at).toLocaleDateString()})
                    </p>
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap items-center gap-2">
                    {!isManager && (
                      <button
                        type="button"
                        disabled={iHaveRead || ackingId === ann.id}
                        onClick={() => void handleAcknowledge(ann.id)}
                        className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition disabled:opacity-80 ${
                          iHaveRead
                            ? 'bg-major-soft text-major'
                            : 'bg-major text-white hover:bg-major-dark'
                        }`}
                      >
                        <CheckCircle2 className="h-4 w-4 text-minor" />
                        {iHaveRead
                          ? t('broadcastAcked')
                          : ackingId === ann.id
                          ? '...'
                          : t('broadcastAck')}
                      </button>
                    )}

                    {isManager && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedReceiptsId(isExpanded ? null : ann.id)
                          }
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-major/25 bg-white px-3 py-1.5 text-xs font-bold text-major hover:bg-major-soft"
                        >
                          <Eye className="h-3.5 w-3.5 text-minor" />
                          <span>
                            {confirmedReps.length} / {targetedReps.length} {t('broadcastAcked')}
                          </span>
                        </button>

                        {canArchive && (
                          <button
                            type="button"
                            disabled={archivingId === ann.id}
                            onClick={() => void handleArchive(ann.id)}
                            title="Hide announcement"
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-minor-soft hover:text-minor-dark disabled:opacity-50"
                          >
                            <Archive className="h-3.5 w-3.5" /> {t('broadcastArchive')}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Expandable Manager Read-Receipt Breakdown */}
                {isManager && isExpanded && (
                  <div className="mt-3 grid gap-3 border-t border-slate-200 pt-3 text-xs sm:grid-cols-2">
                    <div className="rounded-lg bg-white p-2.5">
                      <p className="font-bold text-major">
                        {t('broadcastReceipts')} ({confirmedReps.length})
                      </p>
                      {confirmedReps.length === 0 ? (
                        <p className="mt-1 text-[11px] text-slate-400">No confirmations yet.</p>
                      ) : (
                        <ul className="mt-1.5 space-y-1 text-[11px] text-slate-700">
                          {confirmedReps.map((r) => (
                            <li key={r.rep_id} className="flex items-center gap-1.5">
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-major" />
                              <span>{r.full_name}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="rounded-lg bg-white p-2.5">
                      <p className="font-bold text-minor-dark">
                        {t('broadcastPending')} ({pendingReps.length})
                      </p>
                      {pendingReps.length === 0 ? (
                        <p className="mt-1 text-[11px] text-major font-semibold">
                          Everyone has confirmed!
                        </p>
                      ) : (
                        <ul className="mt-1.5 space-y-1 text-[11px] text-slate-600">
                          {pendingReps.map((r) => (
                            <li key={r.rep_id}>• {r.full_name}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}