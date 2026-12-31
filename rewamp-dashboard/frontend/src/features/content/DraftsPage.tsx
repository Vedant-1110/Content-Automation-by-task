import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Copy, FileText, Plus, Search, Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  Button,
  EmptyState,
  ErrorState,
  Menu,
  PageHeader,
  Skeleton,
  StatusChip,
} from '../../components/ui';

interface DraftListItem {
  id: string;
  title: string;
  platform: string;
  status: string;
  updatedAt: string;
  thumbnailUrl?: string | null;
  lastOpenSection?: string | null;
  contentType?: string | null;
  completedSteps?: number;
}

const STEP_LABELS: Record<string, string> = {
  idea: 'Idea',
  personalize: 'Personalize',
  script: 'Script',
  video: 'Video',
  thumbnail: 'Thumbnail',
  details: 'Post details',
};

export function DraftsPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<DraftListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'Idea' | 'Script' | 'Video' | 'Draft'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadDrafts = useCallback(async (force = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        items?: DraftListItem[];
        history?: DraftListItem[];
        drafts?: DraftListItem[];
      }>(
        `/automation/history?draftsOnly=1&limit=50${force ? '&refresh=1' : ''}`,
        force ? { skipCache: true } : {}
      );
      setItems(res.items || res.history || res.drafts || []);
    } catch (err) {
      setError((err as Error).message || 'Could not load drafts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDrafts();
  }, [loadDrafts]);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      const itemType = item.contentType || 'Draft';
      if (typeFilter !== 'all' && itemType !== typeFilter) return false;
      if (search.trim() && !item.title.toLowerCase().includes(search.trim().toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [items, typeFilter, search]);

  const handleDuplicate = async (id: string) => {
    setBusyId(id);
    try {
      await apiFetch(`/automation/${encodeURIComponent(id)}/duplicate`, { method: 'POST' });
      await loadDrafts(true);
    } catch (err) {
      setError((err as Error).message || 'Could not duplicate draft.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await apiFetch(`/automation/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((x) => x.id !== id));
    } catch (err) {
      setError((err as Error).message || 'Could not delete draft.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-7">
      <PageHeader
        title="Drafts"
        subtitle="Resume unfinished ideas, scripts, and videos right from where you left off."
        action={
          <Button
            variant="primary"
            icon={<Plus className="h-4 w-4" />}
            onClick={() => navigate('/dashboard/create')}
          >
            New content
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'Idea', 'Script', 'Video', 'Draft'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => setTypeFilter(kind)}
              className={`rounded-[var(--qs-radius-chip)] border-2 px-3 py-1.5 text-xs font-semibold transition-colors ${
                typeFilter === kind
                  ? 'border-[var(--qs-divider)] bg-[var(--qs-primary-fill)] text-[var(--qs-primary-fg)]'
                  : 'border-[var(--qs-divider)] bg-[var(--qs-surface)] text-[var(--qs-text-secondary)] hover:text-[var(--qs-text)]'
              }`}
            >
              {kind === 'all' ? 'All drafts' : `${kind}s`}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="h-4 w-4 text-[var(--qs-text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
            type="search"
            aria-label="Search drafts"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search drafts..."
            className="h-10 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] pl-9 pr-3 text-sm"
          />
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={() => void loadDrafts(true)} />}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          message={
            items.length === 0
              ? 'You have no unfinished drafts yet. Start with a topic, script, or video.'
              : 'No drafts match your current search or filter.'
          }
          action={
            <Button
              variant="primary"
              size="sm"
              icon={<Plus className="h-4 w-4" />}
              onClick={() => navigate('/dashboard/create')}
            >
              Create content
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((draft) => {
            const stepLabel = STEP_LABELS[draft.lastOpenSection || 'script'] || 'Script';
            const completed = draft.completedSteps ?? 0;
            const progressPct = Math.round((completed / 6) * 100);
            return (
              <div
                key={draft.id}
                className="rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4 sm:p-5 flex flex-col justify-between gap-4 hover:bg-[var(--qs-raised)]/30 transition-colors"
              >
                <div className="flex items-start gap-3">
                  {draft.thumbnailUrl ? (
                    <img
                      src={draft.thumbnailUrl}
                      alt=""
                      className="h-12 w-20 sm:h-14 sm:w-24 rounded-[var(--qs-radius-chip)] object-cover bg-[var(--qs-raised)] shrink-0"
                    />
                  ) : (
                    <div className="h-12 w-20 sm:h-14 sm:w-24 rounded-[var(--qs-radius-chip)] bg-[var(--qs-raised)] flex items-center justify-center shrink-0">
                      <FileText className="h-5 w-5 text-[var(--qs-text-secondary)]" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        to={`/dashboard/composer/${draft.id}`}
                        className="text-sm font-semibold text-[var(--qs-text)] hover:text-[var(--qs-accent)] line-clamp-2"
                      >
                        {draft.title || 'Untitled post'}
                      </Link>
                      <Menu
                        items={[
                          {
                            id: 'duplicate',
                            label: 'Duplicate',
                            icon: <Copy className="h-3.5 w-3.5" />,
                            onClick: () => void handleDuplicate(draft.id),
                          },
                          {
                            id: 'delete',
                            label: 'Delete',
                            destructive: true,
                            icon: <Trash2 className="h-3.5 w-3.5" />,
                            onClick: () => void handleDelete(draft.id),
                          },
                        ]}
                      />
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[var(--qs-text-secondary)]">
                      <StatusChip label={draft.contentType || 'Draft'} tone="accent" />
                      <span>Step: {stepLabel}</span>
                      <span>·</span>
                      <span>Updated {new Date(draft.updatedAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between text-[11px] text-[var(--qs-text-secondary)]">
                    <span>Composer progress</span>
                    <span>
                      {completed}/6 steps ({progressPct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--qs-raised)]">
                    <div
                      className="h-full rounded-full bg-[var(--qs-accent)] transition-all"
                      style={{ width: `${Math.max(8, progressPct)}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={busyId === draft.id}
                      icon={<ArrowRight className="h-3.5 w-3.5" />}
                      onClick={() => navigate(`/dashboard/composer/${draft.id}`)}
                    >
                      Continue editing
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
