'use client';

import { useState } from 'react';
import Link from 'next/link';
import { QrCode, ScanLine, Plus, ArrowRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { captureCurrentPosition } from '@/lib/geo';
import QrCodeModal from './QrCodeModal';
import QrScannerModal from './QrScannerModal';
import type { DecisionOutcome, MerchantRecord, MerchantStage, Profile } from '@/types/database';

function getStageBadge(stage: MerchantStage) {
  if (stage === 'approved') return 'bg-major text-white';
  if (stage === 'in_progress' || stage === 'lead') return 'bg-major-soft text-major-dark';
  if (stage === 'rejected') return 'bg-minor text-white';
  return 'bg-minor-soft text-minor-dark';
}

export default function MerchantWorkspace({
  profile,
  merchants,
  onUpdated,
}: {
  profile: Profile;
  merchants: MerchantRecord[];
  onUpdated: () => void;
}) {
  const [showCreate, setShowCreate] = useState(false);
  const [qrTarget, setQrTarget] = useState<MerchantRecord | null>(null);
  const [showScanner, setShowScanner] = useState(false);

  const [businessName, setBusinessName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [category, setCategory] = useState('Retail');
  const [address, setAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [decisionReason, setDecisionReason] = useState<Record<string, string>>({});

  async function handleCreateMerchant(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const geo = await captureCurrentPosition();
    const supabase = createClient();

    const { data: created, error: insertErr } = await supabase
      .from('merchants')
      .insert({
        business_name: businessName.trim(),
        owner_name: ownerName.trim(),
        phone: phone.trim(),
        category,
        address: address.trim() || null,
        location_id: profile.assigned_location_id,
        latitude: geo.ok ? geo.latitude : null,
        longitude: geo.ok ? geo.longitude : null,
        initiated_by: profile.id,
        current_stage: 'lead',
      })
      .select()
      .single();

    if (insertErr || !created) {
      setError(insertErr?.message ?? 'Failed to register merchant.');
      setSubmitting(false);
      return;
    }

    await supabase.from('merchant_stage_history').insert({
      merchant_id: created.id,
      from_stage: null,
      to_stage: 'lead',
      changed_by: profile.id,
      notes: 'EthSwitch merchant lead initiated & QR generated',
    });

    setBusinessName('');
    setOwnerName('');
    setPhone('');
    setAddress('');
    setShowCreate(false);
    setSubmitting(false);
    setQrTarget(created as MerchantRecord);
    onUpdated();
  }

  async function advanceStage(merchant: MerchantRecord, nextStage: MerchantStage) {
    const supabase = createClient();
    const { error: rpcErr } = await supabase.rpc('advance_merchant_stage', {
      p_merchant_id: merchant.id,
      p_to_stage: nextStage,
      p_notes: `Moved to ${nextStage.replace('_', ' ')}`,
    });
    if (rpcErr) return alert(rpcErr.message);
    onUpdated();
  }

  async function submitDecision(merchantId: string, decision: DecisionOutcome) {
    const reason = decisionReason[merchantId]?.trim();
    if (!reason) return alert('Enter a short reason before recording your decision.');

    const supabase = createClient();
    const { error: rpcErr } = await supabase.rpc('record_merchant_decision', {
      p_merchant_id: merchantId,
      p_decision: decision,
      p_reason: reason,
    });
    if (rpcErr) return alert(rpcErr.message);
    setDecisionReason((prev) => ({ ...prev, [merchantId]: '' }));
    onUpdated();
  }

  const canCreate = profile.role === 'sales_rep' || profile.role === 'bd_manager';
  const isBdm = profile.role === 'bd_manager';

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">EthSwitch QR Merchant Pipeline</h2>
          <p className="text-sm text-slate-600">
            Lead → In Progress → Pending Review → Decision (Approved / Pending / Rejected)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowScanner(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-minor px-3 py-2 text-sm font-semibold text-minor-dark hover:bg-minor-soft"
          >
            <ScanLine className="h-4 w-4" /> Scan QR
          </button>

          {canCreate && (
            <button
              onClick={() => setShowCreate((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-major px-3 py-2 text-sm font-semibold text-white hover:bg-major-dark"
            >
              <Plus className="h-4 w-4" /> Register Merchant
            </button>
          )}
        </div>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreateMerchant}
          className="mt-4 grid gap-3 rounded-lg border border-major/20 bg-major-soft/40 p-4 sm:grid-cols-2"
        >
          <input required value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Business Name *" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
          <input required value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="Owner / Contact Name *" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
          <input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone Number *" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option>Retail</option>
            <option>Cafe / Restaurant</option>
            <option>Pharmacy</option>
            <option>Supermarket</option>
            <option>Fuel Station</option>
            <option>Services</option>
          </select>
          <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street / Landmark Address" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-2" />
          {error && <p className="text-sm text-minor-dark sm:col-span-2">{error}</p>}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" onClick={() => setShowCreate(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={submitting} className="rounded-lg bg-major px-4 py-2 text-sm font-semibold text-white hover:bg-major-dark disabled:opacity-50">
              {submitting ? 'Generating QR...' : 'Create Lead & Generate QR'}
            </button>
          </div>
        </form>
      )}

      <div className="mt-5 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="py-2 pr-4">Merchant</th>
              <th className="py-2 pr-4">Stage</th>
              <th className="py-2 pr-4">Initiated By</th>
              <th className="py-2 pr-4">QR Code</th>
              <th className="py-2">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {merchants.length === 0 && (
              <tr>
                <td colSpan={5} className="py-6 text-center text-slate-500">
                  No merchant registrations yet.
                </td>
              </tr>
            )}
            {merchants.map((m) => {
              const isOwner = m.initiated_by === profile.id;
              return (
                <tr key={m.id} className="align-top">
                  <td className="py-3 pr-4">
                    <Link href={`/merchants/qr/${m.qr_token}`} className="font-semibold text-slate-900 hover:text-major">
                      {m.business_name}
                    </Link>
                    <p className="text-xs text-slate-500">{m.owner_name} · {m.phone} · {m.category}</p>
                  </td>
                  <td className="py-3 pr-4">
                    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${getStageBadge(m.current_stage)}`}>
                      {m.current_stage.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-600">
                    {m.initiator?.full_name ?? 'Assigned Rep'}
                    <div className="text-slate-400">{new Date(m.created_at).toLocaleDateString()}</div>
                  </td>
                  <td className="py-3 pr-4">
                    <button onClick={() => setQrTarget(m)} className="inline-flex items-center gap-1 rounded-md border border-major/30 px-2.5 py-1 text-xs font-semibold text-major hover:bg-major-soft">
                      <QrCode className="h-3.5 w-3.5" /> View QR
                    </button>
                  </td>
                  <td className="py-3">
                    <div className="flex flex-col gap-2">
                      {isOwner && m.current_stage === 'lead' && (
                        <button onClick={() => advanceStage(m, 'in_progress')} className="inline-flex w-fit items-center gap-1 rounded-md bg-major-soft px-2.5 py-1 text-xs font-semibold text-major-dark hover:bg-major hover:text-white">
                          Start Onboarding <ArrowRight className="h-3 w-3" />
                        </button>
                      )}
                      {isOwner && (m.current_stage === 'in_progress' || m.current_stage === 'pending') && (
                        <button onClick={() => advanceStage(m, 'pending_review')} className="inline-flex w-fit items-center gap-1 rounded-md bg-minor-soft px-2.5 py-1 text-xs font-semibold text-minor-dark hover:bg-minor hover:text-white">
                          Submit for Review <ArrowRight className="h-3 w-3" />
                        </button>
                      )}

                      {isBdm && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="text"
                            value={decisionReason[m.id] ?? ''}
                            onChange={(e) => setDecisionReason((prev) => ({ ...prev, [m.id]: e.target.value }))}
                            placeholder="Decision note..."
                            className="w-36 rounded border border-slate-300 px-2 py-1 text-xs"
                          />
                          <button onClick={() => submitDecision(m.id, 'approved')} className="rounded bg-major px-2 py-1 text-xs font-semibold text-white hover:bg-major-dark">Approve</button>
                          <button onClick={() => submitDecision(m.id, 'pending')} className="rounded bg-minor-soft px-2 py-1 text-xs font-semibold text-minor-dark hover:bg-minor hover:text-white">Pending</button>
                          <button onClick={() => submitDecision(m.id, 'rejected')} className="rounded bg-minor px-2 py-1 text-xs font-semibold text-white hover:bg-minor-dark">Reject</button>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {qrTarget && <QrCodeModal merchant={qrTarget} onClose={() => setQrTarget(null)} />}
      {showScanner && <QrScannerModal onClose={() => setShowScanner(false)} />}
    </section>
  );
}
