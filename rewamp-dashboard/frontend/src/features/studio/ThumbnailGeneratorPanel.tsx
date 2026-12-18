import { useEffect, useState } from 'react';
import { Sparkles, Download, Save, Sliders, Image as ImageIcon } from 'lucide-react';
import { apiFetch } from '../../lib/api';

interface EditConfig {
  textX: number;
  textY: number;
  fontSize: number;
  textColor: string;
  shadow: boolean;
  brightness: number;
  contrast: number;
  saturate: number;
}

interface ThumbnailAsset {
  id: string;
  title: string;
  headline: string;
  prompt: string;
  provider: string;
  model: string;
  style: string;
  width: number;
  height: number;
  aspectRatio: string;
  imageUrl: string;
  editConfigJson: EditConfig | null;
}

const DEFAULT_EDIT: EditConfig = {
  textX: 8,
  textY: 42,
  fontSize: 48,
  textColor: '#ffffff',
  shadow: true,
  brightness: 100,
  contrast: 105,
  saturate: 105,
};

export function ThumbnailGeneratorPanel({
  contentPackageId,
  title,
  scriptText,
}: {
  contentPackageId?: string;
  title: string;
  scriptText?: string;
}) {
  const [assets, setAssets] = useState<ThumbnailAsset[]>([]);
  const [active, setActive] = useState<ThumbnailAsset | null>(null);
  const [edit, setEdit] = useState<EditConfig>(DEFAULT_EDIT);
  const [headline, setHeadline] = useState('');
  const [style, setStyle] = useState('Automatic');
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [variations, setVariations] = useState(2);
  const [customPrompt, setCustomPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ thumbnails: ThumbnailAsset[] }>('/thumbnails')
      .then((res) => {
        setAssets(res.thumbnails);
        if (res.thumbnails.length > 0) {
          const first = res.thumbnails[0];
          setActive(first);
          setHeadline(first.headline);
          setEdit(first.editConfigJson || DEFAULT_EDIT);
        }
      })
      .catch(() => {});
  }, []);

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    try {
      const res = await apiFetch<{ thumbnails: ThumbnailAsset[] }>('/thumbnails/generate', {
        method: 'POST',
        body: JSON.stringify({
          title,
          scriptText,
          style,
          aspectRatio,
          variations,
          customPrompt: customPrompt.trim() || undefined,
          contentPackageId,
        }),
      });
      setAssets((prev) => [...res.thumbnails, ...prev]);
      if (res.thumbnails[0]) {
        setActive(res.thumbnails[0]);
        setHeadline(res.thumbnails[0].headline);
        setEdit(res.thumbnails[0].editConfigJson || DEFAULT_EDIT);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveEdits = async () => {
    if (!active) return;
    const res = await apiFetch<{ thumbnail: ThumbnailAsset }>(`/thumbnails/${active.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ headline, editConfigJson: edit }),
    });
    setActive(res.thumbnail);
    setAssets((prev) => prev.map((a) => (a.id === res.thumbnail.id ? res.thumbnail : a)));
  };

  const handleExportPng = () => {
    if (!active) return;
    const canvas = document.createElement('canvas');
    canvas.width = active.width;
    canvas.height = active.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      ctx.filter = `brightness(${edit.brightness}%) contrast(${edit.contrast}%) saturate(${edit.saturate}%)`;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      ctx.filter = 'none';

      ctx.font = `800 ${Math.round((edit.fontSize / 48) * (canvas.width * 0.055))}px Inter, Arial, sans-serif`;
      ctx.fillStyle = edit.textColor;
      if (edit.shadow) {
        ctx.shadowColor = 'rgba(0,0,0,0.85)';
        ctx.shadowBlur = 16;
        ctx.shadowOffsetX = 3;
        ctx.shadowOffsetY = 4;
      }
      const x = (edit.textX / 100) * canvas.width;
      const y = (edit.textY / 100) * canvas.height;
      ctx.fillText(headline, x, y, canvas.width * 0.85);

      const link = document.createElement('a');
      link.download = `ai-thumbnail-${active.id}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    };
    img.src = active.imageUrl;
  };

  return (
    <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <ImageIcon className="h-4 w-4 text-indigo-600" />
          AI Thumbnail Studio (Imagen 3 / DALL-E 3 + Hybrid Text Editor)
        </div>
        <button
          type="button"
          onClick={() => void handleGenerate()}
          disabled={generating || !title.trim()}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {generating ? 'Generating AI Images...' : 'Generate AI Thumbnails'}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
        <select value={style} onChange={(e) => setStyle(e.target.value)} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
          <option value="Automatic">Style: Automatic</option>
          <option value="Bold YouTube">Bold YouTube</option>
          <option value="Cinematic">Cinematic</option>
          <option value="Technology">Technology</option>
          <option value="Business">Business</option>
          <option value="Educational">Educational</option>
          <option value="Minimalist">Minimalist</option>
        </select>
        <select value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value)} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
          <option value="16:9">YouTube / FB (1280×720)</option>
          <option value="9:16">Shorts / Reels (1080×1920)</option>
          <option value="1:1">IG Square (1080×1080)</option>
          <option value="4:5">IG Portrait (1080×1350)</option>
        </select>
        <select value={variations} onChange={(e) => setVariations(Number(e.target.value))} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
          <option value={1}>1 Variation</option>
          <option value={2}>2 Variations</option>
          <option value={3}>3 Variations</option>
        </select>
        <input
          type="text"
          value={customPrompt}
          onChange={(e) => setCustomPrompt(e.target.value)}
          placeholder="Optional custom AI prompt..."
          className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
        />
      </div>

      {error && (
        <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {active && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2">
          <div className="lg:col-span-7 space-y-2">
            <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-black">
              <img
                src={active.imageUrl}
                alt={active.title}
                style={{
                  filter: `brightness(${edit.brightness}%) contrast(${edit.contrast}%) saturate(${edit.saturate}%)`,
                }}
                className="w-full h-auto block"
              />
              <div
                style={{
                  left: `${edit.textX}%`,
                  top: `${edit.textY}%`,
                  fontSize: `${Math.max(16, edit.fontSize * 0.55)}px`,
                  color: edit.textColor,
                  textShadow: edit.shadow ? '2px 3px 10px rgba(0,0,0,0.9)' : 'none',
                }}
                className="absolute font-extrabold leading-tight pointer-events-none max-w-[85%]"
              >
                {headline}
              </div>
            </div>
            {assets.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {assets.slice(0, 6).map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setActive(a);
                      setHeadline(a.headline);
                      setEdit(a.editConfigJson || DEFAULT_EDIT);
                    }}
                    className={`shrink-0 w-20 h-12 rounded-lg overflow-hidden border-2 ${active.id === a.id ? 'border-indigo-600' : 'border-transparent'}`}
                  >
                    <img src={a.imageUrl} alt={a.headline} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-3 text-xs">
            <div className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Sliders className="h-3.5 w-3.5" /> Hybrid Text &amp; Color Editor
            </div>
            <input
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Thumbnail headline"
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                X Position ({edit.textX}%)
                <input type="range" min={2} max={70} value={edit.textX} onChange={(e) => setEdit({ ...edit, textX: Number(e.target.value) })} className="w-full" />
              </label>
              <label className="block">
                Y Position ({edit.textY}%)
                <input type="range" min={5} max={85} value={edit.textY} onChange={(e) => setEdit({ ...edit, textY: Number(e.target.value) })} className="w-full" />
              </label>
              <label className="block">
                Font Size ({edit.fontSize})
                <input type="range" min={24} max={96} value={edit.fontSize} onChange={(e) => setEdit({ ...edit, fontSize: Number(e.target.value) })} className="w-full" />
              </label>
              <label className="block">
                Brightness ({edit.brightness}%)
                <input type="range" min={60} max={140} value={edit.brightness} onChange={(e) => setEdit({ ...edit, brightness: Number(e.target.value) })} className="w-full" />
              </label>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button type="button" onClick={() => void handleSaveEdits()} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-medium">
                <Save className="h-3.5 w-3.5" /> Save
              </button>
              <button type="button" onClick={handleExportPng} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700">
                <Download className="h-3.5 w-3.5" /> Export PNG
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
