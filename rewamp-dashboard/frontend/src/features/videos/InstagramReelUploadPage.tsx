import React, { useCallback, useEffect, useState } from 'react';
import {
  Clapperboard,
  Upload,
  CheckCircle2,
  AlertCircle,
  Loader2,
  CalendarClock,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';

interface ScheduledReelJob {
  id: string;
  cloudinaryUrl: string;
  caption?: string;
  scheduledAt: string;
  status: 'SCHEDULED' | 'PUBLISHING' | 'PUBLISHED' | 'FAILED';
  creationId?: string;
  mediaId?: string;
  error?: string;
  createdAt: string;
  publishedAt?: string;
}

export function InstagramReelUploadPage() {
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    scheduled?: boolean;
    cloudinaryUrl: string;
    creationId?: string;
    mediaId?: string;
    job?: ScheduledReelJob;
  } | null>(null);
  const [scheduledJobs, setScheduledJobs] = useState<ScheduledReelJob[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(false);

  const loadScheduledJobs = useCallback(async () => {
    setLoadingJobs(true);
    try {
      const data = await apiFetch<{ jobs: ScheduledReelJob[] }>('/instagram/scheduled-reels');
      setScheduledJobs(data.jobs || []);
    } catch {
      // ignore initial load errors
    } finally {
      setLoadingJobs(false);
    }
  }, []);

  useEffect(() => {
    void loadScheduledJobs();
  }, [loadScheduledJobs]);

  useEffect(() => {
    const hasPending = scheduledJobs.some(
      (j) => j.status === 'SCHEDULED' || j.status === 'PUBLISHING'
    );
    if (!hasPending) return;
    const timer = setInterval(() => {
      void loadScheduledJobs();
    }, 15000);
    return () => clearInterval(timer);
  }, [scheduledJobs, loadScheduledJobs]);

  const fileToDataUri = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed to read video file'));
      reader.readAsDataURL(file);
    });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);

    if (!videoFile && !videoUrl.trim()) {
      setError('Please select a video file or paste a public video URL.');
      return;
    }

    if (scheduledAt && new Date(scheduledAt).getTime() <= Date.now()) {
      setError('Scheduled date & time must be in the future (or clear it to publish now).');
      return;
    }

    setUploading(true);
    try {
      const videoDataUri = videoFile ? await fileToDataUri(videoFile) : undefined;
      const isoScheduledAt = scheduledAt ? new Date(scheduledAt).toISOString() : undefined;
      const data = await apiFetch<{
        scheduled?: boolean;
        cloudinaryUrl: string;
        creationId?: string;
        mediaId?: string;
        job?: ScheduledReelJob;
      }>('/instagram/upload-reel', {
        method: 'POST',
        body: JSON.stringify({
          videoUrl: videoUrl.trim() || undefined,
          videoDataUri,
          caption: caption.trim() || undefined,
          scheduledAt: isoScheduledAt,
        }),
      });
      setResult(data);
      if (data.scheduled) {
        setScheduledAt('');
        void loadScheduledJobs();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const handleCancelJob = async (id: string) => {
    try {
      await apiFetch(`/instagram/scheduled-reels/${id}`, { method: 'DELETE' });
      void loadScheduledJobs();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-white flex items-center gap-2">
          <Clapperboard className="h-6 w-6 text-pink-600" />
          Instagram Reel Upload &amp; Scheduler (Cloudinary)
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Upload a Reel video to Cloudinary and publish immediately or schedule it for a specific date and time.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5"
      >
        <div className="space-y-2">
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
            Select Video File (MP4 / MOV)
          </label>
          <input
            type="file"
            accept="video/mp4,video/quicktime,video/*"
            onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
            className="block w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-pink-50 file:text-pink-700 hover:file:bg-pink-100 dark:file:bg-pink-950/40 dark:file:text-pink-300"
          />
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
            Or Paste Public Video URL (Optional)
          </label>
          <input
            type="url"
            value={videoUrl}
            onChange={(e) => setVideoUrl(e.target.value)}
            placeholder="https://res.cloudinary.com/.../video/upload/..."
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          />
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
            Caption &amp; Hashtags
          </label>
          <textarea
            rows={4}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Write your Reel caption and #hashtags..."
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          />
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-pink-600" />
            Schedule Date &amp; Time (Optional — leave blank to publish now)
          </label>
          <div className="flex items-center gap-2">
            <input
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            {scheduledAt && (
              <button
                type="button"
                onClick={() => setScheduledAt('')}
                className="text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 underline"
              >
                Clear (Publish Now)
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-900 text-sm text-red-700 dark:text-red-300 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div className="p-4 rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-300 space-y-1">
            <div className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                {result.scheduled
                  ? `Reel uploaded to Cloudinary & scheduled for ${new Date(
                      result.job?.scheduledAt || ''
                    ).toLocaleString()}!`
                  : 'Reel published to Instagram!'}
              </span>
            </div>
            {result.mediaId && <p className="text-xs">Media ID: {result.mediaId}</p>}
            <p className="text-xs truncate">Cloudinary URL: {result.cloudinaryUrl}</p>
          </div>
        )}

        <button
          type="submit"
          disabled={uploading}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-pink-600 hover:bg-pink-700 disabled:opacity-50 text-white"
        >
          {uploading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : scheduledAt ? (
            <CalendarClock className="h-4 w-4" />
          ) : (
            <Upload className="h-4 w-4" />
          )}
          {uploading
            ? scheduledAt
              ? 'Uploading & Scheduling...'
              : 'Uploading & Publishing...'
            : scheduledAt
              ? 'Upload & Schedule Reel'
              : 'Upload & Publish Reel Now'}
        </button>
      </form>

      <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-pink-600" />
            Scheduled Reels Queue
          </h2>
          <button
            type="button"
            onClick={() => void loadScheduledJobs()}
            disabled={loadingJobs}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-pink-600"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingJobs ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {scheduledJobs.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No scheduled Reels yet. Pick a future date &amp; time above to schedule one.
          </p>
        ) : (
          <div className="space-y-3">
            {scheduledJobs.map((job) => (
              <div
                key={job.id}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                        job.status === 'PUBLISHED'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : job.status === 'FAILED'
                            ? 'bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300'
                            : job.status === 'PUBLISHING'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                              : 'bg-pink-100 text-pink-800 dark:bg-pink-950/50 dark:text-pink-300'
                      }`}
                    >
                      {job.status}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Scheduled: {new Date(job.scheduledAt).toLocaleString()}
                    </span>
                  </div>
                  {job.caption && (
                    <p className="text-sm text-slate-800 dark:text-slate-200 truncate">
                      {job.caption}
                    </p>
                  )}
                  <p className="text-xs text-slate-400 truncate">{job.cloudinaryUrl}</p>
                  {job.mediaId && (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400">
                      Published Media ID: {job.mediaId}
                    </p>
                  )}
                  {job.error && (
                    <p className="text-xs text-red-600 dark:text-red-400">{job.error}</p>
                  )}
                </div>
                {job.status === 'SCHEDULED' && (
                  <button
                    type="button"
                    onClick={() => void handleCancelJob(job.id)}
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                    title="Cancel scheduled Reel"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
