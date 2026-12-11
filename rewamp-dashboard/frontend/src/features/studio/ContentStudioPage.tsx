import React, { useEffect, useState } from 'react';
import { Sparkles, Download, Save, CheckCircle2, Palette, FileText } from 'lucide-react';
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
  status: string;
  createdAt: string;
}

export function ContentStudioPage() {
  const [packages, setPackages] = useState<ContentPackage[]>([]);
  const [selected, setSelected] = useState<ContentPackage | null>(null);
  const [topic, setTopic] = useState('');
  const [platform, setPlatform] = useState('YOUTUBE');
  const [format, setFormat] = useState('Short Video');
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [brandName, setBrandName] = useState('My Brand');
  const [primaryColor, setPrimaryColor] = useState('#4f46e5');
  const [showBrandKit, setShowBrandKit] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const loadData = async () => {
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
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) return;
    setGenerating(true);
    try {
      const res = await apiFetch<{ package: ContentPackage }>('/studio/generate', {
        method: 'POST',
        body: JSON.stringify({ topic: topic.trim(), platform, format }),
      });
      setTopic('');
      setPackages((prev) => [res.package, ...prev]);
      setSelected(res.package);
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async (status?: string) => {
    if (!selected) return;
    setSaving(true);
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
    } finally {
      setSaving(false);
    }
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

      <form onSubmit={handleGenerate} className="flex flex-wrap gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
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

              {selected.thumbnailSvg && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500">Generated Branded Thumbnail</span>
                    <a
                      href={`/api/studio/packages/${selected.id}/thumbnail.svg`}
                      className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline"
                    >
                      <Download className="h-3.5 w-3.5" /> Download SVG
                    </a>
                  </div>
                  <div
                    className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 max-w-lg [&>svg]:w-full [&>svg]:h-auto"
                    dangerouslySetInnerHTML={{ __html: selected.thumbnailSvg }}
                  />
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
