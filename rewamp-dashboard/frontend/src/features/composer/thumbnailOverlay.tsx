import { useEffect, useRef, useState } from 'react';
import { Check, Sparkles, Type } from 'lucide-react';
import { Input } from '../../components/ui';
import type { ComposerDraftState } from './types';

export type OverlayPosition = 'auto' | 'top' | 'bottom' | 'left' | 'right';
export type OverlayStyle = 'bold_contrast' | 'clean_shadow' | 'highlighted_pill';

export interface OverlayPresetInfo {
  platform: 'youtube' | 'instagram' | 'facebook';
  contentType: string;
  label: string;
  width: number;
  height: number;
  aspectRatio: '16:9' | '9:16' | '4:5' | '1:1' | '1.91:1';
}

function hasIndicScript(text: string): boolean {
  return /[\u0900-\u0DFF]/.test(text);
}

function pickThumbnailFontFamily(text: string): string {
  if (hasIndicScript(text)) {
    return '"Nirmala UI", "Noto Sans Gujarati", "Noto Sans Devanagari", "Kohinoor Gujarati", "Shruti", "Mangal", "Inter Variable", sans-serif';
  }
  return '"Impact", "Arial Black", "Inter Variable", "Segoe UI", sans-serif';
}

function splitGraphemes(word: string): string[] {
  const Seg = (Intl as unknown as {
    Segmenter?: new (
      locale?: string,
      opts?: { granularity: 'grapheme' }
    ) => { segment(input: string): Iterable<{ segment: string }> };
  }).Segmenter;
  if (Seg) {
    try {
      const segmenter = new Seg(undefined, { granularity: 'grapheme' });
      return Array.from(segmenter.segment(word), (s) => s.segment);
    } catch {
      // fall through
    }
  }
  return Array.from(word);
}

function wrapHeadlineLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxHeight: number,
  maxFontSize: number,
  minFontSize: number,
  fontWeight: number,
  fontFamily: string
): { lines: string[]; fontSize: number; lineHeight: number } {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return { lines: [], fontSize: maxFontSize, lineHeight: maxFontSize * 1.18 };

  const words = clean.split(' ').filter(Boolean);

  for (let size = maxFontSize; size >= minFontSize; size -= 2) {
    ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
    const lineHeight = Math.round(size * 1.2);
    const lines: string[] = [];
    let current = '';

    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (ctx.measureText(next).width <= maxWidth) {
        current = next;
        continue;
      }
      if (current) {
        lines.push(current);
        current = '';
      }
      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
      } else {
        // Grapheme-safe split so Gujarati/Devanagari matras never break mid-cluster
        const units = splitGraphemes(word);
        let chunk = '';
        for (const g of units) {
          if (ctx.measureText(chunk + g).width <= maxWidth) {
            chunk += g;
          } else {
            if (chunk) lines.push(chunk);
            chunk = g;
          }
        }
        current = chunk;
      }
    }
    if (current) lines.push(current);

    if (
      lines.length <= 4 &&
      lines.length * lineHeight <= maxHeight &&
      lines.every((l) => ctx.measureText(l).width <= maxWidth)
    ) {
      return { lines, fontSize: size, lineHeight };
    }
  }

  ctx.font = `${fontWeight} ${minFontSize}px ${fontFamily}`;
  return {
    lines: [clean],
    fontSize: minFontSize,
    lineHeight: Math.round(minFontSize * 1.2),
  };
}

function resolveAutoPosition(
  aspectRatio: OverlayPresetInfo['aspectRatio'],
  placementHint?: string
): Exclude<OverlayPosition, 'auto'> {
  const hint = (placementHint || '').toLowerCase();
  if (/\bleft\b/.test(hint) && aspectRatio === '16:9') return 'left';
  if (/\bright\b/.test(hint) && aspectRatio === '16:9') return 'right';
  if (/\btop|upper\b/.test(hint)) return 'top';
  if (/\bbottom|lower\b/.test(hint)) return 'bottom';
  if (aspectRatio === '9:16' || aspectRatio === '4:5') return 'top';
  return 'bottom';
}

function getSafeTextBox(
  w: number,
  h: number,
  aspectRatio: OverlayPresetInfo['aspectRatio'],
  pos: Exclude<OverlayPosition, 'auto'>
) {
  const isVertical = aspectRatio === '9:16';
  const isPortrait = aspectRatio === '4:5';
  const marginX = Math.round(w * (isVertical ? 0.1 : 0.065));
  const topSafe = Math.round(h * (isVertical ? 0.17 : isPortrait ? 0.12 : 0.08));
  const bottomSafe = Math.round(h * (isVertical ? 0.24 : isPortrait ? 0.14 : 0.1));

  if (pos === 'top') {
    return {
      x: marginX,
      y: topSafe,
      maxW: w - marginX * 2,
      maxH: Math.round(h * (isVertical ? 0.28 : 0.36)),
      align: 'center' as const,
      scrimDirection: 'top' as const,
    };
  }
  if (pos === 'left') {
    return {
      x: marginX,
      y: Math.round(h * 0.18),
      maxW: Math.round(w * 0.48),
      maxH: Math.round(h * 0.64),
      align: 'left' as const,
      scrimDirection: 'left' as const,
    };
  }
  if (pos === 'right') {
    const boxW = Math.round(w * 0.48);
    return {
      x: w - marginX - boxW,
      y: Math.round(h * 0.18),
      maxW: boxW,
      maxH: Math.round(h * 0.64),
      align: 'right' as const,
      scrimDirection: 'right' as const,
    };
  }
  const boxH = Math.round(h * (isVertical ? 0.28 : 0.36));
  return {
    x: marginX,
    y: h - bottomSafe - boxH,
    maxW: w - marginX * 2,
    maxH: boxH,
    align: 'center' as const,
    scrimDirection: 'bottom' as const,
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function loadCanvasImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode base thumbnail image.'));
    img.src = src;
  });
}

function isHighlightToken(token: string): boolean {
  return /[\d%₹$€£+]/.test(token);
}

/**
 * Renders a Unicode-safe text overlay (Gujarati, Devanagari, Hinglish, English)
 * onto the given background image within platform safe zones and exports a crisp data URI.
 */
export async function compositeThumbnailWithOverlay(params: {
  baseImageUrl: string;
  headline: string;
  aspectRatio: OverlayPresetInfo['aspectRatio'];
  targetWidth?: number;
  targetHeight?: number;
  position?: OverlayPosition;
  style?: OverlayStyle;
  accentColor?: string;
  placementHint?: string;
}): Promise<string> {
  const headline = params.headline.trim();
  if (!headline) return params.baseImageUrl;

  const img = await loadCanvasImage(params.baseImageUrl);

  // Use clear export resolution up to 1920px wide so canvas stays fast & under payload limits while crisp on mobile/desktop
  const naturalW = img.naturalWidth || params.targetWidth || 1280;
  const naturalH = img.naturalHeight || params.targetHeight || 720;
  const maxDim = 1920;
  const scaleDown = Math.min(1, maxDim / Math.max(naturalW, naturalH));
  const w = Math.max(480, Math.round(naturalW * scaleDown));
  const h = Math.max(360, Math.round(naturalH * scaleDown));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return params.baseImageUrl;

  ctx.drawImage(img, 0, 0, w, h);

  const pos =
    !params.position || params.position === 'auto'
      ? resolveAutoPosition(params.aspectRatio, params.placementHint)
      : params.position;
  const box = getSafeTextBox(w, h, params.aspectRatio, pos);
  const style: OverlayStyle = params.style || 'bold_contrast';
  const accent =
    params.accentColor && /^#[0-9a-fA-F]{6}$/.test(params.accentColor)
      ? params.accentColor
      : '#facc15';

  // Draw directional contrast scrim behind the text zone
  if (style !== 'clean_shadow') {
    let grad: CanvasGradient;
    if (box.scrimDirection === 'top') {
      grad = ctx.createLinearGradient(0, 0, 0, box.y + box.maxH + h * 0.14);
      grad.addColorStop(0, 'rgba(7, 10, 18, 0.78)');
      grad.addColorStop(0.68, 'rgba(7, 10, 18, 0.45)');
      grad.addColorStop(1, 'rgba(7, 10, 18, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, box.y + box.maxH + h * 0.14);
    } else if (box.scrimDirection === 'left') {
      grad = ctx.createLinearGradient(0, 0, box.x + box.maxW + w * 0.12, 0);
      grad.addColorStop(0, 'rgba(7, 10, 18, 0.82)');
      grad.addColorStop(0.7, 'rgba(7, 10, 18, 0.46)');
      grad.addColorStop(1, 'rgba(7, 10, 18, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, box.x + box.maxW + w * 0.12, h);
    } else if (box.scrimDirection === 'right') {
      grad = ctx.createLinearGradient(box.x - w * 0.12, 0, w, 0);
      grad.addColorStop(0, 'rgba(7, 10, 18, 0)');
      grad.addColorStop(0.3, 'rgba(7, 10, 18, 0.46)');
      grad.addColorStop(1, 'rgba(7, 10, 18, 0.82)');
      ctx.fillStyle = grad;
      ctx.fillRect(box.x - w * 0.12, 0, w - (box.x - w * 0.12), h);
    } else {
      const startY = Math.max(0, box.y - h * 0.14);
      grad = ctx.createLinearGradient(0, startY, 0, h);
      grad.addColorStop(0, 'rgba(7, 10, 18, 0)');
      grad.addColorStop(0.35, 'rgba(7, 10, 18, 0.48)');
      grad.addColorStop(1, 'rgba(7, 10, 18, 0.84)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, startY, w, h - startY);
    }
  }

  const fontFamily = pickThumbnailFontFamily(headline);
  const fontWeight = hasIndicScript(headline) ? 700 : 900;
  const maxFont = Math.round(Math.min(w, h) * (params.aspectRatio === '9:16' ? 0.088 : 0.115));
  const minFont = Math.max(24, Math.round(Math.min(w, h) * 0.04));
  const fitted = wrapHeadlineLines(
    ctx,
    headline,
    box.maxW - (style === 'highlighted_pill' ? 36 : 0),
    box.maxH,
    maxFont,
    minFont,
    fontWeight,
    fontFamily
  );

  ctx.font = `${fontWeight} ${fitted.fontSize}px ${fontFamily}`;
  ctx.textBaseline = 'top';

  const blockHeight = fitted.lines.length * fitted.lineHeight;
  let startY = box.y;
  if (pos === 'bottom') {
    startY = box.y + box.maxH - blockHeight;
  } else if (pos === 'left' || pos === 'right') {
    startY = box.y + Math.round((box.maxH - blockHeight) / 2);
  }

  if (style === 'highlighted_pill' && fitted.lines.length > 0) {
    const widest = Math.max(...fitted.lines.map((l) => ctx.measureText(l).width));
    const padX = Math.round(fitted.fontSize * 0.42);
    const padY = Math.round(fitted.fontSize * 0.25);
    const pillW = Math.min(box.maxW, widest + padX * 2);
    const pillH = blockHeight + padY * 2;
    const pillX =
      box.align === 'center'
        ? box.x + Math.round((box.maxW - pillW) / 2)
        : box.align === 'right'
          ? box.x + box.maxW - pillW
          : box.x;
    ctx.save();
    ctx.fillStyle = 'rgba(10, 14, 24, 0.82)';
    drawRoundedRect(ctx, pillX, startY - padY, pillW, pillH, Math.round(fitted.fontSize * 0.24));
    ctx.fill();
    ctx.lineWidth = Math.max(2, Math.round(fitted.fontSize * 0.04));
    ctx.strokeStyle = accent;
    ctx.stroke();
    ctx.restore();
  }

  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(3, Math.round(fitted.fontSize * 0.085));
  ctx.strokeStyle = 'rgba(8, 10, 18, 0.92)';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = Math.round(fitted.fontSize * 0.22);
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = Math.max(2, Math.round(fitted.fontSize * 0.06));

  fitted.lines.forEach((line, idx) => {
    const y = startY + idx * fitted.lineHeight;
    const totalW = ctx.measureText(line).width;
    let cursorX =
      box.align === 'center'
        ? box.x + Math.round((box.maxW - totalW) / 2)
        : box.align === 'right'
          ? box.x + box.maxW - totalW
          : box.x;

    // Preserve word-level numeric/currency highlight for Latin/Indic mixed headlines
    const tokens = line.split(/(\s+)/);
    for (const tok of tokens) {
      if (!tok) continue;
      if (/^\s+$/.test(tok)) {
        cursorX += ctx.measureText(tok).width;
        continue;
      }
      ctx.fillStyle = isHighlightToken(tok) ? accent : '#ffffff';
      ctx.strokeText(tok, cursorX, y);
      ctx.fillText(tok, cursorX, y);
      cursorX += ctx.measureText(tok).width;
    }
  });

  return canvas.toDataURL('image/jpeg', 0.92);
}

export function ThumbnailOverlayStudio({
  draft,
  onChange,
  activePreset,
  headlineOptions,
  accentHex,
  placementHint,
}: {
  draft: ComposerDraftState;
  onChange: (patch: Partial<ComposerDraftState>) => void;
  activePreset: OverlayPresetInfo;
  headlineOptions: string[];
  accentHex?: string;
  placementHint?: string;
}) {
  const compositedOutputsRef = useRef<Set<string>>(new Set());
  const [overlayError, setOverlayError] = useState<string | null>(null);
  const [renderingOverlay, setRenderingOverlay] = useState(false);

  const overlayEnabled = draft.thumbnailOverlay?.enabled !== false;
  const overlayPosition: OverlayPosition = draft.thumbnailOverlay?.position || 'auto';
  const overlayStyle: OverlayStyle = draft.thumbnailOverlay?.style || 'bold_contrast';
  const activeHeadline =
    draft.thumbnailHeadline ??
    headlineOptions[0] ??
    '';

  const resolvedOptions = Array.from(
    new Set(
      [...headlineOptions, ...(draft.thumbnailHeadlineOptions || [])]
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ).slice(0, 3);

  // Snapshot freshly generated/uploaded base background whenever thumbnailUrl changes externally
  useEffect(() => {
    const url = draft.thumbnailUrl;
    if (!url) return;
    if (compositedOutputsRef.current.has(url)) return;
    if (url !== draft.thumbnailBaseUrl) {
      onChange({ thumbnailBaseUrl: url });
    }
  }, [draft.thumbnailUrl, draft.thumbnailBaseUrl, onChange]);

  // Composite Unicode headline overlay locally whenever base image or text settings change
  useEffect(() => {
    const base = draft.thumbnailBaseUrl || draft.thumbnailUrl;
    if (!base) return;
    if (!overlayEnabled || !activeHeadline.trim()) {
      if (draft.thumbnailBaseUrl && draft.thumbnailUrl !== draft.thumbnailBaseUrl) {
        onChange({ thumbnailUrl: draft.thumbnailBaseUrl });
      }
      return;
    }

    let cancelled = false;
    setRenderingOverlay(true);
    setOverlayError(null);

    compositeThumbnailWithOverlay({
      baseImageUrl: base,
      headline: activeHeadline,
      aspectRatio: activePreset.aspectRatio,
      targetWidth: activePreset.width,
      targetHeight: activePreset.height,
      position: overlayPosition,
      style: overlayStyle,
      accentColor: draft.thumbnailOverlay?.accentColor || accentHex || '#facc15',
      placementHint: placementHint || draft.thumbnailOverlay?.placementHint,
    })
      .then((outUrl) => {
        if (cancelled) return;
        compositedOutputsRef.current.add(outUrl);
        if (compositedOutputsRef.current.size > 16) {
          const oldest = compositedOutputsRef.current.values().next().value;
          if (oldest) compositedOutputsRef.current.delete(oldest);
        }
        if (outUrl !== draft.thumbnailUrl) {
          onChange({ thumbnailUrl: outUrl });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setOverlayError((err as Error).message || 'Could not apply headline overlay.');
        }
      })
      .finally(() => {
        if (!cancelled) setRenderingOverlay(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    draft.thumbnailBaseUrl,
    draft.thumbnailUrl,
    activeHeadline,
    overlayEnabled,
    overlayPosition,
    overlayStyle,
    activePreset.aspectRatio,
    activePreset.width,
    activePreset.height,
    accentHex,
    placementHint,
    draft.thumbnailOverlay?.accentColor,
    draft.thumbnailOverlay?.placementHint,
    onChange,
  ]);

  const updateOverlay = (patch: NonNullable<ComposerDraftState['thumbnailOverlay']>) => {
    onChange({
      thumbnailOverlay: {
        ...draft.thumbnailOverlay,
        ...patch,
      },
    });
  };

  return (
    <div className="rounded-lg border border-black/15 dark:border-white/15 bg-[var(--qs-surface)] p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Type className="h-4 w-4 text-[var(--qs-accent)]" />
          <span className="text-xs font-semibold text-[var(--qs-text)]">
            Headline &amp; Text Overlay
          </span>
          {renderingOverlay && (
            <span className="text-[11px] text-[var(--qs-accent)]">Updating preview…</span>
          )}
        </div>
        <label className="inline-flex items-center gap-1.5 text-xs text-[var(--qs-text)] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={overlayEnabled}
            onChange={(e) => updateOverlay({ enabled: e.target.checked })}
            className="h-3.5 w-3.5 rounded accent-[var(--qs-accent)]"
          />
          Render text on thumbnail
        </label>
      </div>

      {resolvedOptions.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-[11px] font-medium text-[var(--qs-text-secondary)] inline-flex items-center gap-1">
            <Sparkles className="h-3 w-3 text-[var(--qs-accent)]" />
            3 Recommended Headline Options (click to apply without regenerating background):
          </span>
          <div className="flex flex-wrap gap-1.5">
            {resolvedOptions.map((option, idx) => {
              const selected = activeHeadline.trim() === option.trim();
              return (
                <button
                  key={`${idx}-${option}`}
                  type="button"
                  onClick={() => {
                    onChange({
                      thumbnailHeadline: option,
                      thumbnailOverlay: { ...draft.thumbnailOverlay, enabled: true },
                    });
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-[var(--qs-radius-chip)] border px-2.5 py-1 text-xs font-medium transition-colors ${
                    selected
                      ? 'border-[var(--qs-accent)] bg-[var(--qs-accent-soft)] text-[var(--qs-accent)]'
                      : 'border-[var(--qs-divider)] bg-[var(--qs-raised)] text-[var(--qs-text)] hover:border-[var(--qs-accent)]'
                  }`}
                >
                  {selected && <Check className="h-3 w-3" />}
                  <span>{option}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 items-end">
        <div className="md:col-span-1">
          <Input
            label="Thumbnail Headline (inline editable — Gujarati / Hindi / English)"
            value={activeHeadline}
            onChange={(e) =>
              onChange({
                thumbnailHeadline: e.target.value,
              })
            }
            placeholder="e.g. માત્ર ₹500 થી SIP!"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[var(--qs-text)] mb-1">
            Placement Zone
          </label>
          <select
            value={overlayPosition}
            onChange={(e) =>
              updateOverlay({ position: e.target.value as OverlayPosition })
            }
            className="h-10 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2.5 text-xs text-[var(--qs-text)]"
          >
            <option value="auto">Auto (Platform Safe Zone)</option>
            <option value="top">Top Band</option>
            <option value="bottom">Bottom Band</option>
            <option value="left">Left Half</option>
            <option value="right">Right Half</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[var(--qs-text)] mb-1">
            Typography Style
          </label>
          <select
            value={overlayStyle}
            onChange={(e) => updateOverlay({ style: e.target.value as OverlayStyle })}
            className="h-10 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2.5 text-xs text-[var(--qs-text)]"
          >
            <option value="bold_contrast">Bold Contrast + Scrim</option>
            <option value="highlighted_pill">Highlighted Card</option>
            <option value="clean_shadow">Clean Drop Shadow</option>
          </select>
        </div>
      </div>

      {overlayError && (
        <p className="text-[11px] text-[var(--qs-danger)]">{overlayError}</p>
      )}
    </div>
  );
}
