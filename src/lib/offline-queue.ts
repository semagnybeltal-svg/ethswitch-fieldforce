import type { SupabaseClient } from '@supabase/supabase-js';
import { uploadCompressedProofPhoto } from '@/lib/photo-upload';
import type { IssuePriority, RepStatus, VisitOutcome } from '@/types/database';

const DB_NAME = 'ethswitch-fieldforce-offline-v2';
const STORE_NAME = 'pending_actions';
const DB_VERSION = 1;

export const QUEUE_UPDATED_EVENT = 'ethswitch-queue-updated';
export const QUEUE_SYNCED_EVENT = 'ethswitch-queue-synced';

export interface QueuedFieldEventPayload {
  clientEventId: string;
  status: RepStatus;
  recordedAt: string;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  locationVerified: boolean;
  notes: string | null;
}

export interface QueuedVisitPayload {
  businessName: string;
  businessType: string;
  contactName: string;
  contactPhone: string | null;
  outcome: VisitOutcome;
  objectionReason: string | null;
  followUpDate: string | null;
  communicationNotes: string;
  latitude: number | null;
  longitude: number | null;
  clientLocationNote: string | null;
  clientMapsUrl: string | null;
  selectedInstitution: string | null;
  neutralityDeclared: boolean;
  photoUrl?: string | null;
  pendingPhotoDataUrl?: string | null;
}

export interface QueuedIssuePayload {
  category: string;
  priority: IssuePriority;
  merchantName: string | null;
  description: string;
  latitude: number | null;
  longitude: number | null;
  photoUrl?: string | null;
  pendingPhotoDataUrl?: string | null;
}

export type OfflineQueueItem =
  | { id: string; kind: 'attendance'; createdAt: string; payload: QueuedFieldEventPayload }
  | { id: string; kind: 'visit'; createdAt: string; payload: QueuedVisitPayload }
  | { id: string; kind: 'issue'; createdAt: string; payload: QueuedIssuePayload };

export interface QueueCounts {
  total: number;
  attendance: number;
  visit: number;
  issue: number;
}

function notifyQueueUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(QUEUE_UPDATED_EVENT));
  }
}

function openQueueDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open offline storage'));
  });
}

async function putItem(item: OfflineQueueItem): Promise<void> {
  const db = await openQueueDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save offline item'));
  });
  db.close();
  notifyQueueUpdated();
}

async function removeItem(id: string): Promise<void> {
  const db = await openQueueDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to remove offline item'));
  });
  db.close();
}

export async function getAllQueuedItems(): Promise<OfflineQueueItem[]> {
  try {
    const db = await openQueueDb();
    const items = await new Promise<OfflineQueueItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result ?? []) as OfflineQueueItem[]);
      req.onerror = () => reject(req.error ?? new Error('Failed to read offline queue'));
    });
    db.close();
    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}

export async function getQueueCounts(): Promise<QueueCounts> {
  const items = await getAllQueuedItems();
  return {
    total: items.length,
    attendance: items.filter((i) => i.kind === 'attendance').length,
    visit: items.filter((i) => i.kind === 'visit').length,
    issue: items.filter((i) => i.kind === 'issue').length,
  };
}

export async function enqueueFieldEvent(payload: QueuedFieldEventPayload): Promise<void> {
  await putItem({
    id: `att-${payload.clientEventId}`,
    kind: 'attendance',
    createdAt: payload.recordedAt,
    payload,
  });
}

export async function enqueueVisitReport(payload: QueuedVisitPayload): Promise<void> {
  await putItem({
    id: `visit-${crypto.randomUUID()}`,
    kind: 'visit',
    createdAt: new Date().toISOString(),
    payload,
  });
}

export async function enqueueFieldIssue(payload: QueuedIssuePayload): Promise<void> {
  await putItem({
    id: `issue-${crypto.randomUUID()}`,
    kind: 'issue',
    createdAt: new Date().toISOString(),
    payload,
  });
}

export async function syncOfflineQueue(supabase: SupabaseClient): Promise<{
  synced: number;
  failed: number;
}> {
  const items = await getAllQueuedItems();
  let synced = 0;
  let failed = 0;

  let cachedUserId: string | null = null;
  async function getUserId(): Promise<string | null> {
    if (cachedUserId) return cachedUserId;
    const { data } = await supabase.auth.getUser();
    cachedUserId = data.user?.id ?? null;
    return cachedUserId;
  }

  for (const item of items) {
    let err: { message: string } | null = null;

    if (item.kind === 'attendance') {
      const p = item.payload;
      const { error } = await supabase.rpc('submit_field_event', {
        p_client_event_id: p.clientEventId,
        p_status: p.status,
        p_recorded_at: p.recordedAt,
        p_latitude: p.latitude,
        p_longitude: p.longitude,
        p_accuracy_meters: p.accuracyMeters,
        p_location_verified: p.locationVerified,
        p_notes: p.notes,
      });
      err = error;
    } else if (item.kind === 'visit') {
      const p = item.payload;
      let resolvedPhotoUrl = p.photoUrl ?? null;

      if (!resolvedPhotoUrl && p.pendingPhotoDataUrl) {
        const uid = await getUserId();
        if (uid) {
          try {
            resolvedPhotoUrl = await uploadCompressedProofPhoto(
              supabase,
              uid,
              'visits',
              p.pendingPhotoDataUrl
            );
          } catch {
            // Keep syncing the visit text even if image upload fails
            resolvedPhotoUrl = null;
          }
        }
      }

      const { error } = await supabase.rpc('log_merchant_visit_clean', {
        p_business_name: p.businessName,
        p_business_type: p.businessType,
        p_contact_name: p.contactName,
        p_contact_phone: p.contactPhone,
        p_outcome: p.outcome,
        p_objection_reason: p.objectionReason,
        p_follow_up_date: p.followUpDate,
        p_communication_notes: p.communicationNotes,
        p_latitude: p.latitude,
        p_longitude: p.longitude,
        p_client_location_note: p.clientLocationNote,
        p_client_maps_url: p.clientMapsUrl,
        p_selected_institution: p.selectedInstitution,
        p_neutrality_declared: p.neutralityDeclared,
        p_photo_url: resolvedPhotoUrl,
      });
      err = error;
    } else {
      const p = item.payload;
      let resolvedPhotoUrl = p.photoUrl ?? null;

      if (!resolvedPhotoUrl && p.pendingPhotoDataUrl) {
        const uid = await getUserId();
        if (uid) {
          try {
            resolvedPhotoUrl = await uploadCompressedProofPhoto(
              supabase,
              uid,
              'issues',
              p.pendingPhotoDataUrl
            );
          } catch {
            resolvedPhotoUrl = null;
          }
        }
      }

      const { error } = await supabase.rpc('submit_field_issue', {
        p_category: p.category,
        p_priority: p.priority,
        p_merchant_name: p.merchantName,
        p_description: p.description,
        p_latitude: p.latitude,
        p_longitude: p.longitude,
        p_photo_url: resolvedPhotoUrl,
      });
      err = error;
    }

    if (!err) {
      await removeItem(item.id);
      synced += 1;
    } else {
      failed += 1;
    }
  }

  notifyQueueUpdated();
  if (synced > 0 && typeof window !== 'undefined') {
    window.dispatchEvent(new Event(QUEUE_SYNCED_EVENT));
  }

  return { synced, failed };
}