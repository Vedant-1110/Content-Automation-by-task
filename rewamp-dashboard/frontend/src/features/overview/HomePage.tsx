import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Plus } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useDashboard } from '../../providers/dashboard';
import { Button, EmptyState, ErrorState, PageHeader, Skeleton, StatusChip } from '../../components/ui';

interface DraftSummary {
  id: string;
  title: string;
  status: string;
  updatedAt: string;
  scheduledAt?: string | null;
}

export function HomePage() {
  const { session } = useDashboard();
  const navigate = useNavigate();
  const [items, setItems] = useState<DraftSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHome = () => {
    setLoading(true);
    setError(null);
    apiFetch<{ history?: DraftSummary[]; drafts?: DraftSummary[] }>('/automation/history')
      .then((res) => setItems(res.history || res.drafts || []))
      .catch((err) => setError((err as Error).message || 'Could not load your recent activity.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadHome();
  }, []);

  const userName = session.status === 'authenticated' ? session.user.name || 'Creator' : 'Creator';
  const latestDraft = items.find((i) => (i.status || '').toUpperCase() === 'DRAFT');
  const failedItems = items.filter((i) => (i.status || '').toUpperCase() === 'FAILED');
  const upcoming = items
    .filter((i) => (i.status || '').toUpperCase() === 'SCHEDULED')
    .slice(0, 5);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${userName}`}
        subtitle="Pick up where you left off or start something new."
        action={
          latestDraft ? (
            <Button
              variant="primary"
              icon={<ArrowRight className="h-4 w-4" />}
              onClick={() => navigate(`/dashboard/composer/${latestDraft.id}`)}
            >
              Continue draft
            </Button>
          ) : (
            <Button
              variant="primary"
              icon={<Plus className="h-4 w-4" />}
              onClick={() => navigate('/dashboard/create')}
            >
              Create
            </Button>
          )
        }
      />

      {error && <ErrorState message={error} onRetry={loadHome} />}

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : !latestDraft && failedItems.length === 0 && upcoming.length === 0 ? (
        <div className="space-y-4">
          <EmptyState
            message="No drafts or scheduled posts yet. Start with a topic, script, or ready video."
            action={
              <Button
                variant="primary"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => navigate('/dashboard/create')}
              >
                Create post
              </Button>
            }
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Link
              to="/dashboard/content"
              className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4 hover:bg-[var(--qs-raised)] transition-colors"
            >
              <p className="text-sm font-semibold text-[var(--qs-text)]">Content &amp; Calendar</p>
              <p className="mt-1 text-xs text-[var(--qs-text-secondary)]">
                View drafts, scheduled posts, and your production calendar.
              </p>
            </Link>
            <Link
              to="/dashboard/inbox"
              className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4 hover:bg-[var(--qs-raised)] transition-colors"
            >
              <p className="text-sm font-semibold text-[var(--qs-text)]">Smart Inbox</p>
              <p className="mt-1 text-xs text-[var(--qs-text-secondary)]">
                Reply to comments, DMs, and manage Comment-to-DM rules.
              </p>
            </Link>
            <Link
              to="/dashboard/settings?tab=accounts"
              className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4 hover:bg-[var(--qs-raised)] transition-colors"
            >
              <p className="text-sm font-semibold text-[var(--qs-text)]">Connected Accounts</p>
              <p className="mt-1 text-xs text-[var(--qs-text-secondary)]">
                Check YouTube, Instagram, and Facebook connections.
              </p>
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {latestDraft && (
            <section className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--qs-text-secondary)]">
                  Latest draft
                </p>
                <h2 className="mt-1 text-base font-semibold text-[var(--qs-text)]">
                  {latestDraft.title || 'Untitled post'}
                </h2>
                <p className="text-xs text-[var(--qs-text-secondary)]">
                  Updated {new Date(latestDraft.updatedAt).toLocaleString()}
                </p>
              </div>
              <Link
                to={`/dashboard/composer/${latestDraft.id}`}
                className="inline-flex h-9 items-center gap-2 rounded-[var(--qs-radius-control)] bg-[var(--qs-accent)] px-4 text-sm font-medium text-[var(--qs-accent-fg)] hover:bg-[var(--qs-accent-hover)]"
              >
                Continue draft
              </Link>
            </section>
          )}

          {failedItems.length > 0 && (
            <section className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-danger)]/30 bg-[var(--qs-surface)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--qs-text)]">Needs attention</h2>
                <Link
                  to="/dashboard/content?status=failed"
                  className="text-xs font-medium text-[var(--qs-accent)] hover:underline"
                >
                  View all
                </Link>
              </div>
              <ul className="space-y-2">
                {failedItems.slice(0, 3).map((item) => (
                  <li key={item.id} className="flex items-center justify-between text-sm">
                    <Link to={`/dashboard/composer/${item.id}`} className="hover:underline truncate">
                      {item.title || 'Untitled post'}
                    </Link>
                    <StatusChip label="Failed" tone="danger" />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {upcoming.length > 0 && (
            <section className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--qs-text)]">Next 7 days</h2>
                <Link
                  to="/dashboard/content?tab=calendar"
                  className="text-xs font-medium text-[var(--qs-accent)] hover:underline"
                >
                  View calendar
                </Link>
              </div>
              <ul className="space-y-2">
                {upcoming.map((item) => (
                  <li key={item.id} className="flex items-center justify-between text-sm">
                    <Link to={`/dashboard/composer/${item.id}`} className="hover:underline truncate">
                      {item.title || 'Untitled post'}
                    </Link>
                    <span className="text-xs text-[var(--qs-text-secondary)]">
                      {item.scheduledAt ? new Date(item.scheduledAt).toLocaleDateString() : 'Scheduled'}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
