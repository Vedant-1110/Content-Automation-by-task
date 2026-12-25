import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Plus } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useDashboard } from '../../providers/dashboard';
import { Button, EmptyState, ErrorState, PageHeader, Skeleton } from '../../components/ui';

interface DraftSummary {
  id: string;
  title: string;
  status: string;
  updatedAt: string;
  scheduledAt?: string | null;
  scheduledFor?: string | null;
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
    apiFetch<{ history?: DraftSummary[]; drafts?: DraftSummary[]; items?: DraftSummary[] }>(
      '/automation/history?light=1'
    )
      .then((res) => setItems(res.history || res.items || res.drafts || []))
      .catch((err) => setError((err as Error).message || 'Could not load your recent activity.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadHome();
  }, []);

  const userName = session.status === 'authenticated' ? session.user.name || 'Creator' : 'Creator';
  const latestDraft = items.find((i) => (i.status || '').toUpperCase() === 'DRAFT');

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${userName}`}
        subtitle="Pick up where you left off or start something new."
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

      {error && <ErrorState message={error} onRetry={loadHome} />}

      <div className="space-y-4">
        {loading ? (
          <Skeleton className="h-32 w-full" />
        ) : !latestDraft ? (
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
        ) : (
          <section className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--qs-text-secondary)]">
                  Latest draft
                </p>
                <h2 className="mt-1 text-base font-semibold text-[var(--qs-text)] truncate">
                  {latestDraft.title || 'Untitled post'}
                </h2>
                <p className="text-xs text-[var(--qs-text-secondary)]">
                  Updated {new Date(latestDraft.updatedAt).toLocaleString()}
                </p>
              </div>
              <Button
                variant="primary"
                size="sm"
                icon={<ArrowRight className="h-4 w-4" />}
                onClick={() => navigate(`/dashboard/composer/${latestDraft.id}`)}
              >
                Continue draft
              </Button>
            </div>
          </section>
        )}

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
    </div>
  );
}
