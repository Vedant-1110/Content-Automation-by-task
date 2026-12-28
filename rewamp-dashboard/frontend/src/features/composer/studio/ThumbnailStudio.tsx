import { useCallback, useEffect, useRef, useState } from 'react';
import * as fabric from 'fabric';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  Circle,
  Copy,
  Download,
  Eye,
  EyeOff,
  FlipHorizontal,
  FlipVertical,
  Image as ImageIcon,
  Italic,
  Layers,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  Redo2,
  RotateCcw,
  Save,
  Shield,
  Sliders,
  Square,
  Star,
  Trash2,
  Triangle,
  Type,
  Underline,
  Undo2,
  Unlock,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '../../../components/ui';

export interface ThumbnailStudioProps {
  imageUrl: string;
  baseImageUrl?: string;
  width: number;
  height: number;
  platform: string;
  formatLabel: string;
  safeZoneLabel?: string;
  initialHeadline?: string;
  initialProjectJson?: string;
  onSave: (result: { thumbnailUrl: string; projectJson: string }) => void;
  onClose?: () => void;
}

type ToolTab = 'text' | 'adjust' | 'bg' | 'shapes' | 'crop';
type SaveStatus = 'saved' | 'unsaved' | 'saving';

interface LayerItem {
  id: string;
  name: string;
  type: string;
  visible: boolean;
  locked: boolean;
}

const THUMBNAIL_FONTS = [
  'Inter',
  'Poppins',
  'Montserrat',
  'Anton',
  'Bebas Neue',
  'Oswald',
  'Roboto',
  'Noto Sans Devanagari',
  'Noto Sans Gujarati',
];

function uid(): string {
  return `layer_${Math.random().toString(36).slice(2, 9)}`;
}

export function ThumbnailStudio({
  imageUrl,
  baseImageUrl,
  width,
  height,
  platform,
  formatLabel,
  safeZoneLabel,
  initialHeadline,
  initialProjectJson,
  onSave,
  onClose,
}: ThumbnailStudioProps) {
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const fabricRef = useRef<fabric.Canvas | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const historyRef = useRef<string[]>([]);
  const historyIdxRef = useRef<number>(-1);
  const isRestoringRef = useRef(false);

  const [activeTab, setActiveTab] = useState<ToolTab>('text');
  const [expanded, setExpanded] = useState(false);
  const [showSafeZone, setShowSafeZone] = useState(true);
  const [previewOriginal, setPreviewOriginal] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [exporting, setExporting] = useState(false);
  const [bgColor, setBgColor] = useState('#111827');

  const [layers, setLayers] = useState<LayerItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedType, setSelectedType] = useState<string | null>(null);

  // Contextual Text state
  const [textProps, setTextProps] = useState({
    text: '',
    fontFamily: 'Inter',
    fontSize: 64,
    fontWeight: '700',
    fill: '#FFFFFF',
    stroke: '#000000',
    strokeWidth: 0,
    backgroundColor: '',
    textAlign: 'left',
    charSpacing: 0,
    lineHeight: 1.15,
    opacity: 1,
    bold: true,
    italic: false,
    underline: false,
  });

  // Contextual Image adjustment state
  const [imgAdjust, setImgAdjust] = useState({
    brightness: 0,
    contrast: 0,
    saturation: 0,
    blur: 0,
    grayscale: false,
    opacity: 1,
  });

  // Contextual Shape state
  const [shapeProps, setShapeProps] = useState({
    fill: '#6845D9',
    stroke: '#FFFFFF',
    strokeWidth: 0,
    opacity: 1,
  });

  const syncLayersFromCanvas = useCallback(() => {
    const c = fabricRef.current;
    if (!c) return;
    const objs = c.getObjects();
    const list: LayerItem[] = objs
      .map((obj, idx) => {
        const anyObj = obj as fabric.FabricObject & { data?: { id?: string; name?: string } };
        if (!anyObj.data) anyObj.data = {};
        if (!anyObj.data.id) anyObj.data.id = uid();
        const type = obj.type || 'object';
        const defaultName =
          type === 'i-text' || type === 'textbox'
            ? ((obj as fabric.IText).text || 'Text').slice(0, 18)
            : type === 'image'
              ? idx === 0
                ? 'Background Image'
                : 'Image Layer'
              : `${type.charAt(0).toUpperCase()}${type.slice(1)}`;
        return {
          id: anyObj.data.id,
          name: anyObj.data.name || defaultName,
          type,
          visible: obj.visible !== false,
          locked: Boolean(obj.lockMovementX && obj.lockMovementY),
        };
      })
      .reverse();
    setLayers(list);
  }, []);

  const pushHistory = useCallback(() => {
    const c = fabricRef.current;
    if (!c || isRestoringRef.current) return;
    const json = JSON.stringify(c.toObject(['data']));
    const next = historyRef.current.slice(0, historyIdxRef.current + 1);
    if (next[next.length - 1] === json) return;
    next.push(json);
    if (next.length > 40) next.shift();
    historyRef.current = next;
    historyIdxRef.current = next.length - 1;
    setSaveStatus('unsaved');
  }, []);

  const syncSelectionState = useCallback(() => {
    const c = fabricRef.current;
    if (!c) return;
    const active = c.getActiveObject() as
      | (fabric.FabricObject & { data?: { id?: string } })
      | undefined;
    if (!active) {
      setSelectedId(null);
      setSelectedType(null);
      return;
    }
    setSelectedId(active.data?.id || null);
    setSelectedType(active.type || null);

    if (active.type === 'i-text' || active.type === 'textbox') {
      const t = active as fabric.IText;
      setTextProps({
        text: t.text || '',
        fontFamily: t.fontFamily || 'Inter',
        fontSize: Number(t.fontSize || 64),
        fontWeight: String(t.fontWeight || '700'),
        fill: String(t.fill || '#FFFFFF'),
        stroke: String(t.stroke || '#000000'),
        strokeWidth: Number(t.strokeWidth || 0),
        backgroundColor: String(t.backgroundColor || ''),
        textAlign: String(t.textAlign || 'left'),
        charSpacing: Number(t.charSpacing || 0),
        lineHeight: Number(t.lineHeight || 1.15),
        opacity: Number(t.opacity ?? 1),
        bold: t.fontWeight === 'bold' || Number(t.fontWeight) >= 700,
        italic: t.fontStyle === 'italic',
        underline: Boolean(t.underline),
      });
    } else if (active.type === 'image') {
      setImgAdjust((prev) => ({ ...prev, opacity: Number(active.opacity ?? 1) }));
    } else {
      setShapeProps({
        fill: String(active.fill || '#6845D9'),
        stroke: String(active.stroke || '#FFFFFF'),
        strokeWidth: Number(active.strokeWidth || 0),
        opacity: Number(active.opacity ?? 1),
      });
    }
  }, []);

  // Initialize Fabric canvas
  useEffect(() => {
    if (!canvasElRef.current) return;
    const c = new fabric.Canvas(canvasElRef.current, {
      width,
      height,
      backgroundColor: bgColor,
      preserveObjectStacking: true,
    });
    fabricRef.current = c;

    const handleModified = () => {
      syncLayersFromCanvas();
      syncSelectionState();
      pushHistory();
    };
    const handleSelection = () => syncSelectionState();

    c.on('object:modified', handleModified);
    c.on('object:added', handleModified);
    c.on('object:removed', handleModified);
    c.on('selection:created', handleSelection);
    c.on('selection:updated', handleSelection);
    c.on('selection:cleared', handleSelection);
    c.on('text:editing:entered', (opt) => {
      const target = opt.target as (fabric.IText & { hiddenTextarea?: HTMLTextAreaElement }) | undefined;
      if (target?.hiddenTextarea) {
        target.hiddenTextarea.style.position = 'fixed';
        target.hiddenTextarea.style.top = '0px';
        target.hiddenTextarea.style.left = '0px';
        target.hiddenTextarea.style.width = '1px';
        target.hiddenTextarea.style.height = '1px';
        target.hiddenTextarea.style.opacity = '0';
      }
    });
    c.on('text:changed', (opt) => {
      const target = opt.target as fabric.IText | undefined;
      if (target) {
        setTextProps((prev) => ({ ...prev, text: target.text || '' }));
      }
    });

    const loadInitial = async () => {
      isRestoringRef.current = true;
      try {
        if (initialProjectJson) {
          const parsed = JSON.parse(initialProjectJson);
          await c.loadFromJSON(parsed);
          c.renderAll();
        } else {
          const src = baseImageUrl || imageUrl;
          if (src) {
            const img = await fabric.FabricImage.fromURL(src, { crossOrigin: 'anonymous' });
            const scale = Math.max(width / (img.width || width), height / (img.height || height));
            img.set({
              left: width / 2,
              top: height / 2,
              originX: 'center',
              originY: 'center',
              scaleX: scale,
              scaleY: scale,
              lockMovementX: true,
              lockMovementY: true,
              selectable: true,
            });
            (img as fabric.FabricObject & { data?: { id: string; name: string } }).data = {
              id: uid(),
              name: 'Background Image',
            };
            c.add(img);
          }

          if (initialHeadline?.trim()) {
            const headline = new fabric.IText(initialHeadline.trim(), {
              left: Math.round(width * 0.08),
              top: Math.round(height * 0.12),
              fontFamily: 'Inter',
              fontSize: Math.round(width * 0.055),
              fontWeight: '700',
              fill: '#FFFFFF',
              stroke: '#000000',
              strokeWidth: 4,
              shadow: new fabric.Shadow({ color: 'rgba(0,0,0,0.65)', blur: 12, offsetX: 0, offsetY: 4 }),
            });
            (headline as fabric.FabricObject & { data?: { id: string; name: string } }).data = {
              id: uid(),
              name: 'Headline',
            };
            c.add(headline);
          }
          c.renderAll();
        }
      } catch (err) {
        console.warn('[ThumbnailStudio] Failed to load initial canvas:', err);
      } finally {
        isRestoringRef.current = false;
        syncLayersFromCanvas();
        const snap = JSON.stringify(c.toObject(['data']));
        historyRef.current = [snap];
        historyIdxRef.current = 0;
        setSaveStatus('saved');
      }
    };

    void loadInitial();

    return () => {
      c.dispose();
      fabricRef.current = null;
    };
  }, [width, height]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fit canvas preview to container
  const fitToScreen = useCallback(() => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const availW = Math.max(240, rect.width - 32);
    const availH = Math.max(180, rect.height - 32);
    const nextZoom = Math.min(availW / width, availH / height, 1);
    setZoom(Number(nextZoom.toFixed(2)));
  }, [width, height]);

  useEffect(() => {
    fitToScreen();
    window.addEventListener('resize', fitToScreen);
    return () => window.removeEventListener('resize', fitToScreen);
  }, [fitToScreen, expanded]);

  // Undo / Redo
  const handleUndo = useCallback(async () => {
    const c = fabricRef.current;
    if (!c || historyIdxRef.current <= 0) return;
    isRestoringRef.current = true;
    historyIdxRef.current -= 1;
    await c.loadFromJSON(JSON.parse(historyRef.current[historyIdxRef.current]));
    c.renderAll();
    isRestoringRef.current = false;
    syncLayersFromCanvas();
    syncSelectionState();
  }, [syncLayersFromCanvas, syncSelectionState]);

  const handleRedo = useCallback(async () => {
    const c = fabricRef.current;
    if (!c || historyIdxRef.current >= historyRef.current.length - 1) return;
    isRestoringRef.current = true;
    historyIdxRef.current += 1;
    await c.loadFromJSON(JSON.parse(historyRef.current[historyIdxRef.current]));
    c.renderAll();
    isRestoringRef.current = false;
    syncLayersFromCanvas();
    syncSelectionState();
  }, [syncLayersFromCanvas, syncSelectionState]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      const c = fabricRef.current;
      if (!c) return;
      const active = c.getActiveObject();
      if (active && (active as fabric.IText).isEditing) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) void handleRedo();
        else void handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        void handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && active) {
        e.preventDefault();
        void active.clone().then((cloned: fabric.FabricObject) => {
          cloned.set({ left: (active.left || 0) + 24, top: (active.top || 0) + 24 });
          c.add(cloned);
          c.setActiveObject(cloned);
          c.renderAll();
        });
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && active) {
        e.preventDefault();
        c.remove(active);
        c.discardActiveObject();
        c.renderAll();
      } else if (e.key === 'Escape') {
        c.discardActiveObject();
        c.renderAll();
      } else if (active && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 2;
        if (e.key === 'ArrowUp') active.set('top', (active.top || 0) - step);
        if (e.key === 'ArrowDown') active.set('top', (active.top || 0) + step);
        if (e.key === 'ArrowLeft') active.set('left', (active.left || 0) - step);
        if (e.key === 'ArrowRight') active.set('left', (active.left || 0) + step);
        active.setCoords();
        c.renderAll();
        pushHistory();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, pushHistory]);

  // Add Text
  const addText = (preset: 'headline' | 'subheading' | 'body') => {
    const c = fabricRef.current;
    if (!c) return;
    const cfg =
      preset === 'headline'
        ? { text: 'YOUR HEADLINE', size: Math.round(width * 0.055), weight: '700' }
        : preset === 'subheading'
          ? { text: 'Subheading text', size: Math.round(width * 0.035), weight: '600' }
          : { text: 'Body text', size: Math.round(width * 0.025), weight: '400' };

    const t = new fabric.IText(cfg.text, {
      left: Math.round(width * 0.1),
      top: Math.round(height * 0.2),
      fontFamily: 'Inter',
      fontSize: cfg.size,
      fontWeight: cfg.weight,
      fill: '#FFFFFF',
      stroke: '#000000',
      strokeWidth: preset === 'headline' ? 3 : 0,
    });
    (t as fabric.FabricObject & { data?: { id: string; name: string } }).data = {
      id: uid(),
      name: preset.charAt(0).toUpperCase() + preset.slice(1),
    };
    c.add(t);
    c.setActiveObject(t);
    c.renderAll();
  };

  // Update selected Text
  const updateSelectedText = (patch: Partial<typeof textProps>) => {
    const c = fabricRef.current;
    const active = c?.getActiveObject() as fabric.IText | undefined;
    if (!c || !active || (active.type !== 'i-text' && active.type !== 'textbox')) return;
    const next = { ...textProps, ...patch };
    setTextProps(next);
    active.set({
      text: next.text,
      fontFamily: next.fontFamily,
      fontSize: next.fontSize,
      fontWeight: next.bold ? '700' : '400',
      fontStyle: next.italic ? 'italic' : 'normal',
      underline: next.underline,
      fill: next.fill,
      stroke: next.stroke,
      strokeWidth: next.strokeWidth,
      backgroundColor: next.backgroundColor || undefined,
      textAlign: next.textAlign as 'left' | 'center' | 'right',
      charSpacing: next.charSpacing,
      lineHeight: next.lineHeight,
      opacity: next.opacity,
    });
    c.renderAll();
    pushHistory();
  };

  // Apply Image Adjustments
  const applyImageAdjustments = (patch: Partial<typeof imgAdjust>) => {
    const c = fabricRef.current;
    if (!c) return;
    const target =
      (c.getActiveObject()?.type === 'image'
        ? (c.getActiveObject() as fabric.FabricImage)
        : (c.getObjects().find((o) => o.type === 'image') as fabric.FabricImage | undefined));
    if (!target) return;

    const next = { ...imgAdjust, ...patch };
    setImgAdjust(next);

    const filters: fabric.filters.BaseFilter<string, Record<string, unknown>, Record<string, unknown>>[] = [];
    if (next.brightness !== 0) filters.push(new fabric.filters.Brightness({ brightness: next.brightness }));
    if (next.contrast !== 0) filters.push(new fabric.filters.Contrast({ contrast: next.contrast }));
    if (next.saturation !== 0) filters.push(new fabric.filters.Saturation({ saturation: next.saturation }));
    if (next.blur > 0) filters.push(new fabric.filters.Blur({ blur: next.blur }));
    if (next.grayscale) filters.push(new fabric.filters.Grayscale());

    target.filters = filters;
    target.set('opacity', next.opacity);
    target.applyFilters();
    c.renderAll();
    pushHistory();
  };

  const resetAllAdjustments = () => {
    applyImageAdjustments({
      brightness: 0,
      contrast: 0,
      saturation: 0,
      blur: 0,
      grayscale: false,
      opacity: 1,
    });
  };

  // Add Shapes
  const addShape = (kind: 'rect' | 'rounded' | 'circle' | 'triangle' | 'line' | 'star') => {
    const c = fabricRef.current;
    if (!c) return;
    let obj: fabric.FabricObject;
    const common = { left: width * 0.4, top: height * 0.4, fill: '#6845D9', stroke: '#FFFFFF', strokeWidth: 0 };
    if (kind === 'rect') obj = new fabric.Rect({ ...common, width: 220, height: 140 });
    else if (kind === 'rounded') obj = new fabric.Rect({ ...common, width: 240, height: 120, rx: 24, ry: 24 });
    else if (kind === 'circle') obj = new fabric.Circle({ ...common, radius: 80 });
    else if (kind === 'triangle') obj = new fabric.Triangle({ ...common, width: 180, height: 160 });
    else if (kind === 'line') obj = new fabric.Rect({ ...common, width: 260, height: 8, rx: 4, ry: 4 });
    else {
      const pts = Array.from({ length: 10 }, (_, i) => {
        const r = i % 2 === 0 ? 80 : 36;
        const a = (Math.PI / 5) * i - Math.PI / 2;
        return { x: Math.cos(a) * r, y: Math.sin(a) * r };
      });
      obj = new fabric.Polygon(pts, { ...common });
    }
    (obj as fabric.FabricObject & { data?: { id: string; name: string } }).data = {
      id: uid(),
      name: kind.charAt(0).toUpperCase() + kind.slice(1),
    };
    c.add(obj);
    c.setActiveObject(obj);
    c.renderAll();
  };

  // Upload custom logo/sticker
  const handleLogoUpload = (file: File) => {
    const c = fabricRef.current;
    if (!c) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      const img = await fabric.FabricImage.fromURL(dataUrl);
      const maxDim = Math.min(width, height) * 0.3;
      const scale = Math.min(maxDim / (img.width || maxDim), maxDim / (img.height || maxDim), 1);
      img.set({ left: width * 0.4, top: height * 0.4, scaleX: scale, scaleY: scale });
      (img as fabric.FabricObject & { data?: { id: string; name: string } }).data = {
        id: uid(),
        name: file.name.slice(0, 18),
      };
      c.add(img);
      c.setActiveObject(img);
      c.renderAll();
    };
    reader.readAsDataURL(file);
  };

  // Export PNG/JPG
  const exportDataUrl = (format: 'png' | 'jpeg', quality = 0.92): string | null => {
    const c = fabricRef.current;
    if (!c) return null;
    c.discardActiveObject();
    c.renderAll();
    return c.toDataURL({ format, quality, multiplier: 1 });
  };

  const handleDownload = (format: 'png' | 'jpeg') => {
    const dataUrl = exportDataUrl(format, 0.92);
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `thumbnail-${platform}.${format === 'jpeg' ? 'jpg' : 'png'}`;
    a.click();
  };

  // Save to backend media storage & update draft
  const handleSaveProject = async () => {
    const c = fabricRef.current;
    if (!c) return;
    setSaveStatus('saving');
    setExporting(true);
    try {
      const dataUrl = exportDataUrl('png', 1);
      if (!dataUrl) throw new Error('Failed to render thumbnail.');
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const form = new FormData();
      form.append('file', blob, `thumbnail-${Date.now()}.png`);
      const token = localStorage.getItem('rewamp_token');
      const uploadRes = await fetch('/api/media/upload', {
        method: 'POST',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: form,
      });
      if (!uploadRes.ok) throw new Error('Upload failed');
      const uploaded = (await uploadRes.json()) as { url?: string };
      if (!uploaded.url) throw new Error('Missing uploaded URL');
      const projectJson = JSON.stringify(c.toObject(['data']));
      onSave({ thumbnailUrl: uploaded.url, projectJson });
      setSaveStatus('saved');
    } catch (err) {
      console.error('[ThumbnailStudio] Save failed:', err);
      setSaveStatus('unsaved');
    } finally {
      setExporting(false);
    }
  };

  const wrapperClass = expanded
    ? 'fixed inset-0 z-50 bg-[var(--qs-surface)] flex flex-col'
    : 'rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] flex flex-col overflow-hidden';

  return (
    <div className={wrapperClass}>
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[var(--qs-divider)] bg-[var(--qs-raised)]/40">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold text-[var(--qs-text)] mr-2">Thumbnail Studio</span>
          <Button variant="ghost" size="sm" onClick={() => void handleUndo()} title="Undo (Ctrl+Z)">
            <Undo2 className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void handleRedo()} title="Redo (Ctrl+Y)">
            <Redo2 className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="sm" onClick={resetAllAdjustments} title="Reset adjustments">
            <RotateCcw className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant={previewOriginal ? 'primary' : 'ghost'}
            size="sm"
            onClick={() => setPreviewOriginal((p) => !p)}
            title="Preview original image"
          >
            <Eye className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant={showSafeZone ? 'primary' : 'ghost'}
            size="sm"
            onClick={() => setShowSafeZone((s) => !s)}
            title="Toggle safe-zone guide"
          >
            <Shield className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="sm" onClick={fitToScreen} title="Fit to screen">
            Fit
          </Button>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-[var(--qs-text-secondary)] mr-1">
            {saveStatus === 'saving' ? 'Saving...' : saveStatus === 'unsaved' ? 'Unsaved' : 'Saved'}
          </span>
          <Button
            variant="secondary"
            size="sm"
            icon={<Download className="h-3.5 w-3.5" />}
            onClick={() => handleDownload('png')}
          >
            PNG
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => handleDownload('jpeg')}
          >
            JPG
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={exporting}
            icon={<Save className="h-3.5 w-3.5" />}
            onClick={() => void handleSaveProject()}
          >
            Save
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setExpanded((e) => !e)}
            title={expanded ? 'Collapse editor' : 'Expand editor'}
          >
            {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </Button>
          {onClose && (
            <Button variant="ghost" size="sm" onClick={onClose}>
              Done
            </Button>
          )}
        </div>
      </div>

      {/* Main 3-Panel Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)_240px] flex-1 min-h-[460px]">
        {/* Left Panel: Editing Tools */}
        <div className="border-r border-[var(--qs-divider)] p-3 space-y-3 overflow-y-auto max-h-[560px]">
          <div className="grid grid-cols-5 gap-1">
            {(
              [
                ['text', Type, 'Text'],
                ['adjust', Sliders, 'Adjust'],
                ['bg', ImageIcon, 'BG'],
                ['shapes', Square, 'Shapes'],
                ['crop', Layers, 'Fit'],
              ] as const
            ).map(([id, Icon, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex flex-col items-center gap-0.5 py-1.5 rounded text-[10px] font-medium ${
                  activeTab === id
                    ? 'bg-[#6845D9] text-white'
                    : 'text-[var(--qs-text-secondary)] hover:bg-[var(--qs-raised)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          {activeTab === 'text' && (
            <div className="space-y-2">
              <Button variant="secondary" size="sm" className="w-full" onClick={() => addText('headline')}>
                + Add Headline
              </Button>
              <Button variant="secondary" size="sm" className="w-full" onClick={() => addText('subheading')}>
                + Add Subheading
              </Button>
              <Button variant="ghost" size="sm" className="w-full" onClick={() => addText('body')}>
                + Add Body Text
              </Button>
            </div>
          )}

          {activeTab === 'adjust' && (
            <div className="space-y-2.5 text-xs">
              {(
                [
                  ['Brightness', 'brightness', -0.5, 0.5, 0.02],
                  ['Contrast', 'contrast', -0.5, 0.5, 0.02],
                  ['Saturation', 'saturation', -1, 1, 0.05],
                  ['Blur', 'blur', 0, 0.5, 0.02],
                  ['Opacity', 'opacity', 0.1, 1, 0.05],
                ] as const
              ).map(([label, key, min, max, step]) => (
                <label key={key} className="block space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span>{label}</span>
                    <span>{Number(imgAdjust[key]).toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={min}
                    max={max}
                    step={step}
                    value={Number(imgAdjust[key])}
                    onChange={(e) => applyImageAdjustments({ [key]: Number(e.target.value) })}
                    className="w-full accent-[#6845D9]"
                  />
                </label>
              ))}
              <label className="flex items-center gap-2 text-[11px]">
                <input
                  type="checkbox"
                  checked={imgAdjust.grayscale}
                  onChange={(e) => applyImageAdjustments({ grayscale: e.target.checked })}
                />
                Grayscale
              </label>
              <Button variant="ghost" size="sm" className="w-full" onClick={resetAllAdjustments}>
                Reset All Adjustments
              </Button>
            </div>
          )}

          {activeTab === 'bg' && (
            <div className="space-y-2 text-xs">
              <label className="block space-y-1">
                <span className="text-[11px]">Background Color</span>
                <input
                  type="color"
                  value={bgColor}
                  onChange={(e) => {
                    setBgColor(e.target.value);
                    if (fabricRef.current) {
                      fabricRef.current.backgroundColor = e.target.value;
                      fabricRef.current.renderAll();
                      pushHistory();
                    }
                  }}
                  className="h-8 w-full rounded cursor-pointer"
                />
              </label>
            </div>
          )}

          {activeTab === 'shapes' && (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-1.5">
                <Button variant="secondary" size="sm" onClick={() => addShape('rect')} title="Rectangle">
                  <Square className="h-3.5 w-3.5" />
                </Button>
                <Button variant="secondary" size="sm" onClick={() => addShape('circle')} title="Circle">
                  <Circle className="h-3.5 w-3.5" />
                </Button>
                <Button variant="secondary" size="sm" onClick={() => addShape('triangle')} title="Triangle">
                  <Triangle className="h-3.5 w-3.5" />
                </Button>
                <Button variant="secondary" size="sm" onClick={() => addShape('line')} title="Line">
                  <Minus className="h-3.5 w-3.5" />
                </Button>
                <Button variant="secondary" size="sm" onClick={() => addShape('star')} title="Star">
                  <Star className="h-3.5 w-3.5" />
                </Button>
                <Button variant="secondary" size="sm" onClick={() => addShape('rounded')} title="Pill">
                  Pill
                </Button>
              </div>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/webp,image/jpeg"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleLogoUpload(f);
                  e.target.value = '';
                }}
              />
              <Button
                variant="secondary"
                size="sm"
                className="w-full"
                icon={<Upload className="h-3.5 w-3.5" />}
                onClick={() => logoInputRef.current?.click()}
              >
                Upload Logo / PNG
              </Button>
            </div>
          )}

          {activeTab === 'crop' && (
            <div className="space-y-2">
              <Button
                variant="secondary"
                size="sm"
                className="w-full"
                onClick={() => {
                  const c = fabricRef.current;
                  const img = c?.getObjects().find((o) => o.type === 'image') as fabric.FabricImage | undefined;
                  if (!c || !img) return;
                  const scale = Math.min(width / (img.width || width), height / (img.height || height));
                  img.set({ left: width / 2, top: height / 2, scaleX: scale, scaleY: scale });
                  c.renderAll();
                  pushHistory();
                }}
              >
                Fit Image
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="w-full"
                onClick={() => {
                  const c = fabricRef.current;
                  const img = c?.getObjects().find((o) => o.type === 'image') as fabric.FabricImage | undefined;
                  if (!c || !img) return;
                  const scale = Math.max(width / (img.width || width), height / (img.height || height));
                  img.set({ left: width / 2, top: height / 2, scaleX: scale, scaleY: scale });
                  c.renderAll();
                  pushHistory();
                }}
              >
                Fill Canvas
              </Button>
            </div>
          )}
        </div>

        {/* Center Panel: Interactive Canvas */}
        <div
          ref={containerRef}
          className="relative flex items-center justify-center bg-slate-100 dark:bg-slate-950 overflow-hidden p-4 min-w-0"
        >
          {previewOriginal ? (
            <img
              src={baseImageUrl || imageUrl}
              alt="Original thumbnail"
              style={{ width: width * zoom, height: height * zoom }}
              className="object-contain shadow-lg rounded"
            />
          ) : (
            <div
              className="relative shadow-xl"
              style={{
                width: width * zoom,
                height: height * zoom,
              }}
            >
              <div
                style={{
                  width,
                  height,
                  transform: `scale(${zoom})`,
                  transformOrigin: 'top left',
                }}
              >
                <canvas ref={canvasElRef} />
              </div>
              {showSafeZone && (
                <div className="pointer-events-none absolute inset-[8%] border border-dashed border-amber-400/80 rounded">
                  <span className="absolute -top-4 left-1 text-[9px] font-medium text-amber-500 bg-black/60 px-1 rounded">
                    {safeZoneLabel || 'Safe Zone'}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Panel: Contextual Properties & Layers */}
        <div className="border-l border-[var(--qs-divider)] p-3 space-y-4 overflow-y-auto overflow-x-hidden min-w-0 max-h-[560px] text-xs">
          {(selectedType === 'i-text' || selectedType === 'textbox') && (
            <div className="space-y-2.5">
              <div className="font-semibold text-[11px] uppercase tracking-wider text-[var(--qs-text-secondary)]">
                Text Properties
              </div>
              <textarea
                rows={2}
                value={textProps.text}
                onChange={(e) => updateSelectedText({ text: e.target.value })}
                className="w-full rounded border border-[var(--qs-input-border)] bg-[var(--qs-surface)] p-1.5 text-xs"
              />
              <select
                value={textProps.fontFamily}
                onChange={(e) => updateSelectedText({ fontFamily: e.target.value })}
                className="w-full h-8 rounded border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2 text-xs"
              >
                {THUMBNAIL_FONTS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-0.5">
                  <span className="text-[10px]">Size</span>
                  <input
                    type="number"
                    min={12}
                    max={300}
                    value={textProps.fontSize}
                    onChange={(e) => updateSelectedText({ fontSize: Number(e.target.value) })}
                    className="w-full h-8 rounded border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px]">Color</span>
                  <input
                    type="color"
                    value={textProps.fill}
                    onChange={(e) => updateSelectedText({ fill: e.target.value })}
                    className="w-full h-8 rounded cursor-pointer"
                  />
                </label>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  variant={textProps.bold ? 'primary' : 'ghost'}
                  size="sm"
                  onClick={() => updateSelectedText({ bold: !textProps.bold })}
                >
                  <Bold className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant={textProps.italic ? 'primary' : 'ghost'}
                  size="sm"
                  onClick={() => updateSelectedText({ italic: !textProps.italic })}
                >
                  <Italic className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant={textProps.underline ? 'primary' : 'ghost'}
                  size="sm"
                  onClick={() => updateSelectedText({ underline: !textProps.underline })}
                >
                  <Underline className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant={textProps.textAlign === 'left' ? 'primary' : 'ghost'}
                  size="sm"
                  onClick={() => updateSelectedText({ textAlign: 'left' })}
                >
                  <AlignLeft className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant={textProps.textAlign === 'center' ? 'primary' : 'ghost'}
                  size="sm"
                  onClick={() => updateSelectedText({ textAlign: 'center' })}
                >
                  <AlignCenter className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant={textProps.textAlign === 'right' ? 'primary' : 'ghost'}
                  size="sm"
                  onClick={() => updateSelectedText({ textAlign: 'right' })}
                >
                  <AlignRight className="h-3.5 w-3.5" />
                </Button>
              </div>
              <label className="block space-y-0.5">
                <span className="text-[10px]">Outline ({textProps.strokeWidth}px)</span>
                <input
                  type="range"
                  min={0}
                  max={12}
                  value={textProps.strokeWidth}
                  onChange={(e) => updateSelectedText({ strokeWidth: Number(e.target.value) })}
                  className="w-full accent-[#6845D9]"
                />
              </label>
            </div>
          )}

          {selectedType === 'image' && (
            <div className="space-y-2">
              <div className="font-semibold text-[11px] uppercase tracking-wider text-[var(--qs-text-secondary)]">
                Image Transform
              </div>
              <div className="flex gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const c = fabricRef.current;
                    const a = c?.getActiveObject();
                    if (c && a) {
                      a.set('flipX', !a.flipX);
                      c.renderAll();
                      pushHistory();
                    }
                  }}
                >
                  <FlipHorizontal className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const c = fabricRef.current;
                    const a = c?.getActiveObject();
                    if (c && a) {
                      a.set('flipY', !a.flipY);
                      c.renderAll();
                      pushHistory();
                    }
                  }}
                >
                  <FlipVertical className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}

          {selectedType && selectedType !== 'i-text' && selectedType !== 'textbox' && selectedType !== 'image' && (
            <div className="space-y-2">
              <div className="font-semibold text-[11px] uppercase tracking-wider text-[var(--qs-text-secondary)]">
                Shape Properties
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-0.5">
                  <span className="text-[10px]">Fill</span>
                  <input
                    type="color"
                    value={shapeProps.fill}
                    onChange={(e) => {
                      const c = fabricRef.current;
                      const a = c?.getActiveObject();
                      if (c && a) {
                        setShapeProps((p) => ({ ...p, fill: e.target.value }));
                        a.set('fill', e.target.value);
                        c.renderAll();
                        pushHistory();
                      }
                    }}
                    className="w-full h-8 rounded cursor-pointer"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px]">Opacity</span>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={shapeProps.opacity}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      const c = fabricRef.current;
                      const a = c?.getActiveObject();
                      if (c && a) {
                        setShapeProps((p) => ({ ...p, opacity: val }));
                        a.set('opacity', val);
                        c.renderAll();
                        pushHistory();
                      }
                    }}
                    className="w-full accent-[#6845D9]"
                  />
                </label>
              </div>
            </div>
          )}

          {!selectedType && (
            <div className="space-y-1 text-[11px] text-[var(--qs-text-secondary)]">
              <div className="font-semibold uppercase tracking-wider">Canvas</div>
              <div>Platform: {platform}</div>
              <div>Format: {formatLabel}</div>
              <div>
                Dimensions: {width} × {height}
              </div>
            </div>
          )}

          {/* Layers Panel */}
          <div className="space-y-1.5 pt-2 border-t border-[var(--qs-divider)]">
            <div className="font-semibold text-[11px] uppercase tracking-wider text-[var(--qs-text-secondary)]">
              Layers ({layers.length})
            </div>
            <div className="space-y-1">
              {layers.map((layer) => (
                <div
                  key={layer.id}
                  onClick={() => {
                    const c = fabricRef.current;
                    const obj = c?.getObjects().find((o) => (o as fabric.FabricObject & { data?: { id?: string } }).data?.id === layer.id);
                    if (c && obj) {
                      c.setActiveObject(obj);
                      c.renderAll();
                    }
                  }}
                  className={`flex items-center justify-between gap-1 px-2 py-1 rounded cursor-pointer border ${
                    selectedId === layer.id
                      ? 'border-[#6845D9] bg-[#6845D9]/10'
                      : 'border-transparent hover:bg-[var(--qs-raised)]'
                  }`}
                >
                  <span className="truncate text-[11px]">{layer.name}</span>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const c = fabricRef.current;
                        const obj = c?.getObjects().find((o) => (o as fabric.FabricObject & { data?: { id?: string } }).data?.id === layer.id);
                        if (c && obj) {
                          c.bringObjectForward(obj);
                          c.renderAll();
                          syncLayersFromCanvas();
                          pushHistory();
                        }
                      }}
                      className="p-0.5 hover:text-[var(--qs-text)]"
                      title="Bring forward"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const c = fabricRef.current;
                        const obj = c?.getObjects().find((o) => (o as fabric.FabricObject & { data?: { id?: string } }).data?.id === layer.id);
                        if (c && obj) {
                          c.sendObjectBackwards(obj);
                          c.renderAll();
                          syncLayersFromCanvas();
                          pushHistory();
                        }
                      }}
                      className="p-0.5 hover:text-[var(--qs-text)]"
                      title="Send backward"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const c = fabricRef.current;
                        const obj = c?.getObjects().find((o) => (o as fabric.FabricObject & { data?: { id?: string } }).data?.id === layer.id);
                        if (c && obj) {
                          obj.set('visible', !layer.visible);
                          c.renderAll();
                          syncLayersFromCanvas();
                          pushHistory();
                        }
                      }}
                      className="p-0.5"
                      title={layer.visible ? 'Hide' : 'Show'}
                    >
                      {layer.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const c = fabricRef.current;
                        const obj = c?.getObjects().find((o) => (o as fabric.FabricObject & { data?: { id?: string } }).data?.id === layer.id);
                        if (c && obj) {
                          const nextLock = !layer.locked;
                          obj.set({ lockMovementX: nextLock, lockMovementY: nextLock });
                          c.renderAll();
                          syncLayersFromCanvas();
                        }
                      }}
                      className="p-0.5"
                      title={layer.locked ? 'Unlock' : 'Lock'}
                    >
                      {layer.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const c = fabricRef.current;
                        const obj = c?.getObjects().find((o) => (o as fabric.FabricObject & { data?: { id?: string } }).data?.id === layer.id);
                        if (c && obj) {
                          void obj.clone().then((cloned: fabric.FabricObject) => {
                            cloned.set({ left: (obj.left || 0) + 20, top: (obj.top || 0) + 20 });
                            c.add(cloned);
                            c.setActiveObject(cloned);
                            c.renderAll();
                          });
                        }
                      }}
                      className="p-0.5"
                      title="Duplicate"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const c = fabricRef.current;
                        const obj = c?.getObjects().find((o) => (o as fabric.FabricObject & { data?: { id?: string } }).data?.id === layer.id);
                        if (c && obj) {
                          c.remove(obj);
                          c.discardActiveObject();
                          c.renderAll();
                        }
                      }}
                      className="p-0.5 text-red-500"
                      title="Delete"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Zoom & Dimensions Bar */}
      <div className="flex items-center justify-between px-3 py-1.5 border-t border-[var(--qs-divider)] bg-[var(--qs-raised)]/30 text-[11px] text-[var(--qs-text-secondary)]">
        <span>
          {platform.toUpperCase()} · {formatLabel} · {width}×{height}px
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.15, Number((z - 0.1).toFixed(2))))}
            className="p-1 hover:text-[var(--qs-text)]"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span>{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2, Number((z + 0.1).toFixed(2))))}
            className="p-1 hover:text-[var(--qs-text)]"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
