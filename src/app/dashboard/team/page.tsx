'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { UserPlus, Shield, Copy, CheckCircle2, Save } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatRadius } from '@/lib/geo';
import TeamMonitorPanel from '@/components/TeamMonitorPanel';
import MissingCheckInRollCall from '@/components/MissingCheckInRollCall';
import ExecutiveExportPanel from '@/components/ExecutiveExportPanel';
import CoachingNotesPanel from '@/components/CoachingNotesPanel';
import type {
  LocationRecord,
  MerchantVisitRecord,
  Profile,
  RepLatestStatus,
  RepTargetPerformance,
  StaffInvitationRecord,
  StatusHistoryRecord,
  UserRole,
} from '@/types/database';

export default function TeamControlPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [allProfiles, setAllProfiles] = useState<Profile[]>([]);
  const [invitations, setInvitations] = useState<StaffInvitationRecord[]>([]);
  const [locations, setLocations] = useState<LocationRecord[]>([]);
  const [latestStatuses, setLatestStatuses] = useState<RepLatestStatus[]>([]);
  const [statusLogs, setStatusLogs] = useState<StatusHistoryRecord[]>([]);
  const [targetPerformance, setTargetPerformance] = useState<RepTargetPerformance[]>([]);
  const [visits, setVisits] = useState<MerchantVisitRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [invName, setInvName] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invRole, setInvRole] = useState<UserRole>('sales_rep');
  const [invSupervisorId, setInvSupervisorId] = useState('');
  const [invLocationId, setInvLocationId] = useState('');
  const [invDaily, setInvDaily] = useState('8');
  const [invWeekly, setInvWeekly] = useState('40');
  const [invMonthly, setInvMonthly] = useState('160');
  const [invSaving, setInvSaving] = useState(false);
  const [invFeedback, setInvFeedback] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [edits, setEdits] = useState<Record<string, Partial<Profile>>>({});
  const [savingUserId, setSavingUserId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    const { data: prof } = await supabase
      .from('profiles')
      .select('*, locations(*)')
      .eq('id', user.id)
      .single();

    if (!prof) {
      setLoading(false);
      return;
    }

    const typedProfile = prof as unknown as Profile;
    setProfile(typedProfile);

    if (typedProfile.role === 'sales_rep') {
      setLoading(false);
      return;
    }

    const [
      { data: statusView },
      { data: attendanceRows },
      { data: targetView },
      { data: visitRows },
      { data: locationRows },
      { data: staffRows },
      { data: inviteRows },
    ] = await Promise.all([
      supabase.from('v_rep_latest_status').select('*').order('full_name'),
      supabase.from('status_history').select('*').order('recorded_at', { ascending: false }).limit(60),
      supabase.from('v_rep_target_performance').select('*').order('visits_today', { ascending: false }),
      supabase
        .from('merchant_visits')
        .select('*, rep:profiles!merchant_visits_rep_id_fkey(full_name, email)')
        .order('created_at', { ascending: false })
        .limit(40),
      supabase.from('locations').select('*').eq('is_active', true).order('region_name').order('name'),
      supabase.from('profiles').select('*, locations(*)').order('role').order('full_name'),
      supabase.from('staff_invitations').select('*').order('created_at', { ascending: false }),
    ]);

    setLatestStatuses((statusView ?? []) as RepLatestStatus[]);
    setStatusLogs((attendanceRows ?? []) as StatusHistoryRecord[]);
    setTargetPerformance((targetView ?? []) as RepTargetPerformance[]);
    setVisits((visitRows ?? []) as unknown as MerchantVisitRecord[]);
    setLocations((locationRows ?? []) as LocationRecord[]);
    setAllProfiles((staffRows ?? []) as unknown as Profile[]);
    setInvitations((inviteRows ?? []) as StaffInvitationRecord[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (loading) {
    return <div className="py-16 text-center text-sm text-slate-500">Loading team workspace...</div>;
  }

  if (!profile || profile.role === 'sales_rep') {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-minor bg-white p-6 text-center shadow-sm">
        <p className="font-bold text-major">Supervisor & BD Manager Area</p>
        <p className="mt-1 text-sm text-slate-600">
          This page is restricted to Sales Supervisors and the Business Development Manager.
        </p>
        <Link
          href="/dashboard"
          className="mt-4 inline-block rounded-lg bg-major px-4 py-2 text-xs font-semibold text-white"
        >
          Back to Overview
        </Link>
      </div>
    );
  }

  const isBdManager = profile.role === 'bd_manager';
  const supervisors = allProfiles.filter((p) => p.role === 'sales_supervisor');
  const addisLocations = locations.filter((l) => l.region_name === 'Addis Ababa');
  const regionalLocations = locations.filter((l) => l.region_name !== 'Addis Ababa');

  async function handleCreateInvite(e: React.FormEvent) {
    e.preventDefault();
    setInvSaving(true);
    setInvFeedback(null);

    const supabase = createClient();
    const { error } = await supabase.from('staff_invitations').upsert(
      {
        email: invEmail.trim().toLowerCase(),
        full_name: invName.trim(),
        role: invRole,
        supervisor_id: invRole === 'sales_rep' && invSupervisorId ? invSupervisorId : null,
        assigned_location_id: invLocationId || null,
        daily_visit_target: Math.max(0, parseInt(invDaily, 10) || 8),
        weekly_visit_target: Math.max(0, parseInt(invWeekly, 10) || 40),
        monthly_visit_target: Math.max(0, parseInt(invMonthly, 10) || 160),
        monthly_merchant_target: 20,
        invited_by: profile?.id ?? null,
        status: 'pending',
      },
      { onConflict: 'email' }
    );

    setInvSaving(false);
    if (error) {
      setInvFeedback(`Error: ${error.message}`);
      return;
    }

    setInvFeedback(
      `Authorized ${invEmail.trim().toLowerCase()}! Copy the activation link below and send it to them so they can set their password and sign in.`
    );
    setInvName('');
    setInvEmail('');
    void loadData();
  }

  async function handleCopyInviteLink(inv: StaffInvitationRecord) {
    const url = `${window.location.origin}/login?mode=activate&email=${encodeURIComponent(inv.email)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(inv.id);
      setTimeout(() => setCopiedId(null), 2500);
    } catch {
      alert(url);
    }
  }

  async function handleSaveProfile(p: Profile) {
    const patch = edits[p.id];
    if (!patch) return;
    setSavingUserId(p.id);

    const supabase = createClient();
    const { error } = await supabase
      .from('profiles')
      .update({
        role: patch.role ?? p.role,
        supervisor_id:
          (patch.role ?? p.role) === 'sales_rep'
            ? patch.supervisor_id !== undefined
              ? patch.supervisor_id
              : p.supervisor_id
            : null,
        assigned_location_id:
          patch.assigned_location_id !== undefined
            ? patch.assigned_location_id
            : p.assigned_location_id,
        daily_visit_target: patch.daily_visit_target ?? p.daily_visit_target,
        weekly_visit_target: patch.weekly_visit_target ?? p.weekly_visit_target,
        monthly_visit_target: patch.monthly_visit_target ?? p.monthly_visit_target,
        updated_at: new Date().toISOString(),
      })
      .eq('id', p.id);

    setSavingUserId(null);
    if (error) {
      alert(`Could not save changes: ${error.message}`);
      return;
    }
    setEdits((prev) => {
      const next = { ...prev };
      delete next[p.id];
      return next;
    });
    void loadData();
  }

  return (
    <div className="min-w-0 space-y-6">
      {/* 3:15 LT Missing Check-In Roll Call */}
      <MissingCheckInRollCall latestStatuses={latestStatuses} todayCheckInLogs={statusLogs} />

      {/* 1-Click CSV / Excel Exports & Printable Executive PDF Brief */}
      <ExecutiveExportPanel profile={profile} latestStatuses={latestStatuses} />

      {/* Private Supervisor & BD Manager Coaching Notes Log */}
      <CoachingNotesPanel profile={profile} reps={latestStatuses} />

      {isBdManager && (
        <>
          {/* 1. Onboard New Staff Email Form */}
          <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
            <h2 className="flex items-center gap-2 text-base font-bold text-major sm:text-lg">
              <UserPlus className="h-5 w-5 shrink-0 text-minor" />
              Onboard New Sales Rep or Supervisor (Email Login)
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Register a staff email, assign their Sales Supervisor and zone, then share their activation link.
            </p>

            <form
              onSubmit={handleCreateInvite}
              className="mt-4 grid min-w-0 grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-2 sm:p-4 lg:grid-cols-4"
            >
              <input
                required
                value={invName}
                onChange={(e) => setInvName(e.target.value)}
                placeholder="Full Name *"
                className="min-w-0 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-major focus:border-minor focus:outline-none"
              />
              <input
                required
                type="email"
                value={invEmail}
                onChange={(e) => setInvEmail(e.target.value)}
                placeholder="Staff Email Address *"
                className="min-w-0 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-major focus:border-minor focus:outline-none"
              />
              <select
                value={invRole}
                onChange={(e) => setInvRole(e.target.value as UserRole)}
                className="min-w-0 w-full max-w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-major focus:border-minor focus:outline-none"
              >
                <option value="sales_rep">Sales Representative</option>
                <option value="sales_supervisor">Sales Supervisor</option>
                <option value="bd_manager">BD Manager</option>
              </select>

              <select
                disabled={invRole !== 'sales_rep'}
                value={invSupervisorId}
                onChange={(e) => setInvSupervisorId(e.target.value)}
                className="min-w-0 w-full max-w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-major focus:border-minor focus:outline-none disabled:opacity-50"
              >
                <option value="">Assign Sales Supervisor...</option>
                {supervisors.map((sup) => (
                  <option key={sup.id} value={sup.id}>
                    {sup.full_name}
                  </option>
                ))}
              </select>

              <select
                value={invLocationId}
                onChange={(e) => setInvLocationId(e.target.value)}
                className="min-w-0 w-full max-w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-major focus:border-minor focus:outline-none sm:col-span-2"
              >
                <option value="">Assign EthSwitch Zone / Territory...</option>
                <optgroup label="Addis Ababa (5 km)">
                  {addisLocations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name} ({formatRadius(loc.radius_meters)})
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Regional Hubs (25 km – 1,600 km)">
                  {regionalLocations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.region_name} — {loc.name}
                    </option>
                  ))}
                </optgroup>
              </select>

              <div className="grid min-w-0 grid-cols-3 gap-2 sm:col-span-2">
                <div className="min-w-0">
                  <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                    Daily
                  </label>
                  <input
                    inputMode="numeric"
                    value={invDaily}
                    onChange={(e) => setInvDaily(e.target.value.replace(/[^0-9]/g, ''))}
                    className="min-w-0 w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-center text-sm font-semibold text-major"
                  />
                </div>
                <div className="min-w-0">
                  <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                    Weekly
                  </label>
                  <input
                    inputMode="numeric"
                    value={invWeekly}
                    onChange={(e) => setInvWeekly(e.target.value.replace(/[^0-9]/g, ''))}
                    className="min-w-0 w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-center text-sm font-semibold text-major"
                  />
                </div>
                <div className="min-w-0">
                  <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                    Monthly
                  </label>
                  <input
                    inputMode="numeric"
                    value={invMonthly}
                    onChange={(e) => setInvMonthly(e.target.value.replace(/[^0-9]/g, ''))}
                    className="min-w-0 w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-center text-sm font-semibold text-major"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between lg:col-span-4">
                <span className="text-[11px] text-slate-500">
                  Targets set above apply to Daily, Weekly, and Monthly merchant visits.
                </span>
                <button
                  type="submit"
                  disabled={invSaving}
                  className="min-h-[46px] w-full rounded-xl bg-minor px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-minor-dark disabled:opacity-50 sm:w-auto"
                >
                  {invSaving ? 'Saving...' : 'Authorize Staff Email'}
                </button>
              </div>
            </form>

            {invFeedback && (
              <p className="mt-3 rounded-xl bg-major-soft px-3.5 py-2.5 text-xs font-semibold text-major">
                {invFeedback}
              </p>
            )}

            {invitations.length > 0 && (
              <div className="mt-4">
                <div className="space-y-2.5 md:hidden">
                  {invitations.map((inv) => (
                    <div
                      key={inv.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-major">{inv.full_name}</p>
                          <p className="truncate text-xs text-slate-500">{inv.email}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold capitalize ${
                            inv.status === 'activated'
                              ? 'bg-major-soft text-major'
                              : 'bg-minor-soft text-minor-dark'
                          }`}
                        >
                          {inv.status}
                        </span>
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium capitalize text-slate-600">
                          {inv.role.replace('_', ' ')}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyInviteLink(inv)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-major px-3 py-1.5 text-xs font-semibold text-white hover:bg-major-dark"
                        >
                          {copiedId === inv.id ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" /> Copied Link
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" /> Copy Activation Link
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 uppercase text-slate-500">
                      <tr>
                        <th className="py-2 pr-3">Staff Member</th>
                        <th className="py-2 pr-3">Role</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2">Activation Link</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {invitations.map((inv) => (
                        <tr key={inv.id}>
                          <td className="py-2.5 pr-3">
                            <div className="font-semibold text-major">{inv.full_name}</div>
                            <div className="text-slate-500">{inv.email}</div>
                          </td>
                          <td className="py-2.5 pr-3 capitalize">{inv.role.replace('_', ' ')}</td>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`rounded-full px-2 py-0.5 font-semibold capitalize ${
                                inv.status === 'activated'
                                  ? 'bg-major-soft text-major'
                                  : 'bg-minor-soft text-minor-dark'
                              }`}
                            >
                              {inv.status}
                            </span>
                          </td>
                          <td className="py-2.5">
                            <button
                              type="button"
                              onClick={() => void handleCopyInviteLink(inv)}
                              className="inline-flex items-center gap-1 rounded bg-major px-2.5 py-1 font-semibold text-white hover:bg-major-dark"
                            >
                              {copiedId === inv.id ? (
                                <>
                                  <CheckCircle2 className="h-3.5 w-3.5" /> Copied Link
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" /> Copy Login Activation Link
                                </>
                              )}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          {/* 2. BD Manager Master Control */}
          <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
            <h2 className="flex items-center gap-2 text-base font-bold text-major sm:text-lg">
              <Shield className="h-5 w-5 shrink-0 text-minor" />
              BD Manager Master Control (Roles, Supervisors, Zones & Targets)
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Assign every individual sales rep to their Sales Supervisor, update territories, and fine-tune targets.
            </p>

            <div className="mt-4 space-y-3 md:hidden">
              {allProfiles.map((p) => {
                const draft = edits[p.id] ?? {};
                const currentRole = draft.role ?? p.role;
                const currentSup =
                  draft.supervisor_id !== undefined ? draft.supervisor_id : p.supervisor_id;
                const currentLoc =
                  draft.assigned_location_id !== undefined
                    ? draft.assigned_location_id
                    : p.assigned_location_id;
                const dirty = Boolean(edits[p.id]);

                return (
                  <div
                    key={p.id}
                    className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-major">{p.full_name}</p>
                      <p className="truncate text-xs text-slate-500">{p.email}</p>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5">
                      <div className="min-w-0">
                        <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                          Role
                        </label>
                        <select
                          value={currentRole}
                          onChange={(e) =>
                            setEdits((prev) => ({
                              ...prev,
                              [p.id]: { ...prev[p.id], role: e.target.value as UserRole },
                            }))
                          }
                          className="min-w-0 w-full max-w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-major"
                        >
                          <option value="sales_rep">Sales Rep</option>
                          <option value="sales_supervisor">Supervisor</option>
                          <option value="bd_manager">BD Manager</option>
                        </select>
                      </div>

                      {currentRole === 'sales_rep' && (
                        <div className="min-w-0">
                          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                            Sales Supervisor
                          </label>
                          <select
                            value={currentSup ?? ''}
                            onChange={(e) =>
                              setEdits((prev) => ({
                                ...prev,
                                [p.id]: { ...prev[p.id], supervisor_id: e.target.value || null },
                              }))
                            }
                            className="min-w-0 w-full max-w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-major"
                          >
                            <option value="">Unassigned</option>
                            {supervisors.map((sup) => (
                              <option key={sup.id} value={sup.id}>
                                {sup.full_name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div className="min-w-0">
                        <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                          Assigned Zone
                        </label>
                        <select
                          value={currentLoc ?? ''}
                          onChange={(e) =>
                            setEdits((prev) => ({
                              ...prev,
                              [p.id]: {
                                ...prev[p.id],
                                assigned_location_id: e.target.value || null,
                              },
                            }))
                          }
                          className="min-w-0 w-full max-w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-major"
                        >
                          <option value="">Unassigned</option>
                          <optgroup label="Addis Ababa">
                            {addisLocations.map((loc) => (
                              <option key={loc.id} value={loc.id}>
                                {loc.name}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="Regions">
                            {regionalLocations.map((loc) => (
                              <option key={loc.id} value={loc.id}>
                                {loc.region_name} — {loc.name}
                              </option>
                            ))}
                          </optgroup>
                        </select>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                            Day
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={draft.daily_visit_target ?? p.daily_visit_target}
                            onChange={(e) =>
                              setEdits((prev) => ({
                                ...prev,
                                [p.id]: {
                                  ...prev[p.id],
                                  daily_visit_target: parseInt(e.target.value, 10) || 0,
                                },
                              }))
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-center text-sm font-semibold text-major"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                            Week
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={draft.weekly_visit_target ?? p.weekly_visit_target}
                            onChange={(e) =>
                              setEdits((prev) => ({
                                ...prev,
                                [p.id]: {
                                  ...prev[p.id],
                                  weekly_visit_target: parseInt(e.target.value, 10) || 0,
                                },
                              }))
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-center text-sm font-semibold text-major"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                            Month
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={draft.monthly_visit_target ?? p.monthly_visit_target}
                            onChange={(e) =>
                              setEdits((prev) => ({
                                ...prev,
                                [p.id]: {
                                  ...prev[p.id],
                                  monthly_visit_target: parseInt(e.target.value, 10) || 0,
                                },
                              }))
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-center text-sm font-semibold text-major"
                          />
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!dirty || savingUserId === p.id}
                      onClick={() => void handleSaveProfile(p)}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-major px-4 py-2 text-xs font-bold text-white hover:bg-major-dark disabled:opacity-35"
                    >
                      <Save className="h-4 w-4" />
                      {savingUserId === p.id ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Staff & Email</th>
                    <th className="py-2 pr-3">Role</th>
                    <th className="py-2 pr-3">Sales Supervisor</th>
                    <th className="py-2 pr-3">Assigned Zone</th>
                    <th className="py-2 pr-3">Targets (Day / Week / Month)</th>
                    <th className="py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {allProfiles.map((p) => {
                    const draft = edits[p.id] ?? {};
                    const currentRole = draft.role ?? p.role;
                    const currentSup =
                      draft.supervisor_id !== undefined ? draft.supervisor_id : p.supervisor_id;
                    const currentLoc =
                      draft.assigned_location_id !== undefined
                        ? draft.assigned_location_id
                        : p.assigned_location_id;
                    const dirty = Boolean(edits[p.id]);

                    return (
                      <tr key={p.id}>
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-major">{p.full_name}</div>
                          <div className="text-slate-500">{p.email}</div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <select
                            value={currentRole}
                            onChange={(e) =>
                              setEdits((prev) => ({
                                ...prev,
                                [p.id]: { ...prev[p.id], role: e.target.value as UserRole },
                              }))
                            }
                            className="rounded border border-slate-300 bg-white px-2 py-1"
                          >
                            <option value="sales_rep">Sales Rep</option>
                            <option value="sales_supervisor">Supervisor</option>
                            <option value="bd_manager">BD Manager</option>
                          </select>
                        </td>
                        <td className="py-2.5 pr-3">
                          {currentRole === 'sales_rep' ? (
                            <select
                              value={currentSup ?? ''}
                              onChange={(e) =>
                                setEdits((prev) => ({
                                  ...prev,
                                  [p.id]: { ...prev[p.id], supervisor_id: e.target.value || null },
                                }))
                              }
                              className="rounded border border-slate-300 bg-white px-2 py-1"
                            >
                              <option value="">Unassigned</option>
                              {supervisors.map((sup) => (
                                <option key={sup.id} value={sup.id}>
                                  {sup.full_name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3">
                          <select
                            value={currentLoc ?? ''}
                            onChange={(e) =>
                              setEdits((prev) => ({
                                ...prev,
                                [p.id]: {
                                  ...prev[p.id],
                                  assigned_location_id: e.target.value || null,
                                },
                              }))
                            }
                            className="max-w-[180px] rounded border border-slate-300 bg-white px-2 py-1"
                          >
                            <option value="">Unassigned</option>
                            <optgroup label="Addis Ababa">
                              {addisLocations.map((loc) => (
                                <option key={loc.id} value={loc.id}>
                                  {loc.name}
                                </option>
                              ))}
                            </optgroup>
                            <optgroup label="Regions">
                              {regionalLocations.map((loc) => (
                                <option key={loc.id} value={loc.id}>
                                  {loc.region_name} — {loc.name}
                                </option>
                              ))}
                            </optgroup>
                          </select>
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min={0}
                              value={draft.daily_visit_target ?? p.daily_visit_target}
                              onChange={(e) =>
                                setEdits((prev) => ({
                                  ...prev,
                                  [p.id]: {
                                    ...prev[p.id],
                                    daily_visit_target: parseInt(e.target.value, 10) || 0,
                                  },
                                }))
                              }
                              className="w-12 rounded border border-slate-300 px-1 py-1 text-center"
                            />
                            <input
                              type="number"
                              min={0}
                              value={draft.weekly_visit_target ?? p.weekly_visit_target}
                              onChange={(e) =>
                                setEdits((prev) => ({
                                  ...prev,
                                  [p.id]: {
                                    ...prev[p.id],
                                    weekly_visit_target: parseInt(e.target.value, 10) || 0,
                                  },
                                }))
                              }
                              className="w-12 rounded border border-slate-300 px-1 py-1 text-center"
                            />
                            <input
                              type="number"
                              min={0}
                              value={draft.monthly_visit_target ?? p.monthly_visit_target}
                              onChange={(e) =>
                                setEdits((prev) => ({
                                  ...prev,
                                  [p.id]: {
                                    ...prev[p.id],
                                    monthly_visit_target: parseInt(e.target.value, 10) || 0,
                                  },
                                }))
                              }
                              className="w-14 rounded border border-slate-300 px-1 py-1 text-center"
                            />
                          </div>
                        </td>
                        <td className="py-2.5">
                          <button
                            type="button"
                            disabled={!dirty || savingUserId === p.id}
                            onClick={() => void handleSaveProfile(p)}
                            className="inline-flex items-center gap-1 rounded bg-major px-2.5 py-1 font-semibold text-white hover:bg-major-dark disabled:opacity-35"
                          >
                            <Save className="h-3.5 w-3.5" />
                            {savingUserId === p.id ? 'Saving...' : 'Save'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <TeamMonitorPanel
        title={isBdManager ? 'All EthSwitch Zones & Sales Reps' : 'My Supervised Team'}
        latestStatuses={latestStatuses}
        statusLogs={statusLogs}
        targetPerformance={targetPerformance}
        recentVisits={visits}
        locations={locations}
        canAssignZone={isBdManager}
        onUpdated={loadData}
      />
    </div>
  );
}