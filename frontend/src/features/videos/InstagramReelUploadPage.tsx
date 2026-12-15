import React, { useState } from 'react';
import { Clapperboard, Upload, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';

export function InstagramReelUploadPage() {
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    cloudinaryUrl: string;
    creationId: string;
    mediaId: string;
  } | null>(null);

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

    setUploading(true);
    try {
      const videoDataUri = videoFile ? await fileToDataUri(videoFile) : undefined;
      const data = await apiFetch<{
        cloudinaryUrl: string;
        creationId: string;
        mediaId: string;
      }>('/instagram/upload-reel', {
        method: 'POST',
        body: JSON.stringify({
          videoUrl: videoUrl.trim() || undefined,
          videoDataUri,
          caption: caption.trim() || undefined,
        }),
      });
      setResult(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-white flex items-center gap-2">
          <Clapperboard className="h-6 w-6 text-pink-600" />
          Instagram Reel Upload (Cloudinary)
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Upload a Reel video to Cloudinary and publish it directly to your Instagram Business/Creator account.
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
              <span>Reel published to Instagram!</span>
            </div>
            <p className="text-xs">Media ID: {result.mediaId}</p>
            <p className="text-xs truncate">Cloudinary URL: {result.cloudinaryUrl}</p>
          </div>
        )}

        <button
          type="submit"
          disabled={uploading}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-pink-600 hover:bg-pink-700 disabled:opacity-50 text-white"
        >
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          {uploading ? 'Uploading & Publishing...' : 'Upload & Publish Reel'}
        </button>
      </form>
    </div>
  );
}
