'use client';

import { useEffect, useState, useCallback } from 'react';
import { Wifi, WifiOff, RefreshCw } from 'lucide-react';
import { flushOfflineQueue, getQueuedEvents } from '@/lib/offline-queue';

export default function OfflineSyncBanner({ onSynced }: { onSynced?: () => void }) {
  const [online, setOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const refreshQueueCount = useCallback(async () => {
    const items = await getQueuedEvents();
    setPendingCount(items.length);
  }, []);

  const handleSync = useCallback(async () => {
    setSyncing(true);
    setStatusMsg(null);
    const res = await flushOfflineQueue();
    setPendingCount(res.remaining);
    if (res.synced > 0) {
      setStatusMsg(`Synced ${res.synced} queued event(s).`);
      onSynced?.();
    } else if (res.lastError) {
      setStatusMsg(`Sync paused: ${res.lastError}`);
    }
    setSyncing(false);
  }, [onSynced]);

  useEffect(() => {
    void (async () => {
      setOnline(navigator.onLine);
      await refreshQueueCount();
      if (navigator.onLine) await handleSync();
    })();

    const onOnline = () => { setOnline(true); void handleSync(); };
    const onOffline = () => setOnline(false);
    const onQueueChange = () => { void refreshQueueCount(); };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('offline-queue-updated', onQueueChange);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('offline-queue-updated', onQueueChange);
    };
  }, [handleSync, refreshQueueCount]);

  if (online && pendingCount === 0 && !statusMsg) return null;

  return (
    <div
      className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
        online
          ? 'border-major/30 bg-major-soft text-major-dark'
          : 'border-minor/40 bg-minor-soft text-minor-dark'
      }`}
    >
      <div className="flex items-center gap-2 font-medium">
        {online ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
        <span>
          {!online
            ? 'Offline mode: Check-ins and status changes are saved locally and will sync automatically.'
            : pendingCount > 0
            ? `${pendingCount} offline event(s) waiting to sync.`
            : statusMsg}
        </span>
      </div>

      {online && pendingCount > 0 && (
        <button
          onClick={() => void handleSync()}
          disabled={syncing}
          className="inline-flex items-center gap-1.5 rounded-md bg-major px-3 py-1.5 text-xs font-semibold text-white hover:bg-major-dark disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Syncing...' : 'Sync Now'}
        </button>
      )}
    </div>
  );
}
