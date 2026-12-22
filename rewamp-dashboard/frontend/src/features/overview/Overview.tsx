import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Users, Video, MessageSquare, Link2, ArrowRight, ThumbsUp, PlaySquare, ImageOff } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useDashboard } from '../../providers/dashboard';

interface OverviewResponse {
  summary: {
    connectedAccounts: number;
    totalSubscribers: number;
    totalViews: number;
    totalLikes: number;
    totalVideos: number;
    unreadInboxCount: number;
    totalInboxCount: number;
  };
  recentVideos: Array<{
    id: string;
    title: string;
    thumbnailUrl: string | null;
    viewCount: string;
    likeCount: number;
    commentCount: number;
    publishedAt: string | null;
    url: string | null;
  }>;
}

export default function Overview() {
  const { session, selectedAccountId } = useDashboard();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const qs = selectedAccountId && selectedAccountId !== 'all' ? `?accountId=${selectedAccountId}` : '';
    apiFetch<OverviewResponse>(`/workspace/analytics/overview${qs}`)
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [selectedAccountId]);

  const userName = session.status === 'authenticated' ? session.user.name : 'Creator';

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
            Welcome, {userName}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Real-time overview of your connected channels, synced videos, and Smart Inbox.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/dashboard/accounts"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <Link2 className="h-4 w-4" />
            Accounts
          </Link>
          <Link
            to="/dashboard/automation"
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            + Create Content
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              icon={Users}
              label="Total Subscribers"
              value={(data?.summary.totalSubscribers ?? 0).toLocaleString()}
              sub={`${data?.summary.connectedAccounts ?? 0} connected account(s)`}
            />
            <MetricCard
              icon={Eye}
              label="Total Video Views"
              value={(data?.summary.totalViews ?? 0).toLocaleString()}
              sub={`Across ${data?.summary.totalVideos ?? 0} synced videos`}
            />
            <MetricCard
              icon={ThumbsUp}
              label="Total Likes"
              value={(data?.summary.totalLikes ?? 0).toLocaleString()}
              sub="From collected public metrics"
            />
            <MetricCard
              icon={MessageSquare}
              label="Smart Inbox"
              value={(data?.summary.unreadInboxCount ?? 0).toLocaleString()}
              sub={`${data?.summary.totalInboxCount ?? 0} total comment threads`}
            />
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Video className="h-4 w-4 text-indigo-600" />
                Recent Synced Videos
              </h2>
              <Link to="/dashboard/inbox" className="text-xs font-medium text-indigo-600 hover:underline inline-flex items-center gap-1">
                Open Smart Inbox <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {!data || data.recentVideos.length === 0 ? (
              <div className="p-10 text-center">
                <PlaySquare className="h-9 w-9 text-slate-400 mx-auto mb-2" />
                <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
                  No videos synced yet. Connect a YouTube channel to populate your workspace.
                </p>
                <Link
                  to="/dashboard/accounts"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
                >
                  Connect YouTube Channel
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.recentVideos.slice(0, 8).map((v) => (
                  <div key={v.id} className="p-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <VideoThumbnail src={v.thumbnailUrl} alt={v.title} />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-white truncate">{v.title}</div>
                        <div className="text-xs text-slate-500">
                          {Number(v.viewCount).toLocaleString()} views · {v.likeCount.toLocaleString()} likes · {v.commentCount.toLocaleString()} comments
                        </div>
                      </div>
                    </div>
                    {v.url && (
                      <a
                        href={v.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-medium text-indigo-600 hover:underline shrink-0"
                      >
                        Watch
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function VideoThumbnail({ src, alt }: { src: string | null; alt: string }) {
  const [failed, setFailed] = useState(!src);

  return (
    <div className="h-12 w-20 rounded-lg overflow-hidden shrink-0 bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
      {!failed && src ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <ImageOff className="h-5 w-5 text-slate-400 dark:text-slate-500" aria-label="Thumbnail unavailable" />
      )}
    </div>
  );
}

function MetricCard({ icon: Icon, label, value, sub }: { icon: React.ElementType; label: string; value: string; sub: string }) {
  return (
    <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
        <Icon className="h-4 w-4 text-indigo-600" />
      </div>
      <div className="text-2xl font-semibold text-slate-900 dark:text-white">{value}</div>
      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">{sub}</div>
    </div>
  );
}
