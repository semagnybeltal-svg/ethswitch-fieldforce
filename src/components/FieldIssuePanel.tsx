'use client';

import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Wrench, ExternalLink } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { captureCurrentPosition } from '@/lib/geo';
import type { FieldIssueRecord, IssuePriority, IssueStatus, Profile } from '@/types/database';

const ISSUE_CATEGORIES = [
  'Technical / ETHQR App Issue',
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
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'major' | 'minor'; text: string } | null>(null);

  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  async function handleSubmitIssue(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    const geo = await captureCurrentPosition();
    const supabase = createClient();

    const { error } = await supabase.rpc('submit_field_issue', {
      p_category: category,
      p_priority: priority,
      p_merchant_name: merchantName.trim() || null,
      p_description: description.trim(),
      p_latitude: geo.ok ? geo.latitude : null,
      p_longitude: geo.ok ? geo.longitude : null,
    });

    if (error) {
      setFeedback({ kind: 'minor', text: `Could not submit issue: ${error.message}` });
      setSubmitting(false);
      return;
    }

    setMerchantName('');
    setDescription('');
    setPriority('normal');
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
    <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Wrench className="h-5 w-5 text-minor" />
            {isManager ? 'Field Issue Reports & Escalations' : 'Report a Field Issue'}
          </h2>
          <p className="mt-0.5 text-sm text-slate-600">
            {isManager
              ? 'Review blockers raised by sales reps and reply with guidance.'
              : 'Facing a technical, merchant, or settlement problem? Report it immediately to alert your Supervisor and BD Manager.'}
          </p>
        </div>

        <span
          className={`rounded-full px-3 py-1 text-xs font-bold ${
            openCount > 0 ? 'bg-minor-soft text-minor-dark' : 'bg-major-soft text-major-dark'
          }`}
        >
          {openCount} Open Issue{openCount === 1 ? '' : 's'}
        </span>
      </div>

      {/* Sales Rep Issue Form */}
      {!isManager && (
        <form
          onSubmit={handleSubmitIssue}
          className="mt-4 grid gap-3 rounded-xl border border-minor/30 bg-minor-soft/30 p-4 sm:grid-cols-2"
        >
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-minor focus:outline-none"
          >
            {ISSUE_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPriority('normal')}
              className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold ${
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
              className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold ${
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
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-minor focus:outline-none sm:col-span-2"
          />

          <textarea
            required
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the issue clearly and what support you need *"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-minor focus:outline-none sm:col-span-2"
          />

          <div className="flex justify-end sm:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-minor px-5 py-2 text-sm font-semibold text-white hover:bg-minor-dark disabled:opacity-50"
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
              ? 'bg-major-soft text-major-dark'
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
            {issues.slice(0, 10).map((issue) => (
              <li key={issue.id} className="py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      {issue.priority === 'urgent' && (
                        <span className="rounded-full bg-minor px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                          Urgent
                        </span>
                      )}
                      <span className="font-bold text-slate-900">{issue.category}</span>
                      {issue.merchant_name && (
                        <span className="text-xs text-slate-500">· {issue.merchant_name}</span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                          issue.status === 'resolved'
                            ? 'bg-major-soft text-major-dark'
                            : 'bg-minor-soft text-minor-dark'
                        }`}
                      >
                        {issue.status.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-700">{issue.description}</p>
                    {issue.resolution_note && (
                      <p className="mt-1 rounded bg-major-soft/60 px-2.5 py-1 text-xs text-major-dark">
                        <strong>Manager Response:</strong> {issue.resolution_note}
                      </p>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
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
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="text"
                        value={resolutionNotes[issue.id] ?? ''}
                        onChange={(e) =>
                          setResolutionNotes((prev) => ({ ...prev, [issue.id]: e.target.value }))
                        }
                        placeholder="Guidance / resolution note..."
                        className="w-44 rounded border border-slate-300 px-2 py-1 text-xs"
                      />
                      {issue.status === 'open' && (
                        <button
                          type="button"
                          disabled={updatingId === issue.id}
                          onClick={() => void handleUpdateIssue(issue.id, 'in_review')}
                          className="rounded bg-minor-soft px-2.5 py-1 text-xs font-semibold text-minor-dark hover:bg-minor hover:text-white disabled:opacity-50"
                        >
                          In Review
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={updatingId === issue.id}
                        onClick={() => void handleUpdateIssue(issue.id, 'resolved')}
                        className="rounded bg-major px-2.5 py-1 text-xs font-semibold text-white hover:bg-major-dark disabled:opacity-50"
                      >
                        Resolve
                      </button>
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