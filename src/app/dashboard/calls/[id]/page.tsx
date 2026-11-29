'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import VideoCallRoom from '@/components/VideoCallRoom';
import type { Profile, VideoCallRecord } from '@/types/database';

export default function ActiveVideoCallPage() {
  const params = useParams<{ id: string }>();
  const callId = Array.isArray(params.id) ? params.id[0] : params.id;

  const [profile, setProfile] = useState<Profile | null>(null);
  const [call, setCall] = useState<VideoCallRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadCallRoom() {
      if (!callId) return;
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        if (active) {
          setErrorMsg('Please sign in again to join this call.');
          setLoading(false);
        }
        return;
      }

      const [{ data: prof, error: profErr }, { data: callRow, error: callErr }] =
        await Promise.all([
          supabase.from('profiles').select('*, locations(*)').eq('id', user.id).single(),
          supabase
            .from('video_calls')
            .select(
              '*, rep:profiles!video_calls_rep_id_fkey(full_name, email), answerer:profiles!video_calls_answered_by_fkey(full_name, email)'
            )
            .eq('id', callId)
            .single(),
        ]);

      if (!active) return;

      if (profErr || !prof) {
        setErrorMsg('Profile not found.');
        setLoading(false);
        return;
      }

      if (callErr || !callRow) {
        setErrorMsg('Video call room not found or you do not have permission to join it.');
        setLoading(false);
        return;
      }

      const typedProfile = prof as unknown as Profile;
      const typedCall = callRow as unknown as VideoCallRecord;

      // If a Supervisor or BD Manager opens a ringing call directly, mark it active
      if (
        (typedProfile.role === 'sales_supervisor' || typedProfile.role === 'bd_manager') &&
        typedCall.status === 'ringing'
      ) {
        await supabase.rpc('respond_video_call', {
          p_call_id: typedCall.id,
          p_action: 'accept',
          p_note: null,
        });
        typedCall.status = 'active';
      }

      setProfile(typedProfile);
      setCall(typedCall);
      setLoading(false);
    }

    void loadCallRoom();
    return () => {
      active = false;
    };
  }, [callId]);

  if (loading) {
    return (
      <div className="py-16 text-center text-sm text-slate-500">
        Preparing secure EthSwitch video room...
      </div>
    );
  }

  if (errorMsg || !profile || !call) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-minor bg-white p-6 text-center shadow-sm">
        <p className="font-bold text-major">Cannot Join Video Call</p>
        <p className="mt-1 text-xs text-slate-600">{errorMsg ?? 'Unknown call room error.'}</p>
        <Link
          href="/dashboard/calls"
          className="mt-4 inline-block rounded-xl bg-major px-4 py-2 text-xs font-bold text-white"
        >
          Back to Video Calls
        </Link>
      </div>
    );
  }

  return <VideoCallRoom initialCall={call} profile={profile} />;
}