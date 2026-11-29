'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { Bell, CheckCheck, AlertTriangle, MessageSquareText, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { NotificationRecord } from '@/types/database';

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const fetchNotifications = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(20);
    setItems((data ?? []) as NotificationRecord[]);
  }, []);

  useEffect(() => {
    void fetchNotifications();
    const interval = setInterval(() => {
      void fetchNotifications();
    }, 25000);
    return () => clearInterval(interval);
  }, [fetchNotifications]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const unreadCount = items.filter((n) => !n.is_read).length;

  async function markOneRead(id: string) {
    const supabase = createClient();
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
  }

  async function markAllRead() {
    setLoading(true);
    const supabase = createClient();
    const unreadIds = items.filter((n) => !n.is_read).map((n) => n.id);
    if (unreadIds.length > 0) {
      await supabase.from('notifications').update({ is_read: true }).in('id', unreadIds);
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    }
    setLoading(false);
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void fetchNotifications();
        }}
        aria-label="Notifications"
        className="relative inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-slate-200 bg-major-soft/70 p-2 text-major hover:bg-major-soft"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-minor px-1 text-[10px] font-bold text-white shadow">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          {/* Mobile backdrop */}
          <div
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 bg-major/40 sm:hidden"
          />

          {/* Full-width drawer on phones, anchored dropdown on desktop */}
          <div className="fixed inset-x-3 top-16 z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96 sm:rounded-xl">
            <div className="flex items-center justify-between border-b border-slate-100 bg-major-soft/60 px-4 py-3">
              <div>
                <h3 className="text-sm font-bold text-major">Notifications</h3>
                <p className="text-[11px] text-slate-500">
                  {unreadCount > 0 ? `${unreadCount} unread alert(s)` : 'All caught up'}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void markAllRead()}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-md bg-major px-2.5 py-1 text-xs font-semibold text-white hover:bg-major-dark disabled:opacity-50"
                  >
                    <CheckCheck className="h-3.5 w-3.5" /> Read all
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close notifications"
                  className="rounded-md p-1.5 text-slate-500 hover:bg-white sm:hidden"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="max-h-[70vh] divide-y divide-slate-100 overflow-y-auto sm:max-h-80">
              {items.length === 0 ? (
                <p className="px-4 py-8 text-center text-xs text-slate-500">
                  No notifications yet. You will be alerted automatically when check-ins, visits, or issues are submitted.
                </p>
              ) : (
                items.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      if (!n.is_read) void markOneRead(n.id);
                    }}
                    className={`flex w-full items-start gap-2.5 px-4 py-3.5 text-left transition hover:bg-slate-50 ${
                      !n.is_read
                        ? n.priority === 'urgent'
                          ? 'bg-minor-soft/60'
                          : 'bg-major-soft/50'
                        : 'bg-white'
                    }`}
                  >
                    {n.priority === 'urgent' ? (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-minor" />
                    ) : (
                      <MessageSquareText className="mt-0.5 h-4 w-4 shrink-0 text-major" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-major">{n.title}</p>
                        {!n.is_read && (
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              n.priority === 'urgent' ? 'bg-minor' : 'bg-major'
                            }`}
                          />
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600">{n.message}</p>
                      <p className="mt-1 text-[10px] text-slate-400">
                        {new Date(n.created_at).toLocaleString()}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}