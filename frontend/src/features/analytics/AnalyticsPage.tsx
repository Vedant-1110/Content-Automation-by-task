import { useEffect, useState } from 'react';
import { BarChart3, RefreshCw, Clock, Sparkles, CheckCircle2, Plus, Zap } from 'lucide-react';
import { apiFetch } from '../../lib/api';

interface BaselineData {
  totalVideos: number;
  medianViews: number;
  totalLikes: number;
  totalComments: number;
  dataQuality: string;
}

interface HeatmapCell {
  day: number;
  hour: number;
  avgViews: number;
  n: number;
}

interface SnapshotItem {
  videoId: string;
  title: string;
  publishedAt: string | null;
  views: number;
  likes: number;
  comments: number;
  status: 'settled' | 'unsettled';
}

interface InsightRuleItem {
  id: string;
  name: string;
  metricKey: string;
  comparison: string;
  threshold: number;
  decisionTemplate: string;
  severity: string;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function AnalyticsPage() {
  const [baseline, setBaseline] = useState<BaselineData | null>(null);
  const [cells, setCells] = useState<HeatmapCell[]>([]);
  const [snapshots, setSnapshots] = useState<SnapshotItem[]>([]);
  const [rules, setRules] = useState<InsightRuleItem[]>([]);
  const [newRule, setNewRule] = useState({ name: '', metricKey: 'medianViews', comparison: 'gt', threshold: 500, decisionTemplate: '' });
  const [syncing, setSyncing] = useState(false);

  const loadAll = async () => {
    const [b, h, s, r] = await Promise.all([
      apiFetch<BaselineData>('/analytics/baseline'),
      apiFetch<{ cells: HeatmapCell[] }>('/analytics/heatmap'),
      apiFetch<{ snapshots: SnapshotItem[] }>('/analytics/snapshots'),
      apiFetch<{ rules: InsightRuleItem[] }>('/analytics/rules'),
    ]);
    setBaseline(b);
    setCells(h.cells);
    setSnapshots(s.snapshots);
    setRules(r.rules);
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleDailySync = async () => {
    setSyncing(true);
    try {
      await apiFetch('/analytics/sync-daily', { method: 'POST' });
      await loadAll();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-indigo-600" />
            Analytics &amp; Insights
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Baseline report, best-time-to-post heatmap, and settled post snapshots (A-01 to A-06).
          </p>
        </div>
        <button
          onClick={() => void handleDailySync()}
          disabled={syncing}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Running Daily Sync...' : 'Run Daily Sync'}
        </button>
      </div>

      {baseline && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card label="Median Views" value={baseline.medianViews.toLocaleString()} sub={baseline.dataQuality} />
          <Card label="Synced Videos" value={baseline.totalVideos.toLocaleString()} sub="In PostgreSQL" />
          <Card label="Total Likes" value={baseline.totalLikes.toLocaleString()} sub="Across all videos" />
          <Card label="Total Comments" value={baseline.totalComments.toLocaleString()} sub="Public engagement" />
        </div>
      )}

      {/* Best Time to Post Heatmap Summary */}
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2 mb-3">
          <Clock className="h-4 w-4 text-indigo-600" />
          Best-Time-to-Post Slots
        </h2>
        {cells.length === 0 ? (
          <p className="text-sm text-slate-500">No published videos with timestamps yet.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
            {cells
              .slice()
              .sort((a, b) => b.avgViews - a.avgViews)
              .slice(0, 12)
              .map((c, idx) => (
                <div key={idx} className="p-3 rounded-lg bg-indigo-50/60 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900">
                  <div className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                    {DAYS[c.day]} · {String(c.hour).padStart(2, '0')}:00
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                    {c.avgViews.toLocaleString()} views
                  </div>
                  <div className="text-[11px] text-slate-500">n = {c.n} post(s)</div>
                </div>
              ))}
          </div>
        )}
      </div>

      {/* Editable Insight Rules Engine (A-05) */}
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
          <Zap className="h-4 w-4 text-indigo-600" />
          Insight Rules Engine (A-05)
        </h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newRule.name.trim() || !newRule.decisionTemplate.trim()) return;
            await apiFetch('/analytics/rules', {
              method: 'POST',
              body: JSON.stringify(newRule),
            });
            setNewRule({ name: '', metricKey: 'medianViews', comparison: 'gt', threshold: 500, decisionTemplate: '' });
            await loadAll();
          }}
          className="grid grid-cols-1 md:grid-cols-6 gap-2"
        >
          <input
            type="text"
            required
            placeholder="Rule name"
            value={newRule.name}
            onChange={(e) => setNewRule({ ...newRule, name: e.target.value })}
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          />
          <select
            value={newRule.metricKey}
            onChange={(e) => setNewRule({ ...newRule, metricKey: e.target.value })}
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="medianViews">Median Views</option>
            <option value="totalLikes">Total Likes</option>
          </select>
          <select
            value={newRule.comparison}
            onChange={(e) => setNewRule({ ...newRule, comparison: e.target.value })}
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="gt">&gt; Greater than</option>
            <option value="lt">&lt; Less than</option>
          </select>
          <input
            type="number"
            required
            value={newRule.threshold}
            onChange={(e) => setNewRule({ ...newRule, threshold: Number(e.target.value) })}
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          />
          <input
            type="text"
            required
            placeholder="Decision / advice text"
            value={newRule.decisionTemplate}
            onChange={(e) => setNewRule({ ...newRule, decisionTemplate: e.target.value })}
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> Add Rule
          </button>
        </form>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {rules.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">No insight rules yet. Add one above.</p>
          ) : (
            rules.map((r) => (
              <div key={r.id} className="py-2.5 flex items-center justify-between text-sm">
                <div>
                  <span className="font-medium text-slate-900 dark:text-white">{r.name}</span>
                  <span className="ml-2 text-xs text-slate-500">
                    IF {r.metricKey} {r.comparison === 'gt' ? '>' : '<'} {r.threshold} → {r.decisionTemplate}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* After-Post Snapshots */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-indigo-600" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">After-Post Tracker</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3">Video</th>
                <th className="px-5 py-3">Views</th>
                <th className="px-5 py-3">Likes</th>
                <th className="px-5 py-3">Comments</th>
                <th className="px-5 py-3">Settle Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {snapshots.map((s) => (
                <tr key={s.videoId}>
                  <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">{s.title}</td>
                  <td className="px-5 py-3">{s.views.toLocaleString()}</td>
                  <td className="px-5 py-3">{s.likes.toLocaleString()}</td>
                  <td className="px-5 py-3">{s.comments.toLocaleString()}</td>
                  <td className="px-5 py-3">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full font-medium ${s.status === 'settled' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                      <CheckCircle2 className="h-3 w-3" />
                      {s.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Card({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</div>
      <div className="text-2xl font-semibold text-slate-900 dark:text-white mt-1">{value}</div>
      <div className="text-xs text-slate-500 mt-1">{sub}</div>
    </div>
  );
}
