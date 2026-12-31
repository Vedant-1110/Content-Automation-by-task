import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Calendar as CalendarIcon, List, Plus, Trash2, Copy, RotateCw } from 'lucide-react';
import { ApiError, apiFetch } from '../../lib/api';
import { PlatformBadges, type PlatformPublishResult } from './PlatformBadges';
import {
  Button,
  EmptyState,
  ErrorState,
  Menu,
  PageHeader,
  Sheet,
  Skeleton,
  StatusChip,
  Tabs,
  type StatusTone,
} from '../../components/ui';
import { ProductionCalendar } from '../strategy/ProductionCalendar';

interface ContentItem {
  id: string;
  title: string;
  status: string;
  platforms?: string[];
  thumbnailUrl?: string | null;
  updatedAt: string;
  scheduledAt?: string | null;
  scheduledFor?: string | null;
  publishedAt?: string | null;
  error?: string | null;
  platformResults?: PlatformPublishResult[];
}

const STATUS_TONE: Record<string, StatusTone> = {
  DRAFT: 'neutral',
  SCHEDULED: 'accent',
  PUBLISHING: 'accent',
  PUBLISHED: 'success',
  PARTLY_PUBLISHED: 'warning',
  FAILED: 'danger',
};

export function ContentPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'calendar' ? 'calendar' : 'list';
  const [statusFilter, setStatusFilter] = useState(
    (searchParams.get('status') || 'all').toLowerCase()
  );
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<ContentItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkTimes, setBulkTimes] = useState<Record<string, string>>({});
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMsg, setBulkMsg] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const formatErrorMessage = (err: unknown): string => {
    if (err instanceof ApiError) {
      if (err.status === 401 || err.status === 403) {
        return 'Your session expired. Please sign in again.';
      }
      if (err.status === 408) {
        return 'Request timed out. Please try again.';
      }
    }
    return (err as Error)?.message || 'Could not load content.';
  };

  const loadItems = useCallback(async (opts?: { forceRefresh?: boolean; offset?: number }) => {
    const offset = opts?.offset ?? 0;
    const force = Boolean(opts?.forceRefresh);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (offset > 0) {
      setLoadingMore(true);
    } else if (items.length === 0) {
      setLoading(true);
    }
    setError(null);
    try {
      const qs = new URLSearchParams({
        limit: '25',
        offset: String(offset),
        ...(force ? { refresh: '1' } : {}),
      });
      const res = await apiFetch<{
        history?: ContentItem[];
        items?: ContentItem[];
        drafts?: ContentItem[];
        hasMore?: boolean;
      }>(`/automation/history?${qs.toString()}`, {
        signal: controller.signal,
        ...(force ? { skipCache: true } : {}),
      });
      const list = res.history || res.items || res.drafts || [];
      setItems((prev) => (offset > 0 ? [...prev, ...list] : list));
      setHasMore(Boolean(res.hasMore));
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(formatErrorMessage(err));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [items.length]);

  useEffect(() => {
    const paramStatus = (searchParams.get('status') || 'all').toLowerCase();
    setStatusFilter(paramStatus);
  }, [searchParams]);

  useEffect(() => {
    if (activeTab !== 'list') return;
    void loadItems();
    return () => abortRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  // Automatically poll for scheduled post transitions so the user does not need to refresh manually
  useEffect(() => {
    if (activeTab !== 'list') return;
    const hasScheduled = items.some((item) => {
      const st = (item.status || '').toUpperCase();
      return st === 'SCHEDULED' || st === 'PUBLISHING';
    });
    const intervalMs = hasScheduled ? 15_000 : 45_000;
    const timer = window.setInterval(() => {
      void loadItems({ forceRefresh: true });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [activeTab, items, loadItems]);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      const st = (item.status || 'DRAFT').toUpperCase();
      if (statusFilter === 'draft' && st !== 'DRAFT') return false;
      if (statusFilter === 'scheduled' && st !== 'SCHEDULED') return false;
      if (statusFilter === 'published' && st !== 'PUBLISHED') return false;
      if (statusFilter === 'failed' && st !== 'FAILED' && st !== 'PARTLY_PUBLISHED') return false;
      if (search.trim() && !item.title.toLowerCase().includes(search.trim().toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [items, statusFilter, search]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const openBulkSchedule = () => {
    const base = new Date();
    base.setHours(base.getHours() + 2, 0, 0, 0);
    const nextTimes: Record<string, string> = {};
    selectedIds.forEach((id, idx) => {
      const slot = new Date(base.getTime() + idx * 24 * 60 * 60 * 1000);
      nextTimes[id] = slot.toISOString().slice(0, 16);
    });
    setBulkTimes(nextTimes);
    setBulkMsg(null);
    setBulkOpen(true);
  };

  const submitBulkSchedule = async () => {
    setBulkBusy(true);
    setBulkMsg(null);
    let okCount = 0;
    for (const id of selectedIds) {
      const at = bulkTimes[id];
      if (!at) continue;
      try {
        await apiFetch('/automation/schedule', {
          method: 'POST',
          body: JSON.stringify({ draftId: id, scheduleAt: new Date(at).toISOString() }),
        });
        okCount += 1;
      } catch {
        // continue remaining
      }
    }
    setBulkBusy(false);
    setBulkMsg(`Scheduled ${okCount} of ${selectedIds.length} posts.`);
    setSelectedIds([]);
    loadItems();
  };

  const duplicateItem = async (id: string) => {
    try {
      await apiFetch(`/automation/${id}/duplicate`, { method: 'POST' });
      await loadItems({ forceRefresh: true });
    } catch (err) {
      setError((err as Error).message || 'Could not duplicate post.');
    }
  };

  const deleteItem = async (id: string) => {
    try {
      await apiFetch(`/automation/${id}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((x) => x.id !== id));
    } catch (err) {
      setError((err as Error).message || 'Could not delete post.');
    }
  };

  const retryFailed = async (id: string) => {
    setRetryingId(id);
    setError(null);
    try {
      await apiFetch(`/automation/${id}/retry`, { method: 'POST' });
      await loadItems();
    } catch (err) {
      setError((err as Error).message || 'Could not retry failed platforms.');
      await loadItems();
    } finally {
      setRetryingId(null);
    }
  };

  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <div className="space-y-6">
      <PageHeader
        title={activeTab === 'calendar' ? 'Content Calendar' : 'Published Content'}
        subtitle={
          activeTab === 'calendar'
            ? `Schedule and track upcoming posts (${timezone})`
            : 'Filter drafts, scheduled posts, published results, and failed runs.'
        }
        action={
          <Button
            variant="primary"
            icon={<Plus className="h-4 w-4" />}
            onClick={() => navigate('/dashboard/create')}
          >
            Create
          </Button>
        }
      />

      <Tabs
        activeId={activeTab}
        onChange={(id) => setSearchParams({ tab: id })}
        items={[
          { id: 'list', label: 'List', icon: <List className="h-4 w-4" /> },
          { id: 'calendar', label: 'Calendar', icon: <CalendarIcon className="h-4 w-4" /> },
        ]}
      />

      {activeTab === 'calendar' ? (
        <ProductionCalendar />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all', label: 'All' },
                { id: 'draft', label: 'Drafts' },
                { id: 'scheduled', label: 'Scheduled' },
                { id: 'published', label: 'Published' },
                { id: 'failed', label: 'Failed' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`rounded-[var(--qs-radius-chip)] border-2 px-3 py-1.5 text-xs font-semibold transition-colors ${
                    statusFilter === f.id
                      ? 'border-[var(--qs-divider)] bg-[var(--qs-primary-fill)] text-[var(--qs-primary-fg)]'
                      : 'border-[var(--qs-divider)] bg-[var(--qs-surface)] text-[var(--qs-text-secondary)] hover:text-[var(--qs-text)]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <input
              type="search"
              aria-label="Search content"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search posts..."
              className="h-10 w-full sm:w-64 rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-sm"
            />
          </div>

          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-accent-soft)] px-4 py-2.5 text-sm">
              <span className="font-medium text-[var(--qs-accent)]">
                {selectedIds.length} selected
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => setSelectedIds([])}>
                  Clear
                </Button>
                <Button variant="primary" size="sm" onClick={openBulkSchedule}>
                  Schedule selected
                </Button>
              </div>
            </div>
          )}

          {error && <ErrorState message={error} onRetry={() => void loadItems({ forceRefresh: true })} />}

          {loading && items.length === 0 ? (
            <div className="space-y-2">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : !error && filtered.length === 0 ? (
            <EmptyState
              message="No posts match this filter yet."
              action={
                <Button variant="primary" size="sm" onClick={() => navigate('/dashboard/create')}>
                  Create post
                </Button>
              }
            />
          ) : filtered.length > 0 ? (
            <div className="space-y-3">
              <div className="divide-y-2 divide-[var(--qs-divider)]/20 rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)]">
              {filtered.map((item) => {
                const st = (item.status || 'DRAFT').toUpperCase();
                return (
                  <div
                    key={item.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--qs-raised)]/50"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        aria-label={`Select ${item.title}`}
                        checked={selectedIds.includes(item.id)}
                        onChange={() => toggleSelect(item.id)}
                      />
                      <Link
                        to={`/dashboard/composer/${item.id}`}
                        className="min-w-0 flex-1 flex items-center gap-3"
                      >
                        {item.thumbnailUrl ? (
                          <img
                            src={item.thumbnailUrl}
                            alt=""
                            className="h-10 w-16 rounded-[var(--qs-radius-chip)] object-cover bg-[var(--qs-raised)] shrink-0"
                          />
                        ) : (
                          <div className="h-10 w-16 rounded-[var(--qs-radius-chip)] bg-[var(--qs-raised)] shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[var(--qs-text)] truncate">
                            {item.title || 'Untitled post'}
                          </p>
                          <p className="text-xs text-[var(--qs-text-secondary)]">
                            {st === 'PUBLISHED' || st === 'PARTLY_PUBLISHED'
                              ? `Published ${new Date(item.publishedAt || item.updatedAt).toLocaleString()}`
                              : st === 'SCHEDULED' && (item.scheduledFor || item.scheduledAt)
                                ? `Scheduled ${new Date((item.scheduledFor || item.scheduledAt)!).toLocaleString()}`
                                : new Date(item.scheduledAt || item.updatedAt).toLocaleDateString()}
                            {item.error ? ` · ${item.error}` : ''}
                          </p>
                        </div>
                      </Link>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:shrink-0 pl-7 sm:pl-0">
                      <PlatformBadges results={item.platformResults} postStatus={st} />
                      <StatusChip
                        label={st === 'PARTLY_PUBLISHED' ? 'Partially Published' : st.replace('_', ' ')}
                        tone={STATUS_TONE[st] || 'neutral'}
                      />
                      {(st === 'PARTLY_PUBLISHED' || st === 'FAILED') &&
                        item.platformResults?.some((p) => p.status === 'failed') && (
                          <Button
                            variant="ghost"
                            size="sm"
                            loading={retryingId === item.id}
                            icon={<RotateCw className="h-3.5 w-3.5" />}
                            onClick={() => retryFailed(item.id)}
                          >
                            Retry failed
                          </Button>
                        )}
                      <Menu
                        items={[
                          {
                            id: 'open',
                            label: 'Open in Composer',
                            icon: <Copy className="h-3.5 w-3.5" />,
                            onClick: () => navigate(`/dashboard/composer/${item.id}`),
                          },
                          {
                            id: 'duplicate',
                            label: 'Duplicate as Draft',
                            icon: <Copy className="h-3.5 w-3.5" />,
                            onClick: () => void duplicateItem(item.id),
                          },
                          {
                            id: 'delete',
                            label: 'Delete',
                            destructive: true,
                            icon: <Trash2 className="h-3.5 w-3.5" />,
                            onClick: () => deleteItem(item.id),
                          },
                        ]}
                      />
                    </div>
                  </div>
                );
              })}
              </div>
              {hasMore && (
                <div className="flex justify-center">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={loadingMore}
                    onClick={() => void loadItems({ offset: items.length })}
                  >
                    Load more
                  </Button>
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}

      <Sheet
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Schedule selected posts"
        description={`Adjust each slot (${timezone}) and confirm once.`}
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="ghost" onClick={() => setBulkOpen(false)} disabled={bulkBusy}>
              Close
            </Button>
            <Button variant="primary" loading={bulkBusy} onClick={submitBulkSchedule}>
              Confirm schedule
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          {bulkMsg && <StatusChip label={bulkMsg} tone="success" />}
          {selectedIds.map((id) => {
            const post = items.find((i) => i.id === id);
            return (
              <div
                key={id}
                className="rounded-[var(--qs-radius-control)] border border-[var(--qs-divider)] p-3 space-y-2"
              >
                <p className="text-sm font-medium truncate">{post?.title || id}</p>
                <input
                  type="datetime-local"
                  value={bulkTimes[id] || ''}
                  onChange={(e) =>
                    setBulkTimes((prev) => ({ ...prev, [id]: e.target.value }))
                  }
                  className="h-9 w-full rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2.5 text-sm"
                />
              </div>
            );
          })}
        </div>
      </Sheet>
    </div>
  );
}
