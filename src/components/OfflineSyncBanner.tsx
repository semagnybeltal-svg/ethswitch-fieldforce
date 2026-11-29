'use client';

import { useCallback, useEffect, useState } from 'react';
import { WifiOff, RefreshCw, CheckCircle2, CloudUpload } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  getQueueCounts,
  QUEUE_UPDATED_EVENT,
  syncOfflineQueue,
  type QueueCounts,
} from '@/lib/offline-queue';

export default function OfflineSyncBanner({ onSynced }: { onSynced?: () => void }) {
  const [online, setOnline] = useState(true);
  const [counts, setCounts] = useState<QueueCounts>({
    total: 0,
    attendance: 0,
    visit: 0,
    issue: 0,
  });
  const [syncing, setSyncing] = useState(false);
  const [justSyncedMsg, setJustSyncedMsg] = useState<string | null>(null);

  const refreshCounts = useCallback(async () => {
    const next = await getQueueCounts();
    setCounts(next);
  }, []);

  const runSync = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const current = await getQueueCounts();
    if (current.total === 0) return;

    setSyncing(true);
    const supabase = createClient();
    const res = await syncOfflineQueue(supabase);
    await refreshCounts();
    setSyncing(false);

    if (res.synced > 0) {
      setJustSyncedMsg(`Synced ${res.synced} offline record${res.synced === 1 ? '' : 's'} to server.`);
      setTimeout(() => setJustSyncedMsg(null), 4000);
      onSynced?.();
    }
  }, [onSynced, refreshCounts]);

  useEffect(() => {
    setOnline(navigator.onLine);
    void refreshCounts();

    function handleOnline() {
      setOnline(true);
      void runSync();
    }
    function handleOffline() {
      setOnline(false);
    }
    function handleQueueChange() {
      void refreshCounts();
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener(QUEUE_UPDATED_EVENT, handleQueueChange);

    if (navigator.onLine) {
      void runSync();
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(QUEUE_UPDATED_EVENT, handleQueueChange);
    };
  }, [refreshCounts, runSync]);

  if (online && counts.total === 0 && !justSyncedMsg) {
    return null;
  }

  const breakdown = [
    counts.attendance > 0 ? `${counts.attendance} attendance` : null,
    counts.visit > 0 ? `${counts.visit} visit${counts.visit === 1 ? '' : 's'}` : null,
    counts.issue > 0 ? `${counts.issue} issue${counts.issue === 1 ? '' : 's'}` : null,
  ]
    .filter(Boolean)
    .join(', ');

  if (justSyncedMsg && online && counts.total === 0) {
    return (
      <div className="mb-4 flex items-center gap-2 rounded-xl border border-major/25 bg-major-soft px-4 py-3 text-xs font-semibold text-major">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-major" />
        <span>{justSyncedMsg}</span>
      </div>
    );
  }

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-minor/40 bg-minor-soft px-4 py-3 text-xs text-minor-dark">
      <div className="flex items-start gap-2.5">
        {online ? (
          <CloudUpload className="mt-0.5 h-4 w-4 shrink-0 text-minor" />
        ) : (
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-minor" />
        )}
        <div>
          <p className="font-bold text-major">
            {online
              ? `${counts.total} offline item${counts.total === 1 ? '' : 's'} ready to sync`
              : 'You are offline — Offline Armor is active'}
          </p>
          <p className="mt-0.5 text-slate-700">
            {counts.total > 0
              ? `Saved safely on this phone (${breakdown}). Syncs automatically when connection returns.`
              : 'Attendance check-ins, merchant visits, and issues will save on your phone and sync automatically once signal returns.'}
          </p>
        </div>
      </div>

      {online && counts.total > 0 && (
        <button
          type="button"
          disabled={syncing}
          onClick={() => void runSync()}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-major px-3.5 py-2 text-xs font-semibold text-white hover:bg-major-dark disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Syncing...' : 'Sync Now'}
        </button>
      )}
    </div>
  );
}