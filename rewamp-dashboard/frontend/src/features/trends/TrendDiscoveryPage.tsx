import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  TrendingUp,
  RefreshCw,
  Bookmark,
  X,
  ExternalLink,
  Sparkles,
  Search,
  Database,
  Flame,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';

interface DiscoveredTrend {
  id: string;
  title: string;
  summary: string;
  classification: string;
  trendScore: number;
  confidenceScore: number;
  growthPercent: number | null;
  platforms: string[];
  recommendedFormat: string | null;
  suggestedHooks: string[];
  sourceUrls: string[];
  isSaved: boolean;
  updatedAt: string;
}

interface OverviewStats {
  totalCollected: number;
  totalTrends: number;
  emergingCount: number;
  rapidCount: number;
  lastResearchAt: string | null;
}

export function TrendDiscoveryPage() {
  const navigate = useNavigate();
  const [overview, setOverview] = useState<OverviewStats | null>(null);
  const [keywords, setKeywords] = useState<Array<{ id: string; keyword: string }>>([]);
  const [trends, setTrends] = useState<DiscoveredTrend[]>([]);
  const [classification, setClassification] = useState('ALL');
  const [savedOnly, setSavedOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTrends = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (classification !== 'ALL') params.set('classification', classification);
      if (savedOnly) params.set('savedOnly', 'true');
      if (search.trim()) params.set('search', search.trim());

      const data = await apiFetch<{
        overview: OverviewStats;
        keywords: Array<{ id: string; keyword: string }>;
        trends: DiscoveredTrend[];
      }>(`/trends?${params.toString()}`);

      setOverview(data.overview);
      setKeywords(data.keywords);
      setTrends(data.trends);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTrends();
  }, [classification, savedOnly]);

  const handleRunResearch = async () => {
    setRunning(true);
    setError(null);
    try {
      await apiFetch('/trends/run', { method: 'POST' });
      await loadTrends();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
    }
  };

  const handleToggleSave = async (t: DiscoveredTrend) => {
    await apiFetch(`/trends/${t.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isSaved: !t.isSaved }),
    });
    setTrends((prev) => prev.map((x) => (x.id === t.id ? { ...x, isSaved: !x.isSaved } : x)));
  };

  const handleDismiss = async (id: string) => {
    await apiFetch(`/trends/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isDismissed: true }),
    });
    setTrends((prev) => prev.filter((x) => x.id !== id));
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <TrendingUp className="h-6 w-6 text-indigo-600" />
            AI Trend Discovery Engine
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Automatically discovers and scores trends from your preferences, topics, and real YouTube data.
          </p>
        </div>
        <button
          onClick={() => void handleRunResearch()}
          disabled={running}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${running ? 'animate-spin' : ''}`} />
          {running ? 'Researching...' : 'Refresh Trends'}
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {overview && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard icon={Database} label="Collected Content" value={overview.totalCollected} sub="Normalized items" />
          <StatCard icon={TrendingUp} label="Discovered Trends" value={overview.totalTrends} sub="Scored & ranked" />
          <StatCard icon={Flame} label="Rapidly Growing" value={overview.rapidCount} sub={`${overview.emergingCount} emerging`} />
          <StatCard
            icon={Sparkles}
            label="Last Research"
            value={overview.lastResearchAt ? new Date(overview.lastResearchAt).toLocaleDateString() : 'Never'}
            sub="Auto-runs every 6h"
          />
        </div>
      )}

      {keywords.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500">Active AI Keywords:</span>
          {keywords.map((k) => (
            <span
              key={k.id}
              className="px-2.5 py-1 text-xs rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-900"
            >
              {k.keyword}
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void loadTrends()}
            placeholder="Filter discovered trends..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          />
        </div>
        <select
          value={classification}
          onChange={(e) => setClassification(e.target.value)}
          className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
        >
          <option value="ALL">All Classifications</option>
          <option value="Rapidly Growing">Rapidly Growing</option>
          <option value="Trending">Trending</option>
          <option value="Emerging">Emerging</option>
          <option value="Stable">Stable</option>
        </select>
        <button
          onClick={() => setSavedOnly(!savedOnly)}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm rounded-lg border ${
            savedOnly
              ? 'bg-indigo-50 border-indigo-300 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          }`}
        >
          <Bookmark className="h-4 w-4" />
          Saved Only
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-48 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
      ) : trends.length === 0 ? (
        <div className="p-12 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-center">
          <Sparkles className="h-9 w-9 text-indigo-500 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">No trends discovered yet</h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto mt-1 mb-4">
            Click <strong>Refresh Trends</strong> to run the AI research pipeline using your onboarding preferences and YouTube Data API v3.
          </p>
          <button
            onClick={() => void handleRunResearch()}
            disabled={running}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
          >
            <RefreshCw className="h-4 w-4" />
            Run First Research
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {trends.map((t) => (
            <div
              key={t.id}
              className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-block px-2 py-0.5 text-[11px] font-medium rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 mb-1.5">
                      {t.classification}
                    </span>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white capitalize">
                      {t.title}
                    </h3>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-lg font-bold text-indigo-600">{t.trendScore}/100</div>
                    <div className="text-[11px] text-slate-500">Conf: {t.confidenceScore}%</div>
                  </div>
                </div>

                <p className="text-sm text-slate-600 dark:text-slate-300">{t.summary}</p>

                {t.suggestedHooks.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-xs space-y-1">
                    <div className="font-medium text-slate-700 dark:text-slate-300">Suggested Hooks:</div>
                    {t.suggestedHooks.map((h, i) => (
                      <div key={i} className="text-slate-600 dark:text-slate-400">• {h}</div>
                    ))}
                  </div>
                )}

                {t.sourceUrls.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {t.sourceUrls.map((url, idx) => (
                      <a
                        key={idx}
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline"
                      >
                        Source {idx + 1} <ExternalLink className="h-3 w-3" />
                      </a>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                <span className="text-slate-500">
                  {t.platforms.join(', ')} · {t.recommendedFormat || 'Video'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={async () => {
                      await apiFetch('/studio/generate', {
                        method: 'POST',
                        body: JSON.stringify({ trendId: t.id, platform: 'YOUTUBE' }),
                      });
                      navigate('/dashboard/studio');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Generate Content
                  </button>
                  <button
                    onClick={() => void handleToggleSave(t)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border ${
                      t.isSaved
                        ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600'
                    }`}
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                    {t.isSaved ? 'Saved' : 'Save'}
                  </button>
                  <button
                    onClick={() => void handleDismiss(t.id)}
                    className="p-1 rounded-lg text-slate-400 hover:text-rose-600"
                    title="Dismiss trend"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: React.ElementType;
  label: string;
  value: number | string;
  sub: string;
}) {
  return (
    <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
        <Icon className="h-4 w-4 text-indigo-600" />
      </div>
      <div className="text-2xl font-semibold text-slate-900 dark:text-white">{value}</div>
      <div className="text-xs text-slate-500 mt-1">{sub}</div>
    </div>
  );
}
