'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  SwitchCamera,
  PhoneOff,
  Users,
  Clock,
  AlertTriangle,
  Wifi,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { Profile, VideoCallRecord } from '@/types/database';

interface PeerMedia {
  peerId: string;
  name: string;
  role: string;
  stream: MediaStream;
}

interface PeerConnectionMap {
  [peerId: string]: RTCPeerConnection;
}

interface PendingIceMap {
  [peerId: string]: RTCIceCandidateInit[];
}

interface PeerMetaMap {
  [peerId: string]: { name: string; role: string };
}

type SupabaseBrowserClient = ReturnType<typeof createClient>;
type RealtimeChannelType = ReturnType<SupabaseBrowserClient['channel']>;

interface SignalPayload {
  type: 'peer-join' | 'peer-hello' | 'offer' | 'answer' | 'ice' | 'peer-leave';
  from: string;
  to?: string;
  name?: string;
  role?: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

function getIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];

  const turnUrl = process.env.NEXT_PUBLIC_TURN_URL;
  const turnUser = process.env.NEXT_PUBLIC_TURN_USERNAME;
  const turnCred = process.env.NEXT_PUBLIC_TURN_CREDENTIAL;

  if (turnUrl && turnUser && turnCred) {
    servers.push({
      urls: turnUrl,
      username: turnUser,
      credential: turnCred,
    });
  }

  return servers;
}

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function RemoteVideoTile({ peer }: { peer: PeerMedia }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.srcObject = peer.stream;
    el.play().catch(() => {});
  }, [peer.stream]);

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-2xl border-2 border-minor/50 bg-major shadow-md">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        className="h-full w-full object-cover"
      />
      <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-major/85 px-3 py-1 text-xs font-bold text-white backdrop-blur-xs">
        <span className="h-2 w-2 rounded-full bg-minor" />
        <span>{peer.name}</span>
        <span className="text-[10px] font-medium capitalize text-slate-300">
          ({peer.role.replace('_', ' ')})
        </span>
      </div>
    </div>
  );
}

export default function VideoCallRoom({
  initialCall,
  profile,
}: {
  initialCall: VideoCallRecord;
  profile: Profile;
}) {
  const router = useRouter();
  const isManager = profile.role === 'sales_supervisor' || profile.role === 'bd_manager';

  const [call, setCall] = useState<VideoCallRecord>(initialCall);
  const [remotePeers, setRemotePeers] = useState<PeerMedia[]>([]);
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [resolutionNote, setResolutionNote] = useState(initialCall.resolution_note ?? '');
  const [ending, setEnding] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pcsRef = useRef<PeerConnectionMap>({});
  const pendingIceRef = useRef<PendingIceMap>({});
  const peerMetaRef = useRef<PeerMetaMap>({});
  const channelRef = useRef<RealtimeChannelType | null>(null);

  const myId = profile.id;
  const myName = profile.full_name;
  const myRole = profile.role;

  // Live call duration timer
  useEffect(() => {
    if (call.status !== 'active' && remotePeers.length === 0) return;
    const t = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(t);
  }, [call.status, remotePeers.length]);

  const sendSignal = useCallback((payload: SignalPayload) => {
    const ch = channelRef.current;
    if (!ch) return;
    void ch.send({
      type: 'broadcast',
      event: 'signal',
      payload,
    });
  }, []);

  const removePeer = useCallback((peerId: string) => {
    const pc = pcsRef.current[peerId];
    if (pc) {
      pc.close();
      delete pcsRef.current[peerId];
    }
    delete pendingIceRef.current[peerId];
    setRemotePeers((prev) => prev.filter((p) => p.peerId !== peerId));
  }, []);

  const getOrCreatePeerConnection = useCallback(
    (peerId: string): RTCPeerConnection => {
      const existing = pcsRef.current[peerId];
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: getIceServers() });
      pcsRef.current[peerId] = pc;

      const localStream = localStreamRef.current;
      if (localStream) {
        localStream.getTracks().forEach((track: MediaStreamTrack) => {
          pc.addTrack(track, localStream);
        });
      }

      pc.onicecandidate = (event: RTCPeerConnectionIceEvent) => {
        if (event.candidate) {
          sendSignal({
            type: 'ice',
            from: myId,
            to: peerId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (event: RTCTrackEvent) => {
        const stream = event.streams[0];
        if (!stream) return;
        const meta = peerMetaRef.current[peerId] ?? {
          name: 'Participant',
          role: 'staff',
        };
        setRemotePeers((prev) => {
          const rest = prev.filter((p) => p.peerId !== peerId);
          return [...rest, { peerId, name: meta.name, role: meta.role, stream }];
        });
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          removePeer(peerId);
        }
      };

      return pc;
    },
    [myId, removePeer, sendSignal]
  );

  const initiateOffer = useCallback(
    async (peerId: string) => {
      const pc = getOrCreatePeerConnection(peerId);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      sendSignal({
        type: 'offer',
        from: myId,
        to: peerId,
        name: myName,
        role: myRole,
        sdp: offer,
      });
    },
    [getOrCreatePeerConnection, myId, myName, myRole, sendSignal]
  );

  const flushPendingIce = useCallback(async (peerId: string, pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current[peerId] ?? [];
    delete pendingIceRef.current[peerId];
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale ICE candidate
      }
    }
  }, []);

  // Initialize camera/mic and Supabase Realtime WebRTC signaling
  useEffect(() => {
    let active = true;
    const supabase = createClient();

    async function setupCall() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
          },
        });

        if (!active) {
          stream.getTracks().forEach((t: MediaStreamTrack) => t.stop());
          return;
        }

        localStreamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
          localVideoRef.current.play().catch(() => {});
        }
      } catch {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({
            video: false,
            audio: true,
          });
          if (!active) {
            audioOnly.getTracks().forEach((t: MediaStreamTrack) => t.stop());
            return;
          }
          localStreamRef.current = audioOnly;
          setCamEnabled(false);
          setMediaError('Camera unavailable — joined in Audio-Only mode.');
        } catch {
          setMediaError(
            'Could not access camera or microphone. Allow Camera & Mic permissions in your browser settings and refresh.'
          );
        }
      }

      if (!active) return;

      const signalChannel = supabase.channel(`ethswitch-video-room-${initialCall.id}`, {
        config: { broadcast: { self: false } },
      });
      channelRef.current = signalChannel;

      signalChannel.on('broadcast', { event: 'signal' }, async ({ payload }) => {
        const msg = payload as SignalPayload;
        if (!msg || msg.from === myId) return;
        if (msg.to && msg.to !== myId) return;

        if (msg.name) {
          peerMetaRef.current[msg.from] = {
            name: msg.name,
            role: msg.role ?? 'staff',
          };
        }

        if (msg.type === 'peer-join') {
          sendSignal({
            type: 'peer-hello',
            from: myId,
            to: msg.from,
            name: myName,
            role: myRole,
          });
          if (myId < msg.from) {
            await initiateOffer(msg.from);
          }
          return;
        }

        if (msg.type === 'peer-hello') {
          if (myId < msg.from) {
            await initiateOffer(msg.from);
          }
          return;
        }

        if (msg.type === 'offer' && msg.sdp) {
          const pc = getOrCreatePeerConnection(msg.from);
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          await flushPendingIce(msg.from, pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignal({
            type: 'answer',
            from: myId,
            to: msg.from,
            name: myName,
            role: myRole,
            sdp: answer,
          });
          return;
        }

        if (msg.type === 'answer' && msg.sdp) {
          const pc = pcsRef.current[msg.from];
          if (pc) {
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
            await flushPendingIce(msg.from, pc);
          }
          return;
        }

        if (msg.type === 'ice' && msg.candidate) {
          const pc = getOrCreatePeerConnection(msg.from);
          if (pc.remoteDescription) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
            } catch {
              // ignore
            }
          } else {
            const list = pendingIceRef.current[msg.from] ?? [];
            list.push(msg.candidate);
            pendingIceRef.current[msg.from] = list;
          }
          return;
        }

        if (msg.type === 'peer-leave') {
          removePeer(msg.from);
        }
      });

      signalChannel.subscribe((status: string) => {
        if (status === 'SUBSCRIBED') {
          sendSignal({
            type: 'peer-join',
            from: myId,
            name: myName,
            role: myRole,
          });
        }
      });
    }

    const statusChannel = supabase
      .channel(`ethswitch-call-row-${initialCall.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'video_calls',
          filter: `id=eq.${initialCall.id}`,
        },
        (payload) => {
          const updated = payload.new as VideoCallRecord;
          setCall((prev) => ({ ...prev, ...updated }));
        }
      )
      .subscribe();

    void setupCall();

    const peersMap = pcsRef.current;

    return () => {
      active = false;
      sendSignal({ type: 'peer-leave', from: myId });
      Object.values(peersMap).forEach((pc: RTCPeerConnection) => pc.close());
      Object.keys(peersMap).forEach((key: string) => {
        delete peersMap[key];
      });
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t: MediaStreamTrack) => t.stop());
        localStreamRef.current = null;
      }
      if (channelRef.current) {
        void supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
      void supabase.removeChannel(statusChannel);
    };
  }, [
    flushPendingIce,
    getOrCreatePeerConnection,
    initialCall.id,
    initiateOffer,
    myId,
    myName,
    myRole,
    removePeer,
    sendSignal,
  ]);

  function toggleMic() {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !micEnabled;
    stream.getAudioTracks().forEach((t: MediaStreamTrack) => {
      t.enabled = next;
    });
    setMicEnabled(next);
  }

  function toggleCamera() {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !camEnabled;
    stream.getVideoTracks().forEach((t: MediaStreamTrack) => {
      t.enabled = next;
    });
    setCamEnabled(next);
  }

  async function flipCamera() {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    try {
      const fresh = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: nextFacing,
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
      const newVideoTrack = fresh.getVideoTracks()[0];
      if (!newVideoTrack) return;

      newVideoTrack.enabled = camEnabled;

      const oldTracks = stream.getVideoTracks();
      oldTracks.forEach((oldTrack: MediaStreamTrack) => {
        stream.removeTrack(oldTrack);
        oldTrack.stop();
      });
      stream.addTrack(newVideoTrack);

      Object.values(pcsRef.current).forEach((pc: RTCPeerConnection) => {
        const sender = pc.getSenders().find((s: RTCRtpSender) => s.track?.kind === 'video');
        if (sender) {
          void sender.replaceTrack(newVideoTrack);
        }
      });

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      setFacingMode(nextFacing);
      setMediaError(null);
    } catch {
      setMediaError('Rear/front camera switch is not supported on this device.');
    }
  }

  async function handleEndCall() {
    setEnding(true);
    sendSignal({ type: 'peer-leave', from: myId });

    const supabase = createClient();
    if (call.status === 'ringing' && !isManager) {
      await supabase.rpc('respond_video_call', {
        p_call_id: call.id,
        p_action: 'cancel',
        p_note: null,
      });
    } else {
      await supabase.rpc('end_video_call', {
        p_call_id: call.id,
        p_resolution_note: resolutionNote.trim() || null,
      });
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t: MediaStreamTrack) => t.stop());
    }
    router.push('/dashboard/calls');
  }

  const callClosed =
    call.status === 'declined' || call.status === 'ended' || call.status === 'cancelled';

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-major p-4 text-white shadow-md">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-minor px-2.5 py-0.5 text-[11px] font-bold uppercase text-white">
              <Wifi className="h-3 w-3" />
              {remotePeers.length > 0
                ? 'Live Connected'
                : call.status === 'ringing'
                ? 'Ringing Manager...'
                : call.status}
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-xs text-slate-300">
              <Clock className="h-3.5 w-3.5 text-minor" /> {formatDuration(elapsedSeconds)}
            </span>
            <span className="inline-flex items-center gap-1 text-xs text-slate-300">
              <Users className="h-3.5 w-3.5 text-minor" /> {remotePeers.length + 1} in room
            </span>
          </div>
          <h1 className="mt-1.5 truncate text-base font-extrabold">{call.topic}</h1>
          <p className="text-xs text-slate-300">
            Requested by {call.rep?.full_name ?? 'Sales Rep'}
          </p>
        </div>

        <button
          type="button"
          disabled={ending}
          onClick={() => void handleEndCall()}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-minor px-4 py-2 text-xs font-bold text-white hover:bg-minor-dark disabled:opacity-50"
        >
          <PhoneOff className="h-4 w-4" />
          {ending ? 'Ending...' : 'End Call'}
        </button>
      </section>

      {mediaError && (
        <div className="flex items-start gap-2 rounded-xl border border-minor/30 bg-minor-soft p-3 text-xs font-semibold text-minor-dark">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-minor" />
          <span>{mediaError}</span>
        </div>
      )}

      {callClosed && (
        <div className="rounded-2xl border-2 border-minor bg-white p-5 text-center shadow-sm">
          <p className="text-base font-extrabold text-major">
            {call.status === 'declined'
              ? 'Call Declined by Manager'
              : call.status === 'cancelled'
              ? 'Call Request Cancelled'
              : 'Video Call Ended'}
          </p>
          {call.decline_note && (
            <p className="mt-1 text-sm text-minor-dark">Manager Note: {call.decline_note}</p>
          )}
          <button
            type="button"
            onClick={() => router.push('/dashboard/calls')}
            className="mt-4 min-h-[44px] rounded-xl bg-major px-5 py-2.5 text-xs font-bold text-white hover:bg-major-dark"
          >
            Back to Video Calls
          </button>
        </div>
      )}

      <div
        className={`grid gap-4 ${
          remotePeers.length >= 2
            ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
            : 'grid-cols-1 md:grid-cols-2'
        }`}
      >
        {remotePeers.map((peer) => (
          <RemoteVideoTile key={peer.peerId} peer={peer} />
        ))}

        {remotePeers.length === 0 && !callClosed && (
          <div className="flex aspect-video w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-major/25 bg-white p-6 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-minor-soft text-minor">
              <Video className="h-7 w-7 animate-pulse" />
            </div>
            <p className="mt-3 text-sm font-bold text-major">
              {isManager
                ? 'Connecting to Sales Representative...'
                : 'Ringing your Sales Supervisor & BD Manager...'}
            </p>
            <p className="mt-1 max-w-xs text-xs text-slate-500">
              {isManager
                ? 'Video will appear here as soon as the rep’s device connects.'
                : 'Keep this screen open. They received an instant alert on their dashboard.'}
            </p>
          </div>
        )}

        <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-slate-300 bg-major shadow-sm">
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            className={`h-full w-full object-cover ${camEnabled ? '' : 'opacity-20'}`}
          />
          {!camEnabled && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-white">
              <VideoOff className="h-8 w-8 text-minor" />
              <span className="mt-1 text-xs font-bold">Audio-Only Mode (Camera Off)</span>
            </div>
          )}
          <div className="absolute bottom-3 left-3 rounded-full bg-major/85 px-3 py-1 text-xs font-bold text-white">
            You ({profile.full_name})
          </div>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <button
            type="button"
            onClick={toggleMic}
            className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold transition ${
              micEnabled
                ? 'bg-major text-white hover:bg-major-dark'
                : 'border-2 border-minor bg-minor-soft text-minor-dark'
            }`}
          >
            {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
            {micEnabled ? 'Mic On' : 'Mic Muted'}
          </button>

          <button
            type="button"
            onClick={toggleCamera}
            className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold transition ${
              camEnabled
                ? 'bg-major text-white hover:bg-major-dark'
                : 'border-2 border-minor bg-minor-soft text-minor-dark'
            }`}
          >
            {camEnabled ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
            {camEnabled ? 'Video On' : 'Audio Only'}
          </button>

          <button
            type="button"
            onClick={() => void flipCamera()}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-major/30 bg-major-soft/60 px-3 py-2.5 text-xs font-bold text-major hover:bg-major hover:text-white"
          >
            <SwitchCamera className="h-4 w-4" />
            Flip Camera
          </button>

          <button
            type="button"
            disabled={ending}
            onClick={() => void handleEndCall()}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-minor px-3 py-2.5 text-xs font-bold text-white hover:bg-minor-dark disabled:opacity-50"
          >
            <PhoneOff className="h-4 w-4" />
            End & Save
          </button>
        </div>

        {isManager && (
          <div className="mt-4 border-t border-slate-100 pt-3">
            <label className="mb-1 block text-xs font-bold text-major">
              Call Outcome / Advice Note (Saved to Call Log when you tap End & Save)
            </label>
            <input
              type="text"
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              placeholder="e.g., Guided rep on merchant fee objection and confirmed next-day follow-up..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-major focus:border-minor focus:outline-none"
            />
          </div>
        )}
      </section>
    </div>
  );
}