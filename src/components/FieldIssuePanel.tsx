/* eslint-disable @next/next/no-img-element */
'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Wrench,
  ExternalLink,
  RotateCcw,
  Camera,
  X,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { captureCurrentPosition } from '@/lib/geo';
import { enqueueFieldIssue } from '@/lib/offline-queue';
import {
  compressImageFile,
  uploadCompressedProofPhoto,
  type CompressedPhoto,
} from '@/lib/photo-upload';
import type { FieldIssueRecord, IssuePriority, IssueStatus, Profile } from '@/types/database';

const ISSUE_DRAFT_KEY = 'ethswitch-issue-draft-v1';

const ISSUE_CATEGORIES = [
  'Technical / App Issue',
  'Merchant Complaint or Dispute',
  'Bank / Settlement Question',
  'Territory / Transport / Logistics',
  'KYC / Documentation Blocker',
  'Other Field Issue',
];

export default function FieldIssuePanel({
  profile,
  issues,
  onUpdated,
}: {
  profile: Profile;
  issues: FieldIssueRecord[];
  onUpdated: () => void;
}) {
  const isManager = profile.role === 'sales_supervisor' || profile.role === 'bd_manager';

  const [category, setCategory] = useState(ISSUE_CATEGORIES[0]);
  const [priority, setPriority] = useState<IssuePriority>('normal');
  const [merchantName, setMerchantName] = useState('');
  const [description, setDescription] = useState('');
  const [proofPhoto, setProofPhoto] = useState<CompressedPhoto | null>(null);
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const [draftLoaded, setDraftLoaded] = useState(false);
  const [restoredDraft, setRestoredDraft] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'major' | 'minor'; text: string } | null>(null);

  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    if (isManager) return;
    try {
      const raw = localStorage.getItem(ISSUE_DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw) as Record<string, string>;
        if (d.merchantName || d.description) {
          setCategory(d.category ?? ISSUE_CATEGORIES[0]);
          if (d.priority === 'normal' || d.priority === 'urgent') setPriority(d.priority);
          setMerchantName(d.merchantName ?? '');
          setDescription(d.description ?? '');
          setRestoredDraft(true);
        }
      }
    } catch {
      // ignore
    }
    setDraftLoaded(true);
  }, [isManager]);

  useEffect(() => {
    if (isManager || !draftLoaded) return;
    const hasData = Boolean(merchantName.trim() || description.trim());
    try {
      if (hasData) {
        localStorage.setItem(
          ISSUE_DRAFT_KEY,
          JSON.stringify({ category, priority, merchantName, description })
        );
      } else {
        localStorage.removeItem(ISSUE_DRAFT_KEY);
      }
    } catch {
      // ignore
    }
  }, [isManager, draftLoaded, category, priority, merchantName, description]);

  function clearDraft() {
    setMerchantName('');
    setDescription('');
    setPriority('normal');
    setProofPhoto(null);
    setPhotoError(null);
    setRestoredDraft(false);
    try {
      localStorage.removeItem(ISSUE_DRAFT_KEY);
    } catch {
      // ignore
    }
  }

  async function handleSelectPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setCompressingPhoto(true);
    setPhotoError(null);
    try {
      const compressed = await compressImageFile(file, 1024, 0.72);
      setProofPhoto(compressed);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not process photo.');
    }
    setCompressingPhoto(false);
  }

  async function handleSubmitIssue(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    const geo = await captureCurrentPosition();
    const basePayload = {
      category,
      priority,
      merchantName: merchantName.trim() || null,
      description: description.trim(),
      latitude: geo.ok ? geo.latitude : null,
      longitude: geo.ok ? geo.longitude : null,
    };

    if (!navigator.onLine) {
      await enqueueFieldIssue({
        ...basePayload,
        pendingPhotoDataUrl: proofPhoto?.dataUrl ?? null,
      });
      clearDraft();
      setFeedback({
        kind: 'minor',
        text: 'Field issue (and photo if attached) saved offline on your phone. Auto-syncs when signal returns.',
      });
      setSubmitting(false);
      return;
    }

    const supabase = createClient();

    let uploadedPhotoUrl: string | null = null;
    if (proofPhoto) {
      try {
        uploadedPhotoUrl = await uploadCompressedProofPhoto(
          supabase,
          profile.id,
          'issues',
          proofPhoto.dataUrl
        );
      } catch (uploadErr) {
        await enqueueFieldIssue({
          ...basePayload,
          pendingPhotoDataUrl: proofPhoto.dataUrl,
        });
        clearDraft();
        setFeedback({
          kind: 'minor',
          text: `Photo upload paused on weak signal (${
            uploadErr instanceof Error ? uploadErr.message : 'network error'
          }). Issue + photo queued safely offline and will auto-sync.`,
        });
        setSubmitting(false);
        return;
      }
    }

    const { error } = await supabase.rpc('submit_field_issue', {
      p_category: basePayload.category,
      p_priority: basePayload.priority,
      p_merchant_name: basePayload.merchantName,
      p_description: basePayload.description,
      p_latitude: basePayload.latitude,
      p_longitude: basePayload.longitude,
      p_photo_url: uploadedPhotoUrl,
    });

    if (error) {
      await enqueueFieldIssue({
        ...basePayload,
        photoUrl: uploadedPhotoUrl,
        pendingPhotoDataUrl: uploadedPhotoUrl ? null : proofPhoto?.dataUrl ?? null,
      });
      clearDraft();
      setFeedback({
        kind: 'minor',
        text: `Weak connection (${error.message}). Issue saved safely offline and will sync automatically.`,
      });
      setSubmitting(false);
      return;
    }

    clearDraft();
    setFeedback({
      kind: 'major',
      text: 'Issue report sent. Your Supervisor and BD Manager have been notified.',
    });
    setSubmitting(false);
    onUpdated();
  }

  async function handleUpdateIssue(issueId: string, nextStatus: IssueStatus) {
    setUpdatingId(issueId);
    const supabase = createClient();
    const { error } = await supabase.rpc('update_field_issue', {
      p_issue_id: issueId,
      p_status: nextStatus,
      p_resolution_note: resolutionNotes[issueId]?.trim() || null,
    });
    setUpdatingId(null);
    if (error) {
      alert(error.message);
      return;
    }
    setResolutionNotes((prev) => ({ ...prev, [issueId]: '' }));
    onUpdated();
  }

  const openCount = issues.filter((i) => i.status !== 'resolved').length;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-major">
            <Wrench className="h-5 w-5 text-minor" />
            {isManager ? 'Field Issue Reports & Escalations' : 'Report a Field Issue'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">
            {isManager
              ? 'Review blockers and attached photo proof raised by sales reps.'
              : 'Attach compressed photo proof directly from your camera — drafts and issues save offline.'}
          </p>
        </div>

        <span
          className={`rounded-full px-3 py-1 text-xs font-bold ${
            openCount > 0 ? 'bg-minor-soft text-minor-dark' : 'bg-major-soft text-major'
          }`}
        >
          {openCount} Open Issue{openCount === 1 ? '' : 's'}
        </span>
      </div>

      {!isManager && restoredDraft && (
        <div className="mt-3 flex items-center justify-between rounded-lg border border-major/20 bg-major-soft px-3 py-2 text-xs text-major">
          <span>Restored your unsent issue draft.</span>
          <button
            type="button"
            onClick={clearDraft}
            className="inline-flex items-center gap-1 font-bold text-minor-dark hover:underline"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Clear
          </button>
        </div>
      )}

      {!isManager && (
        <form
          onSubmit={handleSubmitIssue}
          className="mt-4 grid gap-3 rounded-xl border border-minor/30 bg-minor-soft/30 p-3.5 sm:grid-cols-2 sm:p-4"
        >
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-minor focus:outline-none"
          >
            {ISSUE_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPriority('normal')}
              className={`min-h-[46px] rounded-lg px-3 py-2 text-xs font-semibold ${
                priority === 'normal'
                  ? 'bg-major text-white'
                  : 'border border-slate-300 bg-white text-slate-700'
              }`}
            >
              Normal Priority
            </button>
            <button
              type="button"
              onClick={() => setPriority('urgent')}
              className={`min-h-[46px] rounded-lg px-3 py-2 text-xs font-semibold ${
                priority === 'urgent'
                  ? 'bg-minor text-white'
                  : 'border border-slate-300 bg-white text-slate-700'
              }`}
            >
              Urgent Escalation
            </button>
          </div>

          <input
            value={merchantName}
            onChange={(e) => setMerchantName(e.target.value)}
            placeholder="Related Hotel / Merchant Name (optional)"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-minor focus:outline-none sm:col-span-2"
          />

          <textarea
            required
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the issue clearly and what support you need *"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-minor focus:outline-none sm:col-span-2"
          />

          {/* Photo Proof Picker */}
          <div className="rounded-lg border border-slate-200 bg-white p-3 sm:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-major">
                <Camera className="h-3.5 w-3.5 text-minor" /> Attach Issue Photo Proof (Optional)
              </span>
              <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-major/30 bg-major-soft/70 px-3 py-1.5 text-xs font-bold text-major hover:bg-major hover:text-white">
                <Camera className="h-3.5 w-3.5" />
                <span>{compressingPhoto ? 'Compressing...' : proofPhoto ? 'Retake' : 'Take / Choose Photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  disabled={compressingPhoto}
                  onChange={(e) => void handleSelectPhoto(e)}
                  className="hidden"
                />
              </label>
            </div>

            {photoError && (
              <p className="mt-2 rounded bg-minor-soft px-2.5 py-1 text-xs font-semibold text-minor-dark">
                {photoError}
              </p>
            )}

            {proofPhoto && (
              <div className="mt-2 flex items-center gap-3 rounded-lg bg-slate-50 p-2">
                <img
                  src={proofPhoto.dataUrl}
                  alt="Issue proof preview"
                  className="h-14 w-18 rounded object-cover"
                />
                <div className="flex-1 text-xs">
                  <p className="font-bold text-major">Photo Compressed</p>
                  <p className="text-slate-500">{proofPhoto.sizeKb} KB</p>
                </div>
                <button
                  type="button"
                  onClick={() => setProofPhoto(null)}
                  aria-label="Remove issue photo"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-minor-soft hover:text-minor-dark"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          <div className="flex justify-end sm:col-span-2">
            <button
              type="submit"
              disabled={submitting || compressingPhoto}
              className="min-h-[48px] w-full rounded-lg bg-minor px-5 py-2.5 text-sm font-bold text-white hover:bg-minor-dark disabled:opacity-50 sm:w-auto"
            >
              {submitting ? 'Sending Alert...' : 'Submit Issue Report'}
            </button>
          </div>
        </form>
      )}

      {feedback && (
        <div
          className={`mt-4 flex items-start gap-2 rounded-lg p-3 text-sm ${
            feedback.kind === 'major'
              ? 'bg-major-soft text-major'
              : 'bg-minor-soft text-minor-dark'
          }`}
        >
          {feedback.kind === 'major' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Issue List */}
      <div className="mt-5">
        {issues.length === 0 ? (
          <p className="text-sm text-slate-500">No field issues reported.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {issues.slice(0, 12).map((issue) => (
              <li key={issue.id} className="py-3.5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {issue.priority === 'urgent' && (
                        <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                          Urgent
                        </span>
                      )}
                      <span className="font-bold text-major">{issue.category}</span>
                      {issue.merchant_name && (
                        <span className="text-xs text-slate-500">· {issue.merchant_name}</span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                          issue.status === 'resolved'
                            ? 'bg-major-soft text-major'
                            : 'bg-minor-soft text-minor-dark'
                        }`}
                      >
                        {issue.status.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-700">{issue.description}</p>
                    {issue.photo_url && (
                      <a
                        href={issue.photo_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-1.5 hover:border-minor"
                      >
                        <img
                          src={issue.photo_url}
                          alt="Field issue proof"
                          className="h-12 w-16 rounded object-cover"
                        />
                        <span className="pr-1 text-xs font-semibold text-major">
                          View Issue Photo
                        </span>
                      </a>
                    )}
                    {issue.resolution_note && (
                      <p className="mt-1.5 rounded bg-major-soft/60 px-2.5 py-1.5 text-xs text-major">
                        <strong>Manager Response:</strong> {issue.resolution_note}
                      </p>
                    )}
                    <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                      {isManager && issue.rep && <span>Reported by {issue.rep.full_name}</span>}
                      <span>{new Date(issue.created_at).toLocaleString()}</span>
                      {issue.latitude !== null && issue.longitude !== null && (
                        <a
                          href={`https://www.google.com/maps?q=${issue.latitude},${issue.longitude}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-major hover:underline"
                        >
                          Issue GPS <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>

                  {isManager && issue.status !== 'resolved' && (
                    <div className="flex flex-col gap-2 sm:w-64 sm:shrink-0">
                      <input
                        type="text"
                        value={resolutionNotes[issue.id] ?? ''}
                        onChange={(e) =>
                          setResolutionNotes((prev) => ({ ...prev, [issue.id]: e.target.value }))
                        }
                        placeholder="Guidance / resolution note..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        {issue.status === 'open' && (
                          <button
                            type="button"
                            disabled={updatingId === issue.id}
                            onClick={() => void handleUpdateIssue(issue.id, 'in_review')}
                            className="min-h-[42px] rounded-lg bg-minor-soft px-3 py-1.5 text-xs font-semibold text-minor-dark hover:bg-minor hover:text-white disabled:opacity-50"
                          >
                            In Review
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={updatingId === issue.id}
                          onClick={() => void handleUpdateIssue(issue.id, 'resolved')}
                          className={`min-h-[42px] rounded-lg bg-major px-3 py-1.5 text-xs font-semibold text-white hover:bg-major-dark disabled:opacity-50 ${
                            issue.status !== 'open' ? 'col-span-2' : ''
                          }`}
                        >
                          Resolve
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}