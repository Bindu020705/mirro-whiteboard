import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, ExternalLink, MoreVertical, Trash2, Check } from 'lucide-react';
import type { NotificationDTO } from '@mirro/shared';
import { apiFetch } from '../lib/api';

export function NotificationsBell() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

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

  const deleteNotification = async (id: string) => {
    setOpenMenuId(null);
    setItems((prev) => prev.filter((n) => n.id !== id));
    await apiFetch(`/api/notifications/${id}`, { method: 'DELETE' }).catch(() => {
      void load();
    });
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
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="fixed right-3 top-16 z-50 w-80 max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl border border-[#DDD8FF] bg-white shadow-2xl shadow-indigo-900/15 sm:absolute sm:right-0 sm:top-11">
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
                <div
                  key={n.id}
                  onClick={() => {
                    if (openMenuId === n.id) {
                      setOpenMenuId(null);
                      return;
                    }
                    void markRead(n.id);
                    if (n.boardId) {
                      setOpen(false);
                      navigate(`/board/${n.boardId}`);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void markRead(n.id);
                      if (n.boardId) {
                        setOpen(false);
                        navigate(`/board/${n.boardId}`);
                      }
                    }
                  }}
                  className={`relative block w-full cursor-pointer border-b border-[#F1F3F6] px-4 py-3 text-left transition hover:bg-[#F7F8FA] ${
                    n.read ? 'bg-white' : 'bg-[#EEF2FF]/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-[#20242C]">{n.title}</span>
                    <div className="flex shrink-0 items-center gap-1">
                      {!n.read && <span className="h-2 w-2 rounded-full bg-[#5557D9]" />}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenMenuId((cur) => (cur === n.id ? null : n.id));
                        }}
                        aria-label="Notification actions"
                        title="More options"
                        className={`flex h-6 w-6 items-center justify-center rounded-lg transition ${
                          openMenuId === n.id
                            ? 'bg-[#EEF2FF] text-[#5557D9]'
                            : 'text-[#697386] hover:bg-white hover:text-[#20242C]'
                        }`}
                      >
                        <MoreVertical className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {openMenuId === n.id && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute right-3 top-10 z-50 w-40 rounded-xl border border-[#DDD8FF] bg-white p-1.5 shadow-xl shadow-indigo-900/15"
                    >
                      {!n.read && (
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null);
                            void markRead(n.id);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#20242C] hover:bg-[#F4F3FF]"
                        >
                          <Check className="h-3.5 w-3.5 text-[#5557D9]" />
                          Mark as read
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void deleteNotification(n.id)}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#C2413B] hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                  )}

                  <p className="mt-1 text-xs text-[#5B5F7B]">{n.message}</p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-[10px] text-[#94A3B8]">
                      {new Date(n.createdAt).toLocaleString()}
                    </span>
                    {n.boardId && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void markRead(n.id);
                          setOpen(false);
                          navigate(`/board/${n.boardId}`);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#EEF2FF] px-2.5 py-1 text-[11px] font-semibold text-[#5557D9] transition hover:bg-[#5557D9] hover:text-white"
                      >
                        View
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
