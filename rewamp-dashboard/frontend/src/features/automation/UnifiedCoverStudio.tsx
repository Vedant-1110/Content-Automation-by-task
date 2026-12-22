import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  FlipHorizontal,
  FlipVertical,
  ImagePlus,
  Layers,
  Loader2,
  Lock,
  Maximize2,
  Palette,
  Redo2,
  RotateCw,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Upload,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';

type PlatformTab = 'all' | 'youtube' | 'instagram' | 'facebook';
type AspectFormat = '9:16' | '16:9' | '4:5' | '1:1';
type ToolTab = 'create' | 'adjust' | 'filters' | 'text' | 'elements' | 'background' | 'layers';
type CreationMode = 'ai' | 'upload';

interface ImageAdjustments {
  brightness: number;
  contrast: number;
  saturate: number;
  blur: number;
  opacity: number;
  grayscale: number;
  sepia: number;
}

const DEFAULT_ADJ: ImageAdjustments = {
  brightness: 100,
  contrast: 100,
  saturate: 100,
  blur: 0,
  opacity: 100,
  grayscale: 0,
  sepia: 0,
};

const FILTER_PRESETS: Array<{ id: string; name: string; adj: Partial<ImageAdjustments> }> = [
  { id: 'original', name: 'Original', adj: {} },
  { id: 'cinematic', name: 'Cinematic', adj: { contrast: 120, saturate: 88, brightness: 96 } },
  { id: 'vibrant', name: 'Vibrant', adj: { saturate: 140, contrast: 112 } },
  { id: 'warm', name: 'Warm', adj: { sepia: 25, saturate: 115, brightness: 104 } },
  { id: 'cool', name: 'Cool', adj: { saturate: 90, contrast: 108, brightness: 102 } },
  { id: 'bw', name: 'B&W', adj: { grayscale: 100, contrast: 120 } },
  { id: 'dramatic', name: 'Dramatic', adj: { contrast: 138, brightness: 92, saturate: 110 } },
  { id: 'golden', name: 'Golden Hour', adj: { sepia: 35, brightness: 108, saturate: 125 } },
];

type CanvasLayer =
  | {
      id: string;
      type: 'image';
      name: string;
      src: string;
      x: number; // % 0-100
      y: number; // % 0-100
      scale: number; // % 20-250
      rotation: number;
      flipX: boolean;
      flipY: boolean;
      visible: boolean;
      locked: boolean;
    }
  | {
      id: string;
      type: 'text';
      name: string;
      text: string;
      x: number;
      y: number;
      fontSize: number;
      fontFamily: string;
      fontWeight: '400' | '600' | '800';
      color: string;
      strokeColor: string;
      strokeWidth: number;
      bgColor: string;
      rotation: number;
      visible: boolean;
      locked: boolean;
    }
  | {
      id: string;
      type: 'shape';
      name: string;
      shape: 'rect' | 'circle' | 'pill';
      x: number;
      y: number;
      width: number;
      height: number;
      fill: string;
      opacity: number;
      rotation: number;
      visible: boolean;
      locked: boolean;
    };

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
  onContinue,
  busy,
}: UnifiedCoverStudioProps) {
  const [platformTab, setPlatformTab] = useState<PlatformTab>('all');
  const [format, setFormat] = useState<AspectFormat>('9:16');
  const [useSameForAll, setUseSameForAll] = useState(true);
  const [activeTool, setActiveTool] = useState<ToolTab>('create');
  const [creationMode, setCreationMode] = useState<CreationMode>('ai');

  // AI & Upload state
  const [headline, setHeadline] = useState(title || topic || '');
  const [customPrompt, setCustomPrompt] = useState('');
  const [style, setStyle] = useState('Professional');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [dragActive, setDragActive] = useState(false);

  // Canvas & Layers state
  const [layers, setLayers] = useState<CanvasLayer[]>(() =>
    finalThumbnailDataUrl
      ? [
          {
            id: 'base-img',
            type: 'image',
            name: 'Base Cover',
            src: finalThumbnailDataUrl,
            x: 50,
            y: 50,
            scale: 100,
            rotation: 0,
            flipX: false,
            flipY: false,
            visible: true,
            locked: false,
          },
        ]
      : []
  );
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(
    finalThumbnailDataUrl ? 'base-img' : null
  );
  const [adjustments, setAdjustments] = useState<ImageAdjustments>(DEFAULT_ADJ);
  const [activeFilter, setActiveFilter] = useState('original');
  const [bgMode, setBgMode] = useState<'solid' | 'gradient' | 'blur'>('solid');
  const [bgColor, setBgColor] = useState('#0f172a');
  const [bgGradient, setBgGradient] = useState('linear-gradient(135deg, #4f46e5 0%, #0f172a 100%)');
  const [zoom, setZoom] = useState(100);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [assets, setAssets] = useState<string[]>(() =>
    finalThumbnailDataUrl ? [finalThumbnailDataUrl] : []
  );

  // Undo / Redo history
  const [history, setHistory] = useState<CanvasLayer[][]>([]);
  const [redoStack, setRedoStack] = useState<CanvasLayer[][]>([]);

  const commitLayers = useCallback((updater: (prev: CanvasLayer[]) => CanvasLayer[]) => {
    setLayers((prev) => {
      const next = updater(prev);
      setHistory((h) => [...h.slice(-24), prev]);
      setRedoStack([]);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const previous = h[h.length - 1];
      setLayers((curr) => {
        setRedoStack((r) => [...r, curr]);
        return previous;
      });
      return h.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const next = r[r.length - 1];
      setLayers((curr) => {
        setHistory((h) => [...h, curr]);
        return next;
      });
      return r.slice(0, -1);
    });
  }, []);

  // Dragging on canvas
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragState = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number } | null>(null);

  const selectedLayer = useMemo(
    () => layers.find((l) => l.id === selectedLayerId) || null,
    [layers, selectedLayerId]
  );

  const applyCoverUrl = useCallback(
    (url: string) => {
      if (useSameForAll || platformTab === 'all') {
        setFinalThumbnailDataUrl(url);
        setPlatformThumbs({ youtube: url, instagram: url, facebook: url });
      } else {
        setPlatformThumbs({ ...platformThumbs, [platformTab]: url });
      }
    },
    [useSameForAll, platformTab, platformThumbs, setFinalThumbnailDataUrl, setPlatformThumbs]
  );

  const addImageLayer = (src: string, name = 'Image Layer') => {
    const id = `img-${Date.now()}`;
    commitLayers((prev) => [
      ...prev,
      {
        id,
        type: 'image',
        name,
        src,
        x: 50,
        y: 50,
        scale: 100,
        rotation: 0,
        flipX: false,
        flipY: false,
        visible: true,
        locked: false,
      },
    ]);
    setSelectedLayerId(id);
    setAssets((prev) => (prev.includes(src) ? prev : [src, ...prev]));
    applyCoverUrl(src);
  };

  const processUploadFile = (file: File) => {
    setUploadError('');
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type.toLowerCase())) {
      setUploadError('Please upload a JPG, JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setUploadError('Thumbnail image must be 50 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        addImageLayer(reader.result, file.name);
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
        script ? `Context: ${script.slice(0, 300)}` : '',
      ]
        .filter(Boolean)
        .join(' ');

      const res = await apiFetch<{
        image?: string;
        warning?: string;
        error?: string;
        ideas?: Array<{ image?: string }>;
        concepts?: Array<{ image?: string }>;
      }>('/automation/thumbnail', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'custom',
          prompt: promptParts,
          aspectRatio: format === '4:5' ? '1:1' : format,
          brief: { title: headline || title || topic || 'Untitled', script, style },
        }),
      });

      const url =
        res.ideas?.find((i) => i.image)?.image ||
        res.concepts?.find((c) => c.image)?.image ||
        res.image ||
        '';

      if (url) {
        addImageLayer(url, 'AI Generated Cover');
      } else {
        const rawErr = res.warning || res.error || '';
        if (rawErr.includes('429') || rawErr.toLowerCase().includes('quota') || rawErr.toLowerCase().includes('10,000 neurons')) {
          setGenError('Cloudflare Workers AI daily free quota reached. Quota resets at 5:30 AM IST. Use Upload Thumbnail or Templates.');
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

  const addTextLayer = (preset: 'heading' | 'subheading' | 'body') => {
    const id = `txt-${Date.now()}`;
    commitLayers((prev) => [
      ...prev,
      {
        id,
        type: 'text',
        name: preset === 'heading' ? 'Heading' : preset === 'subheading' ? 'Subheading' : 'Body Text',
        text: preset === 'heading' ? (headline || 'MAIN HEADLINE') : preset === 'subheading' ? 'Supporting subtitle' : 'Add your text here',
        x: 50,
        y: preset === 'heading' ? 25 : preset === 'subheading' ? 42 : 60,
        fontSize: preset === 'heading' ? 36 : preset === 'subheading' ? 22 : 16,
        fontFamily: 'Inter, sans-serif',
        fontWeight: preset === 'heading' ? '800' : preset === 'subheading' ? '600' : '400',
        color: '#ffffff',
        strokeColor: '#000000',
        strokeWidth: preset === 'heading' ? 2 : 0,
        bgColor: 'transparent',
        rotation: 0,
        visible: true,
        locked: false,
      },
    ]);
    setSelectedLayerId(id);
  };

  const addShapeLayer = (shape: 'rect' | 'circle' | 'pill') => {
    const id = `shp-${Date.now()}`;
    commitLayers((prev) => [
      ...prev,
      {
        id,
        type: 'shape',
        name: shape === 'rect' ? 'Rectangle' : shape === 'circle' ? 'Circle' : 'Badge Pill',
        shape,
        x: 50,
        y: 50,
        width: shape === 'pill' ? 180 : 120,
        height: shape === 'pill' ? 44 : 120,
        fill: '#4f46e5',
        opacity: 90,
        rotation: 0,
        visible: true,
        locked: false,
      },
    ]);
    setSelectedLayerId(id);
  };

  // Export composited canvas to PNG/JPEG/WebP
  const exportComposite = async (ext: 'png' | 'jpeg' | 'webp' = 'png', download = true) => {
    const dims =
      format === '16:9'
        ? { w: 1280, h: 720 }
        : format === '1:1'
          ? { w: 1080, h: 1080 }
          : format === '4:5'
            ? { w: 1080, h: 1350 }
            : { w: 1080, h: 1920 };

    const canvas = document.createElement('canvas');
    canvas.width = dims.w;
    canvas.height = dims.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    // Background
    if (bgMode === 'solid') {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, dims.w, dims.h);
    } else {
      const grad = ctx.createLinearGradient(0, 0, dims.w, dims.h);
      grad.addColorStop(0, '#4f46e5');
      grad.addColorStop(1, '#0f172a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, dims.w, dims.h);
    }

    const filterStr = `brightness(${adjustments.brightness}%) contrast(${adjustments.contrast}%) saturate(${adjustments.saturate}%) blur(${adjustments.blur}px) grayscale(${adjustments.grayscale}%) sepia(${adjustments.sepia}%)`;

    for (const layer of layers) {
      if (!layer.visible) continue;
      ctx.save();
      const cx = (layer.x / 100) * dims.w;
      const cy = (layer.y / 100) * dims.h;
      ctx.translate(cx, cy);
      ctx.rotate((layer.rotation * Math.PI) / 180);

      if (layer.type === 'image') {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        await new Promise<void>((resolve) => {
          img.onload = () => resolve();
          img.onerror = () => resolve();
          img.src = layer.src;
        });
        if (img.naturalWidth > 0) {
          ctx.filter = filterStr;
          ctx.globalAlpha = adjustments.opacity / 100;
          ctx.scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1);
          const fitRatio = Math.min(dims.w / img.naturalWidth, dims.h / img.naturalHeight);
          const drawW = img.naturalWidth * fitRatio * (layer.scale / 100);
          const drawH = img.naturalHeight * fitRatio * (layer.scale / 100);
          ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
        }
      } else if (layer.type === 'shape') {
        ctx.globalAlpha = layer.opacity / 100;
        ctx.fillStyle = layer.fill;
        const w = (layer.width / 360) * dims.w;
        const h = (layer.height / 360) * dims.w;
        if (layer.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, Math.min(w, h) / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-w / 2, -h / 2, w, h);
        }
      } else if (layer.type === 'text') {
        const scaledFont = Math.round((layer.fontSize / 360) * dims.w);
        ctx.font = `${layer.fontWeight} ${scaledFont}px ${layer.fontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (layer.strokeWidth > 0) {
          ctx.strokeStyle = layer.strokeColor;
          ctx.lineWidth = layer.strokeWidth * 3;
          ctx.strokeText(layer.text, 0, 0);
        }
        ctx.fillStyle = layer.color;
        ctx.fillText(layer.text, 0, 0);
      }
      ctx.restore();
    }

    const mime = ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
    const dataUrl = canvas.toDataURL(mime, 0.92);
    applyCoverUrl(dataUrl);

    if (download) {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `thumbnail-${platformTab}-${format.replace(':', 'x')}.${ext}`;
      a.click();
    }
    return dataUrl;
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (e.key === 'Delete' && selectedLayerId) {
        commitLayers((prev) => prev.filter((l) => l.id !== selectedLayerId));
        setSelectedLayerId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, handleRedo, selectedLayerId, commitLayers]);

  const aspectClass =
    format === '16:9'
      ? 'aspect-video max-w-xl'
      : format === '1:1'
        ? 'aspect-square max-w-md'
        : format === '4:5'
          ? 'aspect-[4/5] max-w-sm'
          : 'aspect-[9/16] max-w-[300px]';

  const filterCss = `brightness(${adjustments.brightness}%) contrast(${adjustments.contrast}%) saturate(${adjustments.saturate}%) blur(${adjustments.blur}px) grayscale(${adjustments.grayscale}%) sepia(${adjustments.sepia}%)`;

  return (
    <div className="space-y-4">
      {/* Top Studio Bar */}
      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={history.length === 0}
            onClick={handleUndo}
            title="Undo (Ctrl+Z)"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            title="Redo (Ctrl+Y)"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-1" />
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800/60">
            {(['all', 'youtube', 'instagram', 'facebook'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setPlatformTab(tab)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize ${
                  platformTab === tab
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {tab === 'all' ? 'All Platforms' : tab}
              </button>
            ))}
          </div>
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value as AspectFormat)}
            className="input py-1.5 text-xs w-28"
          >
            <option value="9:16">9:16 Vertical</option>
            <option value="16:9">16:9 Landscape</option>
            <option value="4:5">4:5 Portrait</option>
            <option value="1:1">1:1 Square</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer mr-2">
            <input
              type="checkbox"
              checked={useSameForAll}
              onChange={(e) => setUseSameForAll(e.target.checked)}
            />
            Same for all platforms
          </label>
          <button
            type="button"
            disabled={layers.length === 0}
            onClick={() => void exportComposite('png', true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> Export PNG
          </button>
        </div>
      </div>

      {/* Main 3-Column Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Vertical Tool Rail + Active Tool Panel */}
        <div className="lg:col-span-4 flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="w-16 border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex flex-col items-center py-3 gap-2">
            {(
              [
                { id: 'create', label: 'Create', Icon: Sparkles },
                { id: 'adjust', label: 'Adjust', Icon: Sliders },
                { id: 'filters', label: 'Filters', Icon: Wand2 },
                { id: 'text', label: 'Text', Icon: Type },
                { id: 'elements', label: 'Shapes', Icon: Square },
                { id: 'background', label: 'Bg', Icon: Palette },
                { id: 'layers', label: 'Layers', Icon: Layers },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTool(id)}
                className={`w-12 py-2 rounded-lg flex flex-col items-center gap-1 text-[10px] font-medium transition-colors ${
                  activeTool === id
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 p-4 space-y-4 max-h-[520px] overflow-y-auto">
            {activeTool === 'create' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setCreationMode('ai')}
                    className={`py-1.5 rounded-md text-xs font-semibold ${
                      creationMode === 'ai' ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-sm' : 'text-slate-500'
                    }`}
                  >
                    Generate with AI
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreationMode('upload')}
                    className={`py-1.5 rounded-md text-xs font-semibold ${
                      creationMode === 'upload' ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-sm' : 'text-slate-500'
                    }`}
                  >
                    Upload Thumbnail
                  </button>
                </div>

                {creationMode === 'ai' ? (
                  <div className="space-y-3">
                    <input
                      className="input w-full text-xs"
                      placeholder="Headline / Topic..."
                      value={headline}
                      onChange={(e) => setHeadline(e.target.value)}
                    />
                    <select className="input w-full text-xs" value={style} onChange={(e) => setStyle(e.target.value)}>
                      <option>Professional</option>
                      <option>Cinematic</option>
                      <option>Minimal</option>
                      <option>Bold &amp; High Contrast</option>
                      <option>Educational</option>
                    </select>
                    <textarea
                      rows={2}
                      className="input w-full text-xs"
                      placeholder="Optional custom AI prompt..."
                      value={customPrompt}
                      onChange={(e) => setCustomPrompt(e.target.value)}
                    />
                    {genError && <p className="text-xs text-rose-600">{genError}</p>}
                    <button
                      type="button"
                      disabled={generating || busy}
                      onClick={() => void handleGenerateCover()}
                      className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                      {generating ? 'Generating...' : 'Generate Cover'}
                    </button>
                  </div>
                ) : (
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
                      if (file) processUploadFile(file);
                    }}
                    className={`border-2 border-dashed rounded-xl p-5 text-center space-y-2 ${
                      dragActive ? 'border-indigo-500 bg-indigo-50/40' : 'border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    <Upload className="h-7 w-7 mx-auto text-indigo-500" />
                    <p className="text-xs font-medium">Drag &amp; drop image (JPG, PNG, WebP · up to 50 MB)</p>
                    <label className="inline-block px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs cursor-pointer">
                      Browse Files
                      <input
                        type="file"
                        accept="image/jpeg,image/jpg,image/png,image/webp"
                        className="hidden"
                        onChange={(e: ChangeEvent<HTMLInputElement>) => {
                          const file = e.target.files?.[0];
                          if (file) processUploadFile(file);
                        }}
                      />
                    </label>
                    {uploadError && <p className="text-xs text-rose-600">{uploadError}</p>}
                  </div>
                )}
              </div>
            )}

            {activeTool === 'adjust' && (
              <div className="space-y-3 text-xs">
                <div className="flex justify-between items-center">
                  <span className="font-semibold">Image Adjustments</span>
                  <button type="button" onClick={() => setAdjustments(DEFAULT_ADJ)} className="text-indigo-600 hover:underline">
                    Reset All
                  </button>
                </div>
                {(
                  [
                    ['brightness', 'Brightness', 50, 150],
                    ['contrast', 'Contrast', 50, 150],
                    ['saturate', 'Saturation', 0, 200],
                    ['blur', 'Blur (px)', 0, 12],
                    ['opacity', 'Opacity', 10, 100],
                  ] as const
                ).map(([key, label, min, max]) => (
                  <label key={key} className="block space-y-1">
                    <div className="flex justify-between">
                      <span>{label}</span>
                      <span>{adjustments[key]}</span>
                    </div>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      value={adjustments[key]}
                      onChange={(e) => setAdjustments({ ...adjustments, [key]: Number(e.target.value) })}
                      className="w-full"
                    />
                  </label>
                ))}
              </div>
            )}

            {activeTool === 'filters' && (
              <div className="grid grid-cols-2 gap-2">
                {FILTER_PRESETS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setActiveFilter(f.id);
                      setAdjustments({ ...DEFAULT_ADJ, ...f.adj });
                    }}
                    className={`p-2 rounded-lg border text-xs font-medium ${
                      activeFilter === f.id
                        ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {f.name}
                  </button>
                ))}
              </div>
            )}

            {activeTool === 'text' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-2">
                  <button type="button" onClick={() => addTextLayer('heading')} className="py-2 px-3 rounded-lg border text-xs font-bold text-left hover:bg-slate-50 dark:hover:bg-slate-800">
                    + Add Heading
                  </button>
                  <button type="button" onClick={() => addTextLayer('subheading')} className="py-2 px-3 rounded-lg border text-xs font-semibold text-left hover:bg-slate-50 dark:hover:bg-slate-800">
                    + Add Subheading
                  </button>
                  <button type="button" onClick={() => addTextLayer('body')} className="py-2 px-3 rounded-lg border text-xs text-left hover:bg-slate-50 dark:hover:bg-slate-800">
                    + Add Body Text
                  </button>
                </div>
                {selectedLayer?.type === 'text' && (
                  <div className="pt-3 border-t space-y-2 text-xs">
                    <input
                      className="input w-full text-xs"
                      value={selectedLayer.text}
                      onChange={(e) =>
                        setLayers((prev) =>
                          prev.map((l) => (l.id === selectedLayer.id && l.type === 'text' ? { ...l, text: e.target.value } : l))
                        )
                      }
                    />
                    <div className="flex items-center gap-2">
                      <span>Size:</span>
                      <input
                        type="range"
                        min={12}
                        max={72}
                        value={selectedLayer.fontSize}
                        onChange={(e) =>
                          setLayers((prev) =>
                            prev.map((l) => (l.id === selectedLayer.id && l.type === 'text' ? { ...l, fontSize: Number(e.target.value) } : l))
                          )
                        }
                        className="flex-1"
                      />
                      <input
                        type="color"
                        value={selectedLayer.color}
                        onChange={(e) =>
                          setLayers((prev) =>
                            prev.map((l) => (l.id === selectedLayer.id && l.type === 'text' ? { ...l, color: e.target.value } : l))
                          )
                        }
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTool === 'elements' && (
              <div className="grid grid-cols-1 gap-2">
                <button type="button" onClick={() => addShapeLayer('rect')} className="py-2 px-3 rounded-lg border text-xs text-left hover:bg-slate-50 dark:hover:bg-slate-800">
                  + Rectangle
                </button>
                <button type="button" onClick={() => addShapeLayer('circle')} className="py-2 px-3 rounded-lg border text-xs text-left hover:bg-slate-50 dark:hover:bg-slate-800">
                  + Circle
                </button>
                <button type="button" onClick={() => addShapeLayer('pill')} className="py-2 px-3 rounded-lg border text-xs text-left hover:bg-slate-50 dark:hover:bg-slate-800">
                  + Badge Pill
                </button>
              </div>
            )}

            {activeTool === 'background' && (
              <div className="space-y-3 text-xs">
                <div className="flex gap-2">
                  {(['solid', 'gradient'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setBgMode(m)}
                      className={`px-3 py-1.5 rounded border capitalize ${bgMode === m ? 'border-indigo-600 text-indigo-600' : ''}`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                {bgMode === 'solid' ? (
                  <label className="flex items-center gap-2">
                    <span>Color:</span>
                    <input type="color" value={bgColor} onChange={(e) => setBgColor(e.target.value)} />
                  </label>
                ) : (
                  <input
                    className="input w-full text-xs"
                    value={bgGradient}
                    onChange={(e) => setBgGradient(e.target.value)}
                  />
                )}
              </div>
            )}

            {activeTool === 'layers' && (
              <div className="space-y-2">
                {layers.length === 0 && <p className="text-xs text-slate-400">No layers yet.</p>}
                {[...layers].reverse().map((l) => (
                  <div
                    key={l.id}
                    onClick={() => setSelectedLayerId(l.id)}
                    className={`p-2 rounded-lg border text-xs flex items-center justify-between cursor-pointer ${
                      selectedLayerId === l.id ? 'border-indigo-600 bg-indigo-50/40 dark:bg-indigo-950/30' : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <span className="truncate font-medium">{l.name}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          commitLayers((prev) => prev.map((x) => (x.id === l.id ? { ...x, visible: !x.visible } : x)));
                        }}
                      >
                        {l.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 text-slate-400" />}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          commitLayers((prev) => prev.map((x) => (x.id === l.id ? { ...x, locked: !x.locked } : x)));
                        }}
                      >
                        {l.locked ? <Lock className="h-3.5 w-3.5 text-amber-500" /> : <Unlock className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          commitLayers((prev) => prev.filter((x) => x.id !== l.id));
                        }}
                        className="text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Center Editing Canvas */}
        <div className="lg:col-span-5 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Canvas · {format}</span>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => setZoom((z) => Math.max(60, z - 10))} className="p-1 rounded border bg-white dark:bg-slate-900">
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="w-10 text-center">{zoom}%</span>
              <button type="button" onClick={() => setZoom((z) => Math.min(140, z + 10))} className="p-1 rounded border bg-white dark:bg-slate-900">
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={() => setFullscreenOpen(true)} title="Fullscreen Preview" className="p-1 rounded border bg-white dark:bg-slate-900">
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center min-h-[360px] overflow-hidden">
            <div
              ref={canvasRef}
              onMouseMove={(e) => {
                if (!dragState.current || !canvasRef.current) return;
                const rect = canvasRef.current.getBoundingClientRect();
                const dx = ((e.clientX - dragState.current.startX) / rect.width) * 100;
                const dy = ((e.clientY - dragState.current.startY) / rect.height) * 100;
                const id = dragState.current.id;
                const nx = Math.max(0, Math.min(100, dragState.current.origX + dx));
                const ny = Math.max(0, Math.min(100, dragState.current.origY + dy));
                setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, x: nx, y: ny } : l)));
              }}
              onMouseUp={() => {
                dragState.current = null;
              }}
              onMouseLeave={() => {
                dragState.current = null;
              }}
              className={`relative w-full ${aspectClass} rounded-xl overflow-hidden shadow-lg select-none`}
              style={{
                transform: `scale(${zoom / 100})`,
                background: bgMode === 'solid' ? bgColor : bgGradient,
              }}
            >
              {layers.length === 0 && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400 text-xs gap-2">
                  <ImagePlus className="h-8 w-8 opacity-50" />
                  <span>Generate with AI or Upload Thumbnail</span>
                </div>
              )}

              {layers.map((layer) => {
                if (!layer.visible) return null;
                const isSelected = selectedLayerId === layer.id;
                return (
                  <div
                    key={layer.id}
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      setSelectedLayerId(layer.id);
                      if (layer.locked) return;
                      dragState.current = {
                        id: layer.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: layer.x,
                        origY: layer.y,
                      };
                    }}
                    style={{
                      left: `${layer.x}%`,
                      top: `${layer.y}%`,
                      transform: `translate(-50%, -50%) rotate(${layer.rotation}deg)`,
                    }}
                    className={`absolute cursor-move ${isSelected ? 'ring-2 ring-indigo-500' : ''}`}
                  >
                    {layer.type === 'image' && (
                      <img
                        src={layer.src}
                        alt={layer.name}
                        draggable={false}
                        style={{
                          transform: `scale(${(layer.scale / 100) * (layer.flipX ? -1 : 1)}, ${(layer.scale / 100) * (layer.flipY ? -1 : 1)})`,
                          filter: filterCss,
                          opacity: adjustments.opacity / 100,
                        }}
                        className="max-w-full max-h-full object-contain pointer-events-none"
                      />
                    )}
                    {layer.type === 'text' && (
                      <div
                        style={{
                          fontSize: `${layer.fontSize}px`,
                          fontFamily: layer.fontFamily,
                          fontWeight: layer.fontWeight,
                          color: layer.color,
                          WebkitTextStroke: layer.strokeWidth > 0 ? `${layer.strokeWidth}px ${layer.strokeColor}` : undefined,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {layer.text}
                      </div>
                    )}
                    {layer.type === 'shape' && (
                      <div
                        style={{
                          width: `${layer.width}px`,
                          height: `${layer.height}px`,
                          backgroundColor: layer.fill,
                          opacity: layer.opacity / 100,
                          borderRadius: layer.shape === 'circle' ? '9999px' : layer.shape === 'pill' ? '9999px' : '8px',
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Context-Sensitive Properties Panel */}
        <div className="lg:col-span-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {selectedLayer ? `Properties · ${selectedLayer.name}` : 'Properties'}
            </h3>
            {selectedLayer && (
              <button
                type="button"
                onClick={() => {
                  const id = selectedLayer.id;
                  commitLayers((prev) => prev.filter((l) => l.id !== id));
                  setSelectedLayerId(null);
                }}
                className="inline-flex items-center gap-1 text-xs text-rose-600 hover:underline"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </button>
            )}
          </div>
          {!selectedLayer ? (
            <p className="text-xs text-slate-400">Select a layer on the canvas to transform, resize, rotate, or customize it.</p>
          ) : selectedLayer.type === 'image' ? (
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span>Size ({selectedLayer.scale}%)</span>
                <input
                  type="range"
                  min={20}
                  max={250}
                  value={selectedLayer.scale}
                  onChange={(e) =>
                    setLayers((prev) =>
                      prev.map((l) => (l.id === selectedLayer.id && l.type === 'image' ? { ...l, scale: Number(e.target.value) } : l))
                    )
                  }
                  className="w-full"
                />
              </label>
              <label className="block space-y-1">
                <span>Rotation ({selectedLayer.rotation}°)</span>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  value={selectedLayer.rotation}
                  onChange={(e) =>
                    setLayers((prev) =>
                      prev.map((l) => (l.id === selectedLayer.id && l.type === 'image' ? { ...l, rotation: Number(e.target.value) } : l))
                    )
                  }
                  className="w-full"
                />
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    commitLayers((prev) =>
                      prev.map((l) => (l.id === selectedLayer.id && l.type === 'image' ? { ...l, flipX: !l.flipX } : l))
                    )
                  }
                  className="flex-1 py-1.5 rounded border flex items-center justify-center gap-1"
                >
                  <FlipHorizontal className="h-3.5 w-3.5" /> Flip H
                </button>
                <button
                  type="button"
                  onClick={() =>
                    commitLayers((prev) =>
                      prev.map((l) => (l.id === selectedLayer.id && l.type === 'image' ? { ...l, flipY: !l.flipY } : l))
                    )
                  }
                  className="flex-1 py-1.5 rounded border flex items-center justify-center gap-1"
                >
                  <FlipVertical className="h-3.5 w-3.5" /> Flip V
                </button>
              </div>
              <button
                type="button"
                onClick={() =>
                  commitLayers((prev) =>
                    prev.map((l) =>
                      l.id === selectedLayer.id && l.type === 'image'
                        ? { ...l, x: 50, y: 50, scale: 100, rotation: 0, flipX: false, flipY: false }
                        : l
                    )
                  )
                }
                className="w-full py-1.5 rounded border text-indigo-600"
              >
                <RotateCw className="h-3 w-3 inline mr-1" /> Center &amp; Reset
              </button>
            </div>
          ) : selectedLayer.type === 'shape' ? (
            <div className="space-y-3 text-xs">
              <label className="flex items-center gap-2">
                <span>Fill Color:</span>
                <input
                  type="color"
                  value={selectedLayer.fill}
                  onChange={(e) =>
                    setLayers((prev) =>
                      prev.map((l) => (l.id === selectedLayer.id && l.type === 'shape' ? { ...l, fill: e.target.value } : l))
                    )
                  }
                />
              </label>
              <label className="block space-y-1">
                <span>Opacity ({selectedLayer.opacity}%)</span>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={selectedLayer.opacity}
                  onChange={(e) =>
                    setLayers((prev) =>
                      prev.map((l) => (l.id === selectedLayer.id && l.type === 'shape' ? { ...l, opacity: Number(e.target.value) } : l))
                    )
                  }
                  className="w-full"
                />
              </label>
            </div>
          ) : (
            <p className="text-xs text-slate-400">Use the Text tool on the left to edit text content, size, and color.</p>
          )}
        </div>
      </div>

      {/* Asset Gallery */}
      {assets.length > 0 && (
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-3 overflow-x-auto">
          <span className="text-xs font-semibold text-slate-500 shrink-0">Assets:</span>
          {assets.map((src, i) => (
            <button
              key={i}
              type="button"
              onClick={() => addImageLayer(src, `Asset ${i + 1}`)}
              className="shrink-0 h-12 w-16 rounded border border-slate-200 dark:border-slate-700 overflow-hidden hover:ring-2 hover:ring-indigo-500"
              title="Click to add to canvas"
            >
              <img src={src} alt={`Asset ${i + 1}`} className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}

      {/* Fullscreen Preview Modal */}
      {fullscreenOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-6"
          onClick={() => setFullscreenOpen(false)}
        >
          <div
            className={`relative w-full ${aspectClass} max-h-[85vh] rounded-xl overflow-hidden shadow-2xl`}
            style={{ background: bgMode === 'solid' ? bgColor : bgGradient }}
            onClick={(e) => e.stopPropagation()}
          >
            {layers.map((layer) => {
              if (!layer.visible) return null;
              return (
                <div
                  key={layer.id}
                  style={{
                    left: `${layer.x}%`,
                    top: `${layer.y}%`,
                    transform: `translate(-50%, -50%) rotate(${layer.rotation}deg)`,
                  }}
                  className="absolute"
                >
                  {layer.type === 'image' && (
                    <img
                      src={layer.src}
                      alt={layer.name}
                      style={{
                        transform: `scale(${(layer.scale / 100) * (layer.flipX ? -1 : 1)}, ${(layer.scale / 100) * (layer.flipY ? -1 : 1)})`,
                        filter: filterCss,
                        opacity: adjustments.opacity / 100,
                      }}
                      className="max-w-full max-h-full object-contain"
                    />
                  )}
                  {layer.type === 'text' && (
                    <div
                      style={{
                        fontSize: `${layer.fontSize}px`,
                        fontFamily: layer.fontFamily,
                        fontWeight: layer.fontWeight,
                        color: layer.color,
                        WebkitTextStroke: layer.strokeWidth > 0 ? `${layer.strokeWidth}px ${layer.strokeColor}` : undefined,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {layer.text}
                    </div>
                  )}
                  {layer.type === 'shape' && (
                    <div
                      style={{
                        width: `${layer.width}px`,
                        height: `${layer.height}px`,
                        backgroundColor: layer.fill,
                        opacity: layer.opacity / 100,
                        borderRadius: layer.shape === 'circle' || layer.shape === 'pill' ? '9999px' : '8px',
                      }}
                    />
                  )}
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => setFullscreenOpen(false)}
              className="absolute top-3 right-3 px-3 py-1.5 rounded-lg bg-black/70 text-white text-xs font-medium hover:bg-black"
            >
              Close Preview
            </button>
          </div>
        </div>
      )}

      {/* Bottom Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
        >
          <ChevronLeft className="h-4 w-4" /> Back to Script Studio
        </button>
        <button
          type="button"
          onClick={async () => {
            if (layers.length > 0) {
              await exportComposite('png', false);
            }
            onContinue();
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium"
        >
          Continue to Video &amp; AI Captions <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
