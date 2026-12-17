import React, { useEffect, useState } from 'react';
import { ThumbnailGeneratorPanel } from './ThumbnailGeneratorPanel';
import { useSearchParams } from 'react-router-dom';
import { Sparkles, Download, Save, CheckCircle2, Palette, FileText, RefreshCw } from 'lucide-react';
import { apiFetch } from '../../lib/api';

interface ContentPackage {
  id: string;
  title: string;
  platform: string;
  format: string;
  scriptText: string;
  captionText: string;
  hashtags: string[];
  seoKeywords: string[];
  hooks: string[];
  thumbnailSvg: string | null;
  subtitlesSrt: string | null;
  carouselSlidesJson: Array<{ slide: number; title: string; body: string }> | null;
  strategyJson?: {
    thumbnailUrl?: string;
    thumbnailPrompt?: string;
    usedAiBackground?: boolean;
    userDescription?: string;
    aiUsed?: boolean;
    aiNote?: string;
  } | null;
  status: string;
  createdAt: string;
}

export function ContentStudioPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [packages, setPackages] = useState<ContentPackage[]>([]);
  const [selected, setSelected] = useState<ContentPackage | null>(null);
  const [topic, setTopic] = useState('');
  const [description, setDescription] = useState('');
  const [platform, setPlatform] = useState('YOUTUBE');
  const [format, setFormat] = useState('Short Video');
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [brandName, setBrandName] = useState('My Brand');
  const [primaryColor, setPrimaryColor] = useState('#4f46e5');
  const [showBrandKit, setShowBrandKit] = useState(false);
  const [thumbnailPrompt, setThumbnailPrompt] = useState('');
  const [generatingThumb, setGeneratingThumb] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [youtubeAccounts, setYoutubeAccounts] = useState<Array<{ id: string; name: string; connectionType: string }>>([]);
  const [youtubeAccountId, setYoutubeAccountId] = useState('');
  const [publishFile, setPublishFile] = useState<File | null>(null);
  const [publishApproved, setPublishApproved] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const loadData = async () => {
    try {
      const [pkgRes, kitRes] = await Promise.all([
        apiFetch<{ packages: ContentPackage[] }>('/studio/packages'),
        apiFetch<{ brandKit: { brandName: string; primaryColor: string } | null }>('/studio/brand-kit'),
      ]);
      setPackages(pkgRes.packages);
      if (pkgRes.packages.length > 0 && !selected) {
        setSelected(pkgRes.packages[0]);
      }
      if (kitRes.brandKit) {
        setBrandName(kitRes.brandKit.brandName);
        setPrimaryColor(kitRes.brandKit.primaryColor);
      }
      const accountRes = await apiFetch<{ accounts: Array<{ id: string; name: string; platform: string; connectionType: string }> }>('/accounts');
      const youtube = accountRes.accounts.filter((account) => account.platform === 'YOUTUBE' && account.connectionType === 'OAUTH_AUTHORIZED');
      setYoutubeAccounts(youtube);
      if (youtube[0]) setYoutubeAccountId((current) => current || youtube[0].id);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  useEffect(() => {
    const referenceTopic = searchParams.get('topic');
    const referenceUrl = searchParams.get('reference');
    if (referenceTopic) {
      setTopic(referenceTopic);
      setPlatform('YOUTUBE');
      setDescription(referenceUrl ? `Create an original video inspired by public metadata from this reference: ${referenceUrl}. Do not copy its transcript or script.` : 'Create an original video inspired by the selected reference; do not copy it.');
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    setThumbnailPrompt(selected?.strategyJson?.thumbnailPrompt || '');
  }, [selected?.id]);

  const handleGenerateThumbnail = async () => {
    if (!selected) return;
    setGeneratingThumb(true);
    setError(null);
    try {
      const res = await apiFetch<{
        package: ContentPackage;
        thumbnailUrl: string;
        usedAiBackground: boolean;
        aiError?: string;
      }>(`/studio/packages/${selected.id}/thumbnail`, {
        method: 'POST',
        body: JSON.stringify({
          prompt: thumbnailPrompt.trim(),
          title: selected.title,
        }),
      });
      setSelected(res.package);
      setPackages((prev) => prev.map((p) => (p.id === res.package.id ? res.package : p)));
      setToast(
        res.usedAiBackground
          ? 'Generated Cloudflare FLUX.1 schnell AI background + FFmpeg PNG thumbnail!'
          : res.aiError
            ? `FFmpeg thumbnail generated with solid background (${res.aiError})`
            : 'Generated FFmpeg PNG thumbnail (solid background fallback used).'
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGeneratingThumb(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await apiFetch<{
        package: ContentPackage;
        aiUsed?: boolean;
        aiNote?: string;
      }>('/studio/generate', {
        method: 'POST',
        body: JSON.stringify({
          topic: topic.trim(),
          description: description.trim() || undefined,
          platform,
          format,
        }),
      });
      setTopic('');
      setDescription('');
      setPackages((prev) => [res.package, ...prev]);
      setSelected(res.package);
      if (res.aiNote) {
        setToast(res.aiNote);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async (status?: string) => {
    if (!selected) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ package: ContentPackage }>(`/studio/packages/${selected.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: selected.title,
          scriptText: selected.scriptText,
          captionText: selected.captionText,
          ...(status ? { status } : {}),
        }),
      });
      setSelected(res.package);
      setPackages((prev) => prev.map((p) => (p.id === res.package.id ? res.package : p)));
      setToast(status === 'PENDING_APPROVAL' ? 'Sent for approval!' : 'Draft saved.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handlePublishYouTube = async () => {
    if (!selected || !publishFile || !youtubeAccountId || !publishApproved) return;
    setPublishing(true); setError(null);
    try {
      const videoDataUri = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onerror = () => reject(new Error('Could not read the video file.')); reader.onload = () => resolve(String(reader.result)); reader.readAsDataURL(publishFile); });
      const response = await apiFetch<{ result: { url: string; videoId: string } }>('/youtube/publish', { method: 'POST', body: JSON.stringify({ packageId: selected.id, socialAccountId: youtubeAccountId, approved: true, videoDataUri, title: selected.title, description: selected.captionText, tags: selected.seoKeywords, privacyStatus: 'private', madeForKids: false, notifySubscribers: true }) });
      setToast(`Uploaded to YouTube: ${response.result.url}`); setPublishFile(null); setPublishApproved(false);
    } catch (err) { setError((err as Error).message); } finally { setPublishing(false); }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-indigo-600" />
            AI Content Studio
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Generate complete editable scripts, captions, branded SVG thumbnails, carousels, and SRT subtitles.
          </p>
        </div>
        <button
          onClick={() => setShowBrandKit(!showBrandKit)}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
        >
          <Palette className="h-4 w-4 text-indigo-600" />
          Brand Kit
        </button>
      </div>

      {toast && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
          <span>{toast}</span>
          <button onClick={() => setToast(null)} className="text-xs underline">Dismiss</button>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300 flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-xs underline">Dismiss</button>
        </div>
      )}

      {showBrandKit && (
        <div className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/40 dark:bg-indigo-950/20 flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs font-medium mb-1">Brand Name</label>
            <input
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Primary Color</label>
            <input
              type="color"
              value={primaryColor}
              onChange={(e) => setPrimaryColor(e.target.value)}
              className="h-9 w-16 rounded border border-slate-200"
            />
          </div>
          <button
            onClick={async () => {
              await apiFetch('/studio/brand-kit', {
                method: 'PUT',
                body: JSON.stringify({ brandName, primaryColor }),
              });
              setShowBrandKit(false);
            }}
            className="px-4 py-1.5 text-sm font-medium rounded-lg bg-indigo-600 text-white"
          >
            Save Brand Kit
          </button>
        </div>
      )}

      <form onSubmit={handleGenerate} className="space-y-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex flex-wrap gap-3">
          <input
            type="text"
            required
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Enter a topic or click Generate Content from Trend Discovery..."
            className="flex-1 min-w-[240px] px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          />
          <select
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="YOUTUBE">YouTube</option>
            <option value="INSTAGRAM">Instagram</option>
            <option value="LINKEDIN">LinkedIn</option>
            <option value="FACEBOOK">Facebook</option>
          </select>
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="Short Video">Short Video</option>
            <option value="Long Video">Long Video</option>
            <option value="Carousel">Carousel</option>
            <option value="Text Post">Text Post</option>
          </select>
          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {generating ? 'Generating...' : 'Generate Package'}
          </button>
        </div>
        <textarea
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Description / Context (optional): describe the angle, key points, or target message for Gemini to include in the script..."
          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
        />
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-2">
          <div className="text-xs font-semibold uppercase text-slate-500 px-1">Content Packages ({packages.length})</div>
          {packages.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-sm text-slate-500">
              No content packages yet. Generate one above or from Trend Discovery!
            </div>
          ) : (
            packages.map((p) => (
              <button
                key={p.id}
                onClick={() => setSelected(p)}
                className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                  selected?.id === p.id
                    ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">{p.title}</div>
                <div className="text-xs text-slate-500 mt-1 flex items-center justify-between">
                  <span>{p.platform} · {p.format}</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-medium">
                    {p.status}
                  </span>
                </div>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-8">
          {!selected ? (
            <div className="p-12 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-sm text-slate-500">
              <FileText className="h-8 w-8 mx-auto mb-2 text-slate-400" />
              Select a content package to edit, preview thumbnails, and export assets.
            </div>
          ) : (
            <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  value={selected.title}
                  onChange={(e) => setSelected({ ...selected, title: e.target.value })}
                  className="flex-1 text-lg font-semibold bg-transparent border-b border-transparent focus:border-indigo-500 focus:outline-none text-slate-900 dark:text-white"
                />
                {selected.strategyJson?.aiNote && (
                  <span
                    className={`px-2 py-0.5 text-[11px] rounded-full ${
                      selected.strategyJson.aiUsed
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                    }`}
                  >
                    {selected.strategyJson.aiNote}
                  </span>
                )}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => void handleSave()}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
                  >
                    <Save className="h-3.5 w-3.5" /> Save Draft
                  </button>
                  <button
                    onClick={() => void handleSave('PENDING_APPROVAL')}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Send for Approval
                  </button>
                </div>
              </div>

              {(selected.thumbnailSvg || selected.strategyJson?.thumbnailUrl) && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500">Generated Branded Thumbnail</span>
                    <div className="flex items-center gap-3">
                      <a
                        href={
                          selected.strategyJson?.thumbnailUrl ||
                          `/api/studio/packages/${selected.id}/thumbnail.png?download=1`
                        }
                        download={`thumbnail-${selected.id}.png`}
                        className="inline-flex items-center gap-1 text-xs text-emerald-600 hover:underline font-medium"
                      >
                        <Download className="h-3.5 w-3.5" /> Download PNG (FFmpeg)
                      </a>
                      <ThumbnailGeneratorPanel
                contentPackageId={selected.id}
                title={selected.title}
                scriptText={selected.scriptText}
              />

              {selected.thumbnailSvg && (
                        <a
                          href={`/api/studio/packages/${selected.id}/thumbnail.svg`}
                          className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline"
                        >
                          <Download className="h-3.5 w-3.5" /> Download SVG
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={thumbnailPrompt}
                      onChange={(e) => setThumbnailPrompt(e.target.value)}
                      placeholder="How should the thumbnail look? e.g. Runner at sunrise, dramatic lighting..."
                      className="flex-1 min-w-[220px] px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => void handleGenerateThumbnail()}
                      disabled={generatingThumb}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${generatingThumb ? 'animate-spin' : ''}`} />
                      {generatingThumb
                        ? 'Generating...'
                        : selected.strategyJson?.thumbnailUrl
                          ? 'Regenerate Thumbnail'
                          : 'Generate AI + FFmpeg Thumbnail'}
                    </button>
                  </div>

                  {selected.strategyJson?.thumbnailUrl ? (
                    <img
                      key={selected.strategyJson.thumbnailUrl}
                      src={selected.strategyJson.thumbnailUrl}
                      alt={selected.title}
                      className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 max-w-lg w-full h-auto"
                    />
                  ) : (
                    selected.thumbnailSvg && (
                      <div
                        className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 max-w-lg [&>svg]:w-full [&>svg]:h-auto"
                        dangerouslySetInnerHTML={{ __html: selected.thumbnailSvg }}
                      />
                    )
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Video / Post Script</label>
                <textarea
                  rows={6}
                  value={selected.scriptText}
                  onChange={(e) => setSelected({ ...selected, scriptText: e.target.value })}
                  className="w-full p-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>

              {selected.platform === 'YOUTUBE' && (
                <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-3">
                  <div><h3 className="text-sm font-semibold">YouTube Publishing Portal</h3><p className="text-xs text-slate-500 mt-1">Upload is sent only after explicit approval to an OAuth-authorized channel. Default visibility is private.</p></div>
                  <div className="grid sm:grid-cols-2 gap-3"><select value={youtubeAccountId} onChange={(e) => setYoutubeAccountId(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"><option value="">Select authorized YouTube channel</option>{youtubeAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select><input type="file" accept="video/*" onChange={(e) => setPublishFile(e.target.files?.[0] || null)} className="text-xs" /></div>
                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300"><input type="checkbox" checked={publishApproved} onChange={(e) => setPublishApproved(e.target.checked)} /> I approve this video upload to the selected YouTube channel.</label>
                  <button onClick={() => void handlePublishYouTube()} disabled={!publishFile || !youtubeAccountId || !publishApproved || publishing} className="px-3 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white disabled:opacity-50">{publishing ? 'Uploading to YouTube…' : 'Upload to YouTube'}</button>
                  {!youtubeAccounts.length && <p className="text-xs text-amber-700 dark:text-amber-300">Connect a Google OAuth YouTube account with the youtube.upload permission in Connected Accounts first.</p>}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Caption</label>
                <textarea
                  rows={3}
                  value={selected.captionText}
                  onChange={(e) => setSelected({ ...selected, captionText: e.target.value })}
                  className="w-full p-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>

              {selected.carouselSlidesJson && selected.carouselSlidesJson.length > 0 && (
                <div className="space-y-2">
                  <span className="text-xs font-medium text-slate-500">Carousel Slides</span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {selected.carouselSlidesJson.map((sl) => (
                      <div key={sl.slide} className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60">
                        <div className="text-[11px] font-semibold text-indigo-600">Slide {sl.slide}</div>
                        <div className="text-xs font-medium text-slate-900 dark:text-white mt-0.5">{sl.title}</div>
                        <div className="text-[11px] text-slate-500 mt-1">{sl.body}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <div className="flex flex-wrap gap-1.5">
                  {selected.hashtags.map((h, i) => (
                    <span key={i} className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                      {h}
                    </span>
                  ))}
                </div>
                {selected.subtitlesSrt && (
                  <a
                    href={`/api/studio/packages/${selected.id}/subtitles.srt`}
                    className="inline-flex items-center gap-1 text-indigo-600 hover:underline"
                  >
                    <Download className="h-3.5 w-3.5" /> Download Subtitles (.SRT)
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
