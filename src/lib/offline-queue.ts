'use client';

import { openDB, type DBSchema } from 'idb';
import { createClient } from '@/lib/supabase/client';
import type { RepStatus } from '@/types/database';

export interface QueuedFieldEvent {
  clientEventId: string;
  status: RepStatus;
  recordedAt: string;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  locationVerified: boolean;
  notes: string | null;
  attempts: number;
}

interface FieldForceDB extends DBSchema {
  eventQueue: { key: string; value: QueuedFieldEvent };
}

async function getDb() {
  return openDB<FieldForceDB>('ethswitch-fieldforce-db', 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('eventQueue')) {
        db.createObjectStore('eventQueue', { keyPath: 'clientEventId' });
      }
    },
  });
}

export async function enqueueFieldEvent(event: Omit<QueuedFieldEvent, 'attempts'>) {
  const db = await getDb();
  await db.put('eventQueue', { ...event, attempts: 0 });
  window.dispatchEvent(new CustomEvent('offline-queue-updated'));
}

export async function getQueuedEvents(): Promise<QueuedFieldEvent[]> {
  if (typeof window === 'undefined') return [];
  const db = await getDb();
  const items = await db.getAll('eventQueue');
  return items.sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
}

export async function flushOfflineQueue() {
  if (typeof window === 'undefined' || !navigator.onLine) {
    return { synced: 0, remaining: (await getQueuedEvents()).length };
  }

  const db = await getDb();
  const events = await getQueuedEvents();
  if (events.length === 0) return { synced: 0, remaining: 0 };

  const supabase = createClient();
  let synced = 0;
  let lastError: string | undefined;

  for (const ev of events) {
    const { error } = await supabase.rpc('submit_field_event', {
      p_client_event_id: ev.clientEventId,
      p_status: ev.status,
      p_recorded_at: ev.recordedAt,
      p_latitude: ev.latitude,
      p_longitude: ev.longitude,
      p_accuracy_meters: ev.accuracyMeters,
      p_location_verified: ev.locationVerified,
      p_notes: ev.notes,
    });

    if (!error) {
      await db.delete('eventQueue', ev.clientEventId);
      synced += 1;
    } else {
      lastError = error.message;
      await db.put('eventQueue', { ...ev, attempts: ev.attempts + 1 });
      break;
    }
  }

  window.dispatchEvent(new CustomEvent('offline-queue-updated'));
  return { synced, remaining: (await getQueuedEvents()).length, lastError };
}
