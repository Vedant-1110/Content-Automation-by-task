import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, FileText, XCircle } from 'lucide-react';
import { apiFetch } from '../../lib/api';

interface DraftItem {
  id: string;
  title: string;
  body: string;
  platform: string;
  status: string;
  updatedAt: string;
}

export function ApproverDashboard() {
  const [drafts, setDrafts] = useState<DraftItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ drafts: DraftItem[] }>('/workspace/studio/drafts')
      .then((d) => setDrafts(d.drafts))
      .catch((err) => setError((err as Error).message || 'Failed to load approval queue'))
      .finally(() => setLoading(false));
  }, []);

  const handleDecision = async (id: string, decision: 'approve' | 'reject') => {
    setActingId(id);
    setError(null);
    try {
      await apiFetch(`/workspace/studio/drafts/${encodeURIComponent(id)}/decision`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      setDrafts((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError((err as Error).message || `Failed to ${decision} draft`);
    } finally {
      setActingId(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-white flex items-center gap-2">
          <CheckCircle2 className="h-6 w-6 text-emerald-600" />
          Content Approval Queue
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Review and approve scheduled posts, scripts, and AI-drafted replies before publishing.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
      ) : drafts.length === 0 ? (
        <div className="p-10 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-center">
          <Clock className="h-8 w-8 text-slate-400 mx-auto mb-2" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">No items awaiting approval</h3>
          <p className="text-xs text-slate-500 mt-1">
            When strategists submit content drafts or AI replies for review, they will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {drafts.map((d) => (
            <div key={d.id} className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <FileText className="h-4 w-4 text-indigo-600" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">{d.title}</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{d.platform}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{d.body}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={actingId === d.id}
                  onClick={() => void handleDecision(d.id, 'approve')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                </button>
                <button
                  type="button"
                  disabled={actingId === d.id}
                  onClick={() => void handleDecision(d.id, 'reject')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                >
                  <XCircle className="h-3.5 w-3.5" /> Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
