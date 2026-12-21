import { ChangeEvent, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Eye,
  ImagePlus,
  Loader2,
  Maximize2,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';

type PlatformTab = 'all' | 'youtube' | 'instagram' | 'facebook';
type AspectFormat = '9:16' | '16:9' | '4:5' | '1:1';
type CreationMode = 'ai' | 'upload';

const COVER_STYLES = [
  'Professional',
  'Minimal',
  'Cinematic',
  'Editorial',
  'Bold & High Contrast',
  'Modern',
  'Educational',
  'Premium',
  'Custom',
] as const;

interface UnifiedCoverStudioProps {
  title: string;
  topic: string;
  script: string;
  nicheName?: string;
  finalThumbnailDataUrl: string;
  setFinalThumbnailDataUrl: (url: string) => void;
  platformThumbs: { youtube: string; instagram: string; facebook: string };
  setPlatformThumbs: (next: { youtube: string; instagram: string; facebook: string }) => void;
  onBack: () => void;
  onSaveDraft: () => void;
  onContinue: () => void;
  busy: boolean;
}

export function UnifiedCoverStudio({
  title,
  topic,
  script,
  nicheName,
  finalThumbnailDataUrl,
  setFinalThumbnailDataUrl,
  platformThumbs,
  setPlatformThumbs,
  onBack,
  onSaveDraft,
  onContinue,
  busy,
}: UnifiedCoverStudioProps) {
  const [platformTab, setPlatformTab] = useState<PlatformTab>('all');
  const [format, setFormat] = useState<AspectFormat>('9:16');
  const [useSameForAll, setUseSameForAll] = useState(true);
  const [creationMode, setCreationMode] = useState<CreationMode>('ai');
  const [dragActive, setDragActive] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');

  // Creative Settings
  const [scriptExpanded, setScriptExpanded] = useState(false);
  const [advancedExpanded, setAdvancedExpanded] = useState(false);
  const [style, setStyle] = useState<string>('Professional');
  const [headline, setHeadline] = useState(title || topic || '');
  const [subtitle, setSubtitle] = useState('');
  const [showTextOverlay, setShowTextOverlay] = useState(true);
  const [brandColor, setBrandColor] = useState('#4f46e5');
  const [customPrompt, setCustomPrompt] = useState('');
  const [variationCount, setVariationCount] = useState<number>(1);
  const [referenceImage, setReferenceImage] = useState<string>('');

  // Preview & Variations
  const [variations, setVariations] = useState<string[]>(() =>
    finalThumbnailDataUrl ? [finalThumbnailDataUrl] : []
  );
  const [zoom, setZoom] = useState(100);
  const [imageFit, setImageFit] = useState<'contain' | 'cover'>('contain');
  const [posX, setPosX] = useState(50);
  const [posY, setPosY] = useState(50);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturate, setSaturate] = useState(100);
  const [showSafeZones, setShowSafeZones] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');

  const activePreviewUrl = useMemo(() => {
    if (useSameForAll || platformTab === 'all') {
      return finalThumbnailDataUrl || variations[0] || '';
    }
    return platformThumbs[platformTab] || finalThumbnailDataUrl || variations[0] || '';
  }, [useSameForAll, platformTab, finalThumbnailDataUrl, platformThumbs, variations]);

  const applyCover = (url: string) => {
    if (useSameForAll || platformTab === 'all') {
      setFinalThumbnailDataUrl(url);
      setPlatformThumbs({ youtube: url, instagram: url, facebook: url });
    } else {
      setPlatformThumbs({ ...platformThumbs, [platformTab]: url });
    }
  };

  const handleReferenceUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setReferenceImage(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const processManualThumbnailFile = (file: File) => {
    setUploadError('');
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type.toLowerCase())) {
      setUploadError('Please upload a JPG, JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setUploadError('Thumbnail image must be 15 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const dataUrl = reader.result;
        setUploadedFileName(file.name);
        setVariations((prev) => [dataUrl, ...prev]);
        applyCover(dataUrl);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateCover = async () => {
    setGenerating(true);
    setGenError('');
    try {
      const promptParts = [
        customPrompt.trim() || `Create a ${style} social media cover for "${headline || title || topic}".`,
        nicheName ? `Niche: ${nicheName}.` : '',
        subtitle ? `Subtitle: ${subtitle}.` : '',
        script ? `Context: ${script.slice(0, 300)}` : '',
      ]
        .filter(Boolean)
        .join(' ');

      const res = await apiFetch<{
        image?: string;
        warning?: string;
        error?: string;
        thumbnail?: string;
        variations?: string[];
        images?: string[];
        concepts?: Array<{ image?: string }>;
        ideas?: Array<{ image?: string }>;
      }>('/automation/thumbnail', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'custom',
          prompt: promptParts,
          aspectRatio: format === '4:5' ? '1:1' : format,
          referenceImage: referenceImage || undefined,
          brief: {
            title: headline || title || topic || 'Untitled',
            subtitle,
            script,
            style,
            brandColor,
          },
        }),
      });

      const generated =
        res.variations?.length
          ? res.variations
          : res.images?.length
            ? res.images
            : res.ideas?.length
              ? res.ideas.map((c) => c.image).filter((u): u is string => Boolean(u))
              : res.concepts?.length
                ? res.concepts.map((c) => c.image).filter((u): u is string => Boolean(u))
                : res.image
                  ? [res.image]
                  : res.thumbnail
                    ? [res.thumbnail]
                    : [];

      if (generated.length > 0) {
        setVariations((prev) => [...generated, ...prev]);
        applyCover(generated[0]);
      } else {
        const rawErr = res.warning || res.error || '';
        if (rawErr.includes('429') || rawErr.toLowerCase().includes('quota') || rawErr.toLowerCase().includes('10,000 neurons')) {
          setGenError(
            'Cloudflare Workers AI daily free quota reached. Quota resets at 5:30 AM IST. You can switch to "Upload Thumbnail" above to upload your own cover right now.'
          );
        } else {
          setGenError(rawErr || 'No cover image returned by the AI provider.');
        }
      }
    } catch (err) {
      setGenError((err as Error).message || 'Failed to generate cover');
    } finally {
      setGenerating(false);
    }
  };

  const handleDownload = (url: string) => {
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `cover-${platformTab}-${format.replace(':', 'x')}.png`;
    a.click();
  };

  const aspectClass =
    format === '16:9'
      ? 'aspect-video max-w-xl'
      : format === '1:1'
        ? 'aspect-square max-w-md'
        : format === '4:5'
          ? 'aspect-[4/5] max-w-sm'
          : 'aspect-[9/16] max-w-[280px]';

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            Cover &amp; Thumbnail Studio
          </h2>
          <p className="text-xs text-slate-500">
            Design once, preview across platforms, and customize only if needed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800/60">
            {(
              [
                { id: 'all', label: 'All Platforms' },
                { id: 'youtube', label: 'YouTube' },
                { id: 'instagram', label: 'Instagram' },
                { id: 'facebook', label: 'Facebook' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPlatformTab(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  platformTab === tab.id
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            value={format}
            onChange={(e) => setFormat(e.target.value as AspectFormat)}
            className="input py-1.5 text-xs w-28"
            aria-label="Aspect Format"
          >
            <option value="9:16">9:16 Vertical</option>
            <option value="16:9">16:9 Landscape</option>
            <option value="4:5">4:5 Portrait</option>
            <option value="1:1">1:1 Square</option>
          </select>
        </div>
      </div>

      {/* Master Cover Toggle */}
      <div className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={useSameForAll}
            onChange={(e) => setUseSameForAll(e.target.checked)}
            className="rounded border-slate-300 text-indigo-600"
          />
          Use the same master cover for all platforms
        </label>
        {!useSameForAll && platformTab !== 'all' && finalThumbnailDataUrl && (
          <button
            type="button"
            onClick={() => setPlatformThumbs({ ...platformThumbs, [platformTab]: finalThumbnailDataUrl })}
            className="text-xs text-indigo-600 hover:underline"
          >
            Reset {platformTab} to master cover
          </button>
        )}
      </div>

      {/* Main 40 / 60 Split Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 40%: Creative Settings */}
        <div className="lg:col-span-5 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          {/* Creation Mode Switcher */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setCreationMode('ai')}
              className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                creationMode === 'ai'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Generate with AI
            </button>
            <button
              type="button"
              onClick={() => setCreationMode('upload')}
              className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                creationMode === 'upload'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Upload Thumbnail
            </button>
          </div>

          {creationMode === 'upload' ? (
            <div className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) processManualThumbnailFile(file);
                }}
                className={`border-2 border-dashed rounded-xl p-6 text-center space-y-2 transition-colors ${
                  dragActive
                    ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                <Upload className="h-8 w-8 mx-auto text-indigo-500" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  Drag &amp; drop your thumbnail here
                </p>
                <p className="text-xs text-slate-500">JPG, JPEG, PNG, or WebP · up to 15 MB</p>
                <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium cursor-pointer mt-2">
                  Browse Files
                  <input
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) processManualThumbnailFile(file);
                    }}
                  />
                </label>
              </div>

              {uploadError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">
                  {uploadError}
                </div>
              )}

              {activePreviewUrl && (
                <div className="space-y-3">
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-600 dark:text-slate-300 truncate">
                      {uploadedFileName || 'Selected thumbnail'}
                    </span>
                    <div className="flex items-center gap-2">
                      <label className="text-xs text-indigo-600 hover:underline cursor-pointer">
                        Replace
                        <input
                          type="file"
                          accept="image/jpeg,image/jpg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) processManualThumbnailFile(file);
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const toRemove = activePreviewUrl;
                          setUploadedFileName('');
                          setVariations((prev) => prev.filter((u) => u !== toRemove));
                          applyCover('');
                        }}
                        className="text-xs text-rose-600 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  {/* Image Edit & Crop Controls */}
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Crop &amp; Adjust
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setImageFit((f) => (f === 'contain' ? 'cover' : 'contain'))}
                          className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[11px]"
                        >
                          {imageFit === 'contain' ? 'Fit Full Image' : 'Fill Frame'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setZoom(100);
                            setPosX(50);
                            setPosY(50);
                            setBrightness(100);
                            setContrast(100);
                            setSaturate(100);
                          }}
                          className="text-[11px] text-indigo-600 hover:underline"
                        >
                          Reset
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <label className="space-y-1">
                        <span>Position X ({posX}%)</span>
                        <input type="range" min={0} max={100} value={posX} onChange={(e) => setPosX(Number(e.target.value))} className="w-full" />
                      </label>
                      <label className="space-y-1">
                        <span>Position Y ({posY}%)</span>
                        <input type="range" min={0} max={100} value={posY} onChange={(e) => setPosY(Number(e.target.value))} className="w-full" />
                      </label>
                      <label className="space-y-1">
                        <span>Brightness ({brightness}%)</span>
                        <input type="range" min={50} max={150} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} className="w-full" />
                      </label>
                      <label className="space-y-1">
                        <span>Contrast ({contrast}%)</span>
                        <input type="range" min={50} max={150} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} className="w-full" />
                      </label>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
          {/* Script Context */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3">
            <button
              type="button"
              onClick={() => setScriptExpanded((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <span>Script Context {nicheName ? `· ${nicheName}` : ''}</span>
              {scriptExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {scriptExpanded && (
              <p className="mt-2 text-xs text-slate-500 whitespace-pre-wrap max-h-32 overflow-y-auto">
                {script || 'No script generated yet. Your cover will use the title/topic.'}
              </p>
            )}
          </div>

          {/* Cover Text */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Cover Headline</label>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showTextOverlay}
                  onChange={(e) => setShowTextOverlay(e.target.checked)}
                />
                Show text
              </label>
            </div>
            <input
              type="text"
              className="input w-full text-sm"
              placeholder="Short punchy headline..."
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
            />
            <input
              type="text"
              className="input w-full text-xs"
              placeholder="Optional subtitle..."
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
            />
          </div>

          {/* Cover Style */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Cover Style</label>
            <div className="flex flex-wrap gap-1.5">
              {COVER_STYLES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStyle(s)}
                  className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${
                    style === s
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {/* Reference Image */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Reference Image (Optional)
            </label>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                <Upload className="h-3.5 w-3.5" />
                {referenceImage ? 'Replace Image' : 'Upload Reference'}
                <input type="file" accept="image/*" className="hidden" onChange={handleReferenceUpload} />
              </label>
              {referenceImage && (
                <button
                  type="button"
                  onClick={() => setReferenceImage('')}
                  className="text-xs text-rose-600 hover:underline"
                >
                  Remove
                </button>
              )}
            </div>
            {referenceImage && (
              <img src={referenceImage} alt="Reference" className="h-16 w-16 object-cover rounded-lg border" />
            )}
          </div>

          {/* Advanced Settings */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-3">
            <button
              type="button"
              onClick={() => setAdvancedExpanded((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <span>Advanced Settings (Prompt, Brand Color, Variations)</span>
              {advancedExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {advancedExpanded && (
              <div className="space-y-3 pt-1">
                <div>
                  <label className="block text-xs mb-1">Custom AI Prompt</label>
                  <textarea
                    rows={2}
                    className="input w-full text-xs"
                    placeholder="Leave blank to auto-generate from script..."
                    value={customPrompt}
                    onChange={(e) => setCustomPrompt(e.target.value)}
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <label className="text-xs">Brand Color:</label>
                    <input
                      type="color"
                      value={brandColor}
                      onChange={(e) => setBrandColor(e.target.value)}
                      className="h-7 w-10 rounded border"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="text-xs">Designs:</label>
                    <select
                      value={variationCount}
                      onChange={(e) => setVariationCount(Number(e.target.value))}
                      className="input py-1 text-xs w-24"
                    >
                      <option value={1}>1 Design</option>
                      <option value={2}>2 Designs</option>
                      <option value={3}>3 Designs</option>
                      <option value={4}>4 Designs</option>
                    </select>
                  </div>
                </div>
              </div>
            )}
          </div>

          {genError && (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">
              {genError}
            </div>
          )}

          <button
            type="button"
            disabled={generating || busy}
            onClick={() => void handleGenerateCover()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium disabled:opacity-50"
          >
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {generating ? 'Generating Cover...' : 'Generate Cover'}
          </button>
            </>
          )}
        </div>

        {/* Right 60%: Interactive Cover Preview */}
        <div className="lg:col-span-7 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <span className="text-xs font-medium text-slate-500">
              Preview: <strong className="text-slate-800 dark:text-slate-200 uppercase">{platformTab}</strong> · {format}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowSafeZones((v) => !v)}
                className={`px-2.5 py-1 rounded text-xs border ${
                  showSafeZones ? 'bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300' : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <Eye className="h-3 w-3 inline mr-1" />
                Safe Zones
              </button>
              <button type="button" onClick={() => setZoom((z) => Math.max(60, z - 10))} className="p-1.5 rounded border border-slate-200 dark:border-slate-700">
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="text-xs w-10 text-center">{zoom}%</span>
              <button type="button" onClick={() => setZoom((z) => Math.min(140, z + 10))} className="p-1.5 rounded border border-slate-200 dark:border-slate-700">
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => setZoom(100)} className="p-1.5 rounded border border-slate-200 dark:border-slate-700" title="Fit to canvas">
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center bg-slate-100 dark:bg-slate-950 rounded-xl p-6 min-h-[340px] overflow-hidden">
            {activePreviewUrl ? (
              <div
                className={`relative w-full ${aspectClass} rounded-xl overflow-hidden shadow-lg transition-transform`}
                style={{ transform: `scale(${zoom / 100})` }}
              >
                <img
                  src={activePreviewUrl}
                  alt="Cover Preview"
                  className={`w-full h-full ${imageFit === 'contain' ? 'object-contain bg-slate-900' : 'object-cover'}`}
                  style={{
                    objectPosition: `${posX}% ${posY}%`,
                    filter: `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%)`,
                  }}
                />
                {showSafeZones && (
                  <div className="absolute inset-4 border-2 border-dashed border-white/60 rounded-lg pointer-events-none flex items-end justify-center pb-2">
                    <span className="text-[10px] bg-black/50 text-white px-2 py-0.5 rounded">
                      Safe Zone ({platformTab.toUpperCase()})
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center space-y-2 text-slate-400">
                <ImagePlus className="h-10 w-10 mx-auto opacity-50" />
                <p className="text-sm">Click &ldquo;Generate Cover&rdquo; to create your cover designs</p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!activePreviewUrl}
                onClick={() => handleDownload(activePreviewUrl)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" /> Download
              </button>
              <button
                type="button"
                disabled={generating}
                onClick={() => void handleGenerateCover()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium disabled:opacity-40"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Regenerate
              </button>
            </div>
            <span className="text-xs text-slate-400">
              {variations.length} {variations.length === 1 ? 'design' : 'designs'} generated
            </span>
          </div>
        </div>
      </div>

      {/* Generated Variations Gallery */}
      {variations.length > 0 && (
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Generated Variations</h3>
            <button
              type="button"
              disabled={generating}
              onClick={() => void handleGenerateCover()}
              className="text-xs text-indigo-600 hover:underline"
            >
              + Generate More
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
            {variations.map((url, idx) => {
              const isSelected = activePreviewUrl === url;
              return (
                <div
                  key={idx}
                  className={`group relative rounded-lg overflow-hidden border-2 cursor-pointer ${
                    isSelected ? 'border-indigo-600 ring-2 ring-indigo-500/30' : 'border-slate-200 dark:border-slate-700'
                  }`}
                  onClick={() => applyCover(url)}
                >
                  <img src={url} alt={`Design ${idx + 1}`} className="w-full h-24 object-cover" />
                  <div className="absolute inset-x-0 bottom-0 bg-black/60 text-white text-[10px] px-2 py-1 flex items-center justify-between">
                    <span>Design {idx + 1}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setVariations((prev) => prev.filter((_, i) => i !== idx));
                      }}
                      className="hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Bottom Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
        >
          <ChevronLeft className="h-4 w-4" /> Back to Script Studio
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onSaveDraft}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
          >
            <Save className="h-4 w-4" /> Save Draft
          </button>
          <button
            type="button"
            onClick={onContinue}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium"
          >
            Continue to Video &amp; AI Captions <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
