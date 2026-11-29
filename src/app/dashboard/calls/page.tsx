'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Video, PhoneIncoming, PhoneOff, Clock, CheckCircle2, AlertTriangle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatDualEthiopianClock } from '@/lib/geo';
import type { IssuePriority, Profile, VideoCallRecord } from '@/types/database';

function formatSeconds(secs: number | null): string {
  if (!secs || secs <= 0) return '—';
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export default function VideoCallsPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [calls, setCalls] = useState<VideoCallRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Sales Rep Request Call form
  const [topic, setTopic] = useState('');
  const [priority, setPriority] = useState<IssuePriority>('normal');
  const [requesting, setRequesting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Manager Decline note
  const [declineNotes, setDeclineNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    const [{ data: prof }, { data: callRows }] = await Promise.all([
      supabase.from('profiles').select('*, locations(*)').eq('id', user.id).single(),
      supabase
        .from('video_calls')
        .select(
          '*, rep:profiles!video_calls_rep_id_fkey(full_name, email), answerer:profiles!video_calls_answered_by_fkey(full_name, email)'
        )
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

    setProfile((prof ?? null) as unknown as Profile | null);
    setCalls((callRows ?? []) as unknown as VideoCallRecord[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();

    const supabase = createClient();
    const channel = supabase
      .channel('video-calls-hub')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'video_calls' },
        () => {
          void loadData();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadData]);

  async function handleRequestCall(e: React.FormEvent) {
    e.preventDefault();
    setRequesting(true);
    setErrorMsg(null);

    const supabase = createClient();
    const { data, error } = await supabase.rpc('request_video_call', {
      p_topic: topic.trim(),
      p_priority: priority,
    });

    if (error || !data) {
      setErrorMsg(error?.message ?? 'Could not start video call request.');
      setRequesting(false);
      return;
    }

    const callId = String(data);
    setTopic('');
    setRequesting(false);
    router.push(`/dashboard/call/${callId}`);
  }

  async function handleJoinCall(callId: string) {
    setBusyId(callId);
    const supabase = createClient();
    await supabase.rpc('respond_video_call', {
      p_call_id: callId,
      p_action: 'accept',
      p_note: null,
    });
    setBusyId(null);
    router.push(`/dashboard/call/${callId}`);
  }

  async function handleDeclineCall(callId: string) {
    setBusyId(callId);
    const supabase = createClient();
    await supabase.rpc('respond_video_call', {
      p_call_id: callId,
      p_action: 'decline',
      p_note: declineNotes[callId]?.trim() || null,
    });
    setBusyId(null);
    void loadData();
  }

  if (loading || !profile) {
    return <div className="py-16 text-center text-sm text-slate-500">Loading video support...</div>;
  }

  const isManager = profile.role === 'sales_supervisor' || profile.role === 'bd_manager';
  const liveQueue = calls.filter((c) => c.status === 'ringing' || c.status === 'active');

  return (
    <div className="space-y-6">
      {/* Sales Rep: Request Live Video Support */}
      {!isManager && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-minor-soft text-minor">
              <Video className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-lg font-bold text-major">Request Live Video Support</h1>
              <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">
                Need live coaching, merchant guidance, or to show an on-site issue? Send a request and your Sales Supervisor or BD Manager can join right inside this platform.
              </p>
            </div>
          </div>

          <form
            onSubmit={handleRequestCall}
            className="mt-4 space-y-3.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
          >
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-600">
                What do you need help with? *
              </label>
              <input
                required
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g., Hotel manager has settlement questions — need supervisor advice"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-major focus:border-minor focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setPriority('normal')}
                className={`min-h-[46px] rounded-xl px-3 py-2 text-xs font-bold transition ${
                  priority === 'normal'
                    ? 'bg-major text-white'
                    : 'border border-slate-300 bg-white text-slate-700'
                }`}
              >
                Normal Request
              </button>
              <button
                type="button"
                onClick={() => setPriority('urgent')}
                className={`min-h-[46px] rounded-xl px-3 py-2 text-xs font-bold transition ${
                  priority === 'urgent'
                    ? 'bg-minor text-white'
                    : 'border border-slate-300 bg-white text-slate-700'
                }`}
              >
                Urgent — Live With Merchant
              </button>
            </div>

            {errorMsg && (
              <div className="flex items-center gap-2 rounded-xl bg-minor-soft p-3 text-xs font-semibold text-minor-dark">
                <AlertTriangle className="h-4 w-4 shrink-0 text-minor" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={requesting}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-minor px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-minor-dark disabled:opacity-50"
            >
              <Video className="h-4 w-4" />
              {requesting ? 'Opening Video Room...' : 'Start & Request Video Call'}
            </button>
          </form>
        </section>
      )}

      {/* Live Queue (Ringing / Active Calls) */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-major sm:text-lg">
              <PhoneIncoming className="h-5 w-5 text-minor" />
              {isManager ? 'Live Video Call Requests' : 'My Active Video Call'}
            </h2>
            <p className="text-xs text-slate-500">
              {isManager
                ? 'Join a ringing call in 1 tap, or join an active call for 3-way escalation.'
                : 'Re-enter your active or ringing video room anytime.'}
            </p>
          </div>
          <span className="rounded-full bg-major-soft px-3 py-1 text-xs font-bold text-major">
            {liveQueue.length} Live
          </span>
        </div>

        {liveQueue.length === 0 ? (
          <p className="mt-4 rounded-xl bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
            No active or ringing video calls right now.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {liveQueue.map((call) => {
              const dual = formatDualEthiopianClock(call.created_at);
              return (
                <div
                  key={call.id}
                  className="rounded-xl border-2 border-minor/40 bg-minor-soft/30 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-major">
                          {call.rep?.full_name ?? 'Sales Rep'}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            call.status === 'active'
                              ? 'bg-major text-white'
                              : 'bg-minor text-white'
                          }`}
                        >
                          {call.status}
                        </span>
                        {call.priority === 'urgent' && (
                          <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                            Urgent
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs font-semibold text-major">{call.topic}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Requested at {dual.ethiopian} ({dual.gregorian})
                      </p>
                    </div>

                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:items-end">
                      <button
                        type="button"
                        disabled={busyId === call.id}
                        onClick={() =>
                          isManager
                            ? void handleJoinCall(call.id)
                            : router.push(`/dashboard/call/${call.id}`)
                        }
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-major px-4 py-2 text-xs font-bold text-white hover:bg-major-dark disabled:opacity-50"
                      >
                        <Video className="h-4 w-4" />
                        {isManager
                          ? call.status === 'ringing'
                            ? 'Accept & Join Call'
                            : 'Join 3-Way Call'
                          : 'Enter Call Room'}
                      </button>

                      {isManager && call.status === 'ringing' && (
                        <div className="flex w-full gap-1.5 sm:w-64">
                          <input
                            type="text"
                            value={declineNotes[call.id] ?? ''}
                            onChange={(e) =>
                              setDeclineNotes((prev) => ({ ...prev, [call.id]: e.target.value }))
                            }
                            placeholder="Decline note (optional)..."
                            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-major"
                          />
                          <button
                            type="button"
                            disabled={busyId === call.id}
                            onClick={() => void handleDeclineCall(call.id)}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-minor px-3 py-1.5 text-xs font-bold text-white hover:bg-minor-dark disabled:opacity-50"
                          >
                            <PhoneOff className="h-3.5 w-3.5" /> Decline
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Call History Log */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
        <h2 className="flex items-center gap-2 text-base font-bold text-major sm:text-lg">
          <Clock className="h-5 w-5 text-minor" /> Video Call History
        </h2>

        {calls.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">No video calls recorded yet.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {calls.map((c) => {
              const dual = formatDualEthiopianClock(c.created_at);
              return (
                <div
                  key={c.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-major">
                          {c.rep?.full_name ?? 'Sales Rep'}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold capitalize ${
                            c.status === 'ended' || c.status === 'active'
                              ? 'bg-major-soft text-major'
                              : 'bg-minor-soft text-minor-dark'
                          }`}
                        >
                          {c.status}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500">
                          Duration: {formatSeconds(c.duration_seconds)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-700">{c.topic}</p>
                      {c.answerer && (
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          Handled by: <strong className="text-major">{c.answerer.full_name}</strong>
                        </p>
                      )}
                      {c.resolution_note && (
                        <p className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-major-soft/70 px-2.5 py-1.5 text-xs text-major">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-major" />
                          <span>
                            <strong>Resolution:</strong> {c.resolution_note}
                          </span>
                        </p>
                      )}
                      {c.decline_note && (
                        <p className="mt-1.5 rounded-lg bg-minor-soft px-2.5 py-1.5 text-xs text-minor-dark">
                          <strong>Decline Note:</strong> {c.decline_note}
                        </p>
                      )}
                    </div>

                    <div className="text-right text-[11px] text-slate-500">
                      <div className="font-bold text-minor-dark">{dual.ethiopian}</div>
                      <div>{new Date(c.created_at).toLocaleDateString()}</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}