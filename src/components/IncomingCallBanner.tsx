'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { PhoneIncoming, PhoneOff, Video, ArrowRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { UserRole, VideoCallRecord } from '@/types/database';

export default function IncomingCallBanner({
  role,
  userId,
}: {
  role: UserRole;
  userId: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [liveCalls, setLiveCalls] = useState<VideoCallRecord[]>([]);
  const [declineTargetId, setDeclineTargetId] = useState<string | null>(null);
  const [declineNote, setDeclineNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const isManager = role === 'sales_supervisor' || role === 'bd_manager';
  const insideCallRoom = pathname.startsWith('/dashboard/call/');

  const fetchLiveCalls = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('video_calls')
      .select(
        '*, rep:profiles!video_calls_rep_id_fkey(full_name, email), answerer:profiles!video_calls_answered_by_fkey(full_name, email)'
      )
      .in('status', ['ringing', 'active'])
      .order('created_at', { ascending: false })
      .limit(5);

    setLiveCalls((data ?? []) as unknown as VideoCallRecord[]);
  }, []);

  useEffect(() => {
    void fetchLiveCalls();

    const supabase = createClient();
    const channel = supabase
      .channel(`video-calls-watch-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'video_calls' },
        () => {
          void fetchLiveCalls();
        }
      )
      .subscribe();

    // Fallback polling every 10s so incoming calls are never missed on flaky mobile data
    const interval = setInterval(() => {
      void fetchLiveCalls();
    }, 10000);

    return () => {
      clearInterval(interval);
      void supabase.removeChannel(channel);
    };
  }, [fetchLiveCalls, userId]);

  if (insideCallRoom || liveCalls.length === 0) {
    return null;
  }

  async function handleAccept(call: VideoCallRecord) {
    setBusyId(call.id);
    const supabase = createClient();
    await supabase.rpc('respond_video_call', {
      p_call_id: call.id,
      p_action: 'accept',
      p_note: null,
    });
    setBusyId(null);
    router.push(`/dashboard/call/${call.id}`);
  }

  async function handleDecline(callId: string) {
    setBusyId(callId);
    const supabase = createClient();
    await supabase.rpc('respond_video_call', {
      p_call_id: callId,
      p_action: 'decline',
      p_note: declineNote.trim() || null,
    });
    setBusyId(null);
    setDeclineTargetId(null);
    setDeclineNote('');
    void fetchLiveCalls();
  }

  // Sales Rep view: quick return bar if they have a live or ringing call
  if (!isManager) {
    const myCall = liveCalls.find((c) => c.rep_id === userId);
    if (!myCall) return null;

    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-minor bg-major p-3.5 text-white shadow-md">
        <div className="flex items-center gap-2.5 text-xs">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-minor text-white">
            <Video className="h-4 w-4 animate-pulse" />
          </span>
          <div>
            <p className="font-bold">
              {myCall.status === 'active'
                ? 'Your Video Support Call is Live'
                : 'Waiting for Supervisor / BD Manager to join...'}
            </p>
            <p className="text-slate-300">{myCall.topic}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => router.push(`/dashboard/call/${myCall.id}`)}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-minor px-4 py-2 text-xs font-bold text-white hover:bg-minor-dark"
        >
          Return to Call <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  // Supervisor & BD Manager view: live incoming ringing & active calls
  return (
    <div className="mb-4 space-y-2.5">
      {liveCalls.map((call) => {
        const isRinging = call.status === 'ringing';
        const showDeclineBox = declineTargetId === call.id;

        return (
          <div
            key={call.id}
            className={`rounded-2xl border-2 p-4 shadow-md ${
              isRinging
                ? 'border-minor bg-major text-white'
                : 'border-major/30 bg-white text-major'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    isRinging ? 'bg-minor text-white' : 'bg-major-soft text-major'
                  }`}
                >
                  <PhoneIncoming className={`h-5 w-5 ${isRinging ? 'animate-bounce' : ''}`} />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold">
                      {isRinging
                        ? `Incoming Video Call: ${call.rep?.full_name ?? 'Sales Rep'}`
                        : `Active Video Call: ${call.rep?.full_name ?? 'Sales Rep'}`}
                    </span>
                    {call.priority === 'urgent' && (
                      <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                        Urgent
                      </span>
                    )}
                  </div>
                  <p className={`mt-0.5 text-xs ${isRinging ? 'text-slate-200' : 'text-slate-600'}`}>
                    Topic: {call.topic}
                  </p>
                </div>
              </div>

              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                <button
                  type="button"
                  disabled={busyId === call.id}
                  onClick={() => void handleAccept(call)}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-minor px-4 py-2 text-xs font-bold text-white hover:bg-minor-dark disabled:opacity-50 sm:flex-none"
                >
                  <Video className="h-4 w-4" />
                  {busyId === call.id
                    ? 'Opening...'
                    : isRinging
                    ? 'Accept & Join'
                    : 'Join Call'}
                </button>

                {isRinging && (
                  <button
                    type="button"
                    disabled={busyId === call.id}
                    onClick={() =>
                      setDeclineTargetId(showDeclineBox ? null : call.id)
                    }
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50 sm:flex-none"
                  >
                    <PhoneOff className="h-4 w-4" /> Decline
                  </button>
                )}
              </div>
            </div>

            {showDeclineBox && (
              <div className="mt-3 flex flex-col gap-2 border-t border-white/15 pt-3 sm:flex-row">
                <input
                  type="text"
                  value={declineNote}
                  onChange={(e) => setDeclineNote(e.target.value)}
                  placeholder="Optional note for rep (e.g., In a meeting, calling back in 10 min)..."
                  className="min-w-0 flex-1 rounded-xl border border-white/20 bg-white px-3 py-2 text-xs text-major focus:border-minor focus:outline-none"
                />
                <button
                  type="button"
                  disabled={busyId === call.id}
                  onClick={() => void handleDecline(call.id)}
                  className="min-h-[40px] rounded-xl bg-white px-4 py-2 text-xs font-bold text-major hover:bg-minor-soft disabled:opacity-50"
                >
                  Confirm Decline
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}