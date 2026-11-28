'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { Bell, CheckCheck, AlertTriangle, MessageSquareText } from 'lucide-react';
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
        className="relative inline-flex items-center justify-center rounded-lg border border-white/30 p-2 text-white hover:bg-major-dark"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-minor px-1 text-[10px] font-bold text-white shadow">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-xl sm:w-96">
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Notifications</h3>
              <p className="text-[11px] text-slate-500">
                {unreadCount > 0 ? `${unreadCount} unread alert(s)` : 'All caught up'}
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void markAllRead()}
                className="inline-flex items-center gap-1 rounded-md bg-major-soft px-2.5 py-1 text-xs font-semibold text-major-dark hover:bg-major hover:text-white disabled:opacity-50"
              >
                <CheckCheck className="h-3.5 w-3.5" /> Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-slate-500">
                No notifications yet. You will be alerted automatically when reports or issues are submitted.
              </p>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (!n.is_read) void markOneRead(n.id);
                  }}
                  className={`flex w-full items-start gap-2.5 px-4 py-3 text-left transition hover:bg-slate-50 ${
                    !n.is_read
                      ? n.priority === 'urgent'
                        ? 'bg-minor-soft/50'
                        : 'bg-major-soft/40'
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
                      <p className="truncate text-xs font-bold text-slate-900">{n.title}</p>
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
      )}
    </div>
  );
}