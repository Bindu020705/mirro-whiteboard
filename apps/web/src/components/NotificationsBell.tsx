import { useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import type { NotificationDTO } from '@mirro/shared';
import { apiFetch } from '../lib/api';

export function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationDTO[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ notifications: NotificationDTO[] }>('/api/notifications');
      setItems(data.notifications);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    return () => clearInterval(timer);
  }, []);

  const unread = items.filter((n) => !n.read).length;

  const markRead = async (id: string) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' }).catch(() => {});
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' }).catch(() => {});
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          if (!open) void load();
        }}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-[#E3E7ED] bg-white text-[#20242C] hover:bg-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#5557D9]"
        aria-label="Notifications"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#C2413B] px-1 text-[10px] font-semibold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-11 z-40 w-80 overflow-hidden rounded-xl border border-[#E3E7ED] bg-white shadow-lg">
            <div className="flex items-center justify-between border-b border-[#E3E7ED] px-4 py-3">
              <span className="text-sm font-semibold text-[#20242C]">Notifications</span>
              {unread > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className="flex items-center gap-1 text-xs font-medium text-[#5557D9] hover:underline"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark all read
                </button>
              )}
            </div>
            <div className="max-h-80 overflow-y-auto">
              {loading && items.length === 0 && (
                <div className="px-4 py-6 text-center text-xs text-[#697386]">Loading...</div>
              )}
              {!loading && items.length === 0 && (
                <div className="px-4 py-8 text-center text-xs text-[#697386]">
                  No notifications yet.
                </div>
              )}
              {items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => void markRead(n.id)}
                  className={`block w-full border-b border-[#F1F3F6] px-4 py-3 text-left transition hover:bg-[#F7F8FA] ${
                    n.read ? 'bg-white' : 'bg-[#EEF2FF]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#20242C]">{n.title}</span>
                    {!n.read && <span className="h-2 w-2 rounded-full bg-[#5557D9]" />}
                  </div>
                  <p className="mt-1 text-xs text-[#697386]">{n.message}</p>
                  <span className="mt-1 block text-[10px] text-[#94A3B8]">
                    {new Date(n.createdAt).toLocaleString()}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
