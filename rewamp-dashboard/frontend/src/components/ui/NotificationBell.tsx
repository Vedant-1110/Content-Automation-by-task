import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  FileText,
  Inbox,
  Link2,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { apiFetch, getStoredToken } from '../../lib/api';

export interface NotificationItem {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error' | string;
  category: 'content' | 'publishing' | 'inbox' | 'accounts' | 'trends' | 'system' | string;
  title: string;
  message: string;
  link?: string | null;
  read: boolean;
  emailSent?: boolean;
  createdAt: string;
}

function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString();
}

function categoryIcon(category: string, type: string) {
  if (type === 'error' || type === 'warning') {
    return <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />;
  }
  switch (category) {
    case 'content':
      return <FileText className="h-4 w-4 text-[var(--qs-accent)] shrink-0" />;
    case 'publishing':
      return <Send className="h-4 w-4 text-emerald-500 shrink-0" />;
    case 'inbox':
      return <Inbox className="h-4 w-4 text-sky-500 shrink-0" />;
    case 'accounts':
      return <Link2 className="h-4 w-4 text-indigo-500 shrink-0" />;
    case 'trends':
      return <TrendingUp className="h-4 w-4 text-purple-500 shrink-0" />;
    default:
      return <Sparkles className="h-4 w-4 text-[var(--qs-accent)] shrink-0" />;
  }
}

export function NotificationBell({
  align = 'right',
  collapsed = false,
  showLabel = false,
}: {
  align?: 'left' | 'right';
  collapsed?: boolean;
  showLabel?: boolean;
}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ notifications: NotificationItem[]; unreadCount: number }>(
        '/notifications?limit=30',
        { skipCache: true }
      );
      setItems(Array.isArray(res.notifications) ? res.notifications : []);
      setUnreadCount(typeof res.unreadCount === 'number' ? res.unreadCount : 0);
    } catch (err) {
      if (!silent) {
        setError((err as Error).message || 'Could not load notifications.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications(true);
  }, [loadNotifications]);

  // Real-time SSE stream + fallback polling
  useEffect(() => {
    const token = getStoredToken();
    const url = token
      ? `/api/notifications/stream?token=${encodeURIComponent(token)}`
      : '/api/notifications/stream';

    let es: EventSource | null = null;
    try {
      es = new EventSource(url, { withCredentials: true });
      es.addEventListener('notification', (event) => {
        try {
          const incoming = JSON.parse((event as MessageEvent).data) as NotificationItem;
          setItems((prev) => {
            if (prev.some((n) => n.id === incoming.id)) return prev;
            return [incoming, ...prev].slice(0, 40);
          });
          if (!incoming.read) {
            setUnreadCount((c) => c + 1);
          }
        } catch {
          // ignore malformed frames
        }
      });
    } catch {
      // EventSource not supported or blocked; rely on interval fallback below
    }

    const fallbackInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadNotifications(true);
      }
    }, 30_000);

    return () => {
      window.clearInterval(fallbackInterval);
      if (es) es.close();
    };
  }, [loadNotifications]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      void loadNotifications(false);
    }
  };

  const markRead = async (item: NotificationItem) => {
    if (!item.read) {
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
      await apiFetch<{ unreadCount: number }>(`/notifications/${encodeURIComponent(item.id)}/read`, {
        method: 'PATCH',
      })
        .then((res) => {
          if (typeof res.unreadCount === 'number') setUnreadCount(res.unreadCount);
        })
        .catch(() => {});
    }
    if (item.link) {
      setOpen(false);
      navigate(item.link);
    }
  };

  const markAllRead = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
    await apiFetch('/notifications/read-all', { method: 'POST' }).catch(() => {
      void loadNotifications(true);
    });
  };

  const deleteNotification = async (e: React.MouseEvent, item: NotificationItem) => {
    e.stopPropagation();
    setItems((prev) => prev.filter((n) => n.id !== item.id));
    if (!item.read) {
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    await apiFetch<{ unreadCount: number }>(`/notifications/${encodeURIComponent(item.id)}`, {
      method: 'DELETE',
    })
      .then((res) => {
        if (typeof res.unreadCount === 'number') setUnreadCount(res.unreadCount);
      })
      .catch(() => {
        void loadNotifications(true);
      });
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        aria-expanded={open}
        title="Notifications"
        className={`relative inline-flex items-center justify-center rounded-lg text-[var(--qs-text-secondary)] hover:bg-[var(--qs-raised)]/80 hover:text-[var(--qs-text)] transition-colors ${
          showLabel && !collapsed ? 'w-full justify-between px-3 h-9 text-sm' : 'h-9 w-9'
        }`}
      >
        <span className="inline-flex items-center gap-3">
          <span className="relative inline-flex">
            <Bell className="h-[18px] w-[18px] shrink-0" />
            {unreadCount > 0 && (!showLabel || collapsed) && (
              <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </span>
          {showLabel && !collapsed && <span>Notifications</span>}
        </span>
        {showLabel && !collapsed && unreadCount > 0 && (
          <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-600 px-1.5 text-[11px] font-semibold text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications panel"
          className={`absolute z-50 mt-2 w-[min(340px,calc(100vw-1.5rem))] rounded-xl border border-black/10 dark:border-white/10 bg-[var(--qs-surface)] shadow-xl ${
            align === 'left' ? 'left-0' : 'right-0'
          }`}
        >
          <div className="flex items-center justify-between border-b border-[var(--qs-divider)] px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[var(--qs-text)]">Notifications</span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-[var(--qs-accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--qs-accent)]">
                  {unreadCount} new
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--qs-accent)] hover:bg-[var(--qs-accent-soft)] transition-colors"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark all read
                </button>
              )}
              <button
                type="button"
                title="Notification preferences"
                onClick={() => {
                  setOpen(false);
                  navigate('/dashboard/settings');
                }}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--qs-text-secondary)] hover:bg-[var(--qs-raised)] hover:text-[var(--qs-text)]"
              >
                <Settings2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="max-h-[380px] overflow-y-auto divide-y divide-[var(--qs-divider)]">
            {loading && items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[var(--qs-text-secondary)]">
                Loading notifications...
              </div>
            ) : error ? (
              <div className="px-4 py-6 text-center space-y-2">
                <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
                <button
                  type="button"
                  onClick={() => void loadNotifications(false)}
                  className="rounded-md border border-[var(--qs-border-strong)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--qs-raised)]"
                >
                  Retry
                </button>
              </div>
            ) : items.length === 0 ? (
              <div className="px-4 py-10 text-center space-y-1">
                <Bell className="mx-auto h-6 w-6 text-[var(--qs-text-muted)]" />
                <p className="text-xs font-medium text-[var(--qs-text)]">No notifications yet</p>
                <p className="text-[11px] text-[var(--qs-text-secondary)]">
                  Alerts for publishing, scripts, inbox triggers, and account status appear here.
                </p>
              </div>
            ) : (
              items.map((item) => (
                <div
                  key={item.id}
                  onClick={() => void markRead(item)}
                  className={`group flex cursor-pointer items-start gap-2.5 px-3.5 py-2.5 transition-colors hover:bg-[var(--qs-raised)]/60 ${
                    !item.read ? 'bg-[var(--qs-accent-soft)]/35' : ''
                  }`}
                >
                  <div className="mt-0.5">{categoryIcon(item.category, item.type)}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p
                        className={`text-xs leading-snug ${
                          !item.read
                            ? 'font-semibold text-[var(--qs-text)]'
                            : 'font-medium text-[var(--qs-text)]'
                        }`}
                      >
                        {item.title}
                      </p>
                      <span className="shrink-0 text-[10px] text-[var(--qs-text-muted)]">
                        {formatRelativeTime(item.createdAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--qs-text-secondary)]">
                      {item.message}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Delete notification"
                    onClick={(e) => void deleteNotification(e, item)}
                    className="sm:opacity-0 sm:group-hover:opacity-100 rounded p-1 text-[var(--qs-text-muted)] hover:bg-rose-500/10 hover:text-rose-500 transition-opacity"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
