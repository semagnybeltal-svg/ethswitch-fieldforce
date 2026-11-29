'use client';

import { useEffect, useState, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import FieldIssuePanel from '@/components/FieldIssuePanel';
import type { FieldIssueRecord, Profile } from '@/types/database';

export default function FieldIssuesPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [issues, setIssues] = useState<FieldIssueRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    const [{ data: prof }, { data: issueRows }] = await Promise.all([
      supabase.from('profiles').select('*, locations(*)').eq('id', user.id).single(),
      supabase
        .from('field_issues')
        .select('*, rep:profiles!field_issues_rep_id_fkey(full_name, email)')
        .order('created_at', { ascending: false })
        .limit(40),
    ]);

    setProfile((prof ?? null) as unknown as Profile | null);
    setIssues((issueRows ?? []) as unknown as FieldIssueRecord[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (loading || !profile) {
    return <div className="py-16 text-center text-sm text-slate-500">Loading field issues...</div>;
  }

  return (
    <div className="space-y-6">
      <FieldIssuePanel profile={profile} issues={issues} onUpdated={loadData} />
    </div>
  );
}