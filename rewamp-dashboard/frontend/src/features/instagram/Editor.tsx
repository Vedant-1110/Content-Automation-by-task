import { useEffect, useState, useRef } from 'react';
import {
  Undo2,
  Redo2,
  Plus,
  Minus,
  RefreshCw,
  Copy,
  Type,
  ImagePlus,
  Shapes,
  Palette,
  Layers,
  Trash2,
  Download,
  Sparkles,
  BookmarkPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  compose,
  DIMENSIONS,
  layer,
  download,
  upload,
  render,
  type Art,
  type AspectRatio,
  type Layer,
  type Brand,
} from './canvas';

export type IgAccount = {
  id: string;
  name: string;
  handle?: string | null;
  avatarUrl?: string | null;
};

export type TrainedPrompt = {
  id: string;
  name: string;
  prompt: string;
  keywords: string[];
  style?: string | null;
};

export function Preview({
  art,
  onReport,
}: {
  art: Art;
  onReport?: (r: Awaited<ReturnType<typeof render>>) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const ratio: AspectRatio = art.ratio || '9:16';
  const dim = DIMENSIONS[ratio];
  useEffect(() => {
    let active = true;
    render(art)
      .then((r) => {
        if (active) {
          const ctx = ref.current?.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, dim.w, dim.h);
            ctx.drawImage(r.c, 0, 0);
          }
          onReport?.(r);
        }
      })
      .catch(() => toast.error('Could not draw image. Try another file.'));
    return () => {
      active = false;
    };
  }, [art, dim.w, dim.h, onReport]);

  return (
    <canvas
      ref={ref}
      width={dim.w}
      height={dim.h}
      className="w-full rounded-lg"
      style={{ maxHeight: ratio === '9:16' ? 540 : undefined, objectFit: 'contain' }}
    />
  );
}

const styles = ['Bold', 'Cinematic', 'Clean'];

export function Editor({
  arts,
  selected,
  final,
  change,
  generate,
  generateCustom,
  brand,
  title,
  account,
  ratio,
  onRatioChange,
  customPrompt,
  onCustomPromptChange,
  trainedPrompts,
  useTrainedPrompts,
  onToggleTrainedPrompts,
  onSaveTrainedPrompt,
  onDeleteTrainedPrompt,
  hideCustomPromptPanel = false,
}: {
  arts: Art[];
  selected: number;
  final: number;
  change: (arts: Art[], selected: number, final: number) => void;
  generate: (index?: number) => void;
  generateCustom: () => void;
  brand?: Brand;
  title: string;
  account?: IgAccount;
  ratio: AspectRatio;
  onRatioChange: (r: AspectRatio) => void;
  customPrompt: string;
  onCustomPromptChange: (val: string) => void;
  trainedPrompts: TrainedPrompt[];
  useTrainedPrompts: boolean;
  onToggleTrainedPrompts: (val: boolean) => void;
  onSaveTrainedPrompt: (name: string, prompt: string, keywords: string[]) => Promise<void>;
  onDeleteTrainedPrompt: (id: string) => Promise<void>;
  hideCustomPromptPanel?: boolean;
}) {
  const a = arts[selected];
  const activeRatio: AspectRatio = a?.ratio || ratio || '9:16';
  const dim = DIMENSIONS[activeRatio];

  const [sel, pick] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [drag, setDrag] = useState(false);
  const [mode, view] = useState('Reel cover grid');
  const [report, reportTo] = useState<Awaited<ReturnType<typeof render>>>();
  const [presetName, setPresetName] = useState('');
  const [presetKeywords, setPresetKeywords] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);

  const past = useRef<Art[]>([]);
  const future = useRef<Art[]>([]);
  const l = a?.layers[sel];

  function replace(next: Art, record = true) {
    if (record && a) {
      past.current = [...past.current.slice(-29), a];
      future.current = [];
    }
    change(
      arts.map((v, i) => (i === selected ? next : v)),
      selected,
      final,
    );
  }

  function select(i: number, list = arts) {
    past.current = [];
    future.current = [];
    pick(0);
    change(list, i, final);
  }

  function edit(p: Partial<Layer>, record = true) {
    if (!a) return;
    replace(
      {
        ...a,
        layers: a.layers.map((v, i) => (i === sel ? { ...v, ...p } : v)),
      },
      record,
    );
  }

  function add(v: Layer) {
    if (!a) return;
    pick(a.layers.length);
    replace({ ...a, layers: [...a.layers, v] });
  }

  async function load(file: File, bg = false) {
    try {
      const { image, ratio: imgRatio } = await upload(file);
      const w = Math.min(dim.w * 0.65, 560 * imgRatio);
      if (bg) {
        replace({
          ...a,
          image,
          composition: undefined,
          source: 'Uploaded background',
        });
      } else {
        add({ ...layer('', Math.round(dim.w * 0.2), Math.round(dim.h * 0.15), w, w / imgRatio), image });
      }
    } catch {
      toast.error('Choose a valid image.');
    }
  }

  function reorder(to: number) {
    if (!a || !l) return;
    const layers = a.layers.slice();
    layers.splice(sel, 1);
    layers.splice(to, 0, l);
    replace({ ...a, layers });
    pick(to);
  }

  const file = (name: string, bg = false) => (
    <label className="tool">
      <ImagePlus />
      {name}
      <input
        hidden
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          if (e.target.files?.[0]) void load(e.target.files[0], bg);
          e.target.value = '';
        }}
      />
    </label>
  );

  const slider = (
    name: string,
    key: 'brightness' | 'contrast' | 'opacity' | 'size' | 'stroke' | 'shadow',
    max: number,
    min = 0,
  ) => (
    <label>
      {name} ·{' '}
      {l ? l[key] : key === 'brightness' || key === 'contrast' ? a[key] : 0}
      <input
        type="range"
        min={min}
        max={max}
        value={
          l ? l[key] : key === 'brightness' || key === 'contrast' ? a[key] : 0
        }
        onChange={(e) =>
          l
            ? edit({ [key]: +e.target.value })
            : replace({ ...a, [key]: +e.target.value })
        }
      />
    </label>
  );

  const pointer = useRef({ x: 0, y: 0, l, resize: false });

  async function handleSavePreset() {
    if (!customPrompt.trim() || customPrompt.trim().length < 3) {
      toast.error('Paste or type a thumbnail prompt first.');
      return;
    }
    setSavingPreset(true);
    try {
      const kws = presetKeywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);
      await onSaveTrainedPrompt(
        presetName.trim() || customPrompt.trim().slice(0, 36),
        customPrompt.trim(),
        kws,
      );
      setPresetName('');
      setPresetKeywords('');
      toast.success('Prompt & search keywords saved to training library!');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSavingPreset(false);
    }
  }

  return (
    <>
      <div className="row">
        <h2>Thumbnail &amp; Reel Cover Studio</h2>
        <select
          aria-label="Cover aspect ratio"
          value={activeRatio}
          onChange={(e) => {
            const nextRatio = e.target.value as AspectRatio;
            onRatioChange(nextRatio);
            if (arts.length) {
              change(
                arts.map((art) =>
                  compose(
                    {
                      ...art,
                      headline: art.layers.find((v) => v.text)?.text || title || 'Your Reel',
                    },
                    brand,
                    nextRatio,
                  ),
                ),
                selected,
                final,
              );
            }
          }}
        >
          {Object.entries(DIMENSIONS).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
        <button type="button" className="primary" onClick={() => generate()}>
          <Sparkles />
          Generate 3 AI concepts
        </button>
      </div>

      {/* Paste Custom Prompt & Train Search Engine */}
      {!hideCustomPromptPanel && (
      <section>
        <div className="row">
          <h3>Custom Thumbnail Prompt &amp; Search Engine Training</h3>
          <label className="row font-normal cursor-pointer ml-auto">
            <input
              type="checkbox"
              checked={useTrainedPrompts}
              onChange={(e) => onToggleTrainedPrompts(e.target.checked)}
            />
            Train AI &amp; trend search with saved prompts
          </label>
        </div>
        <p>
          Paste your own thumbnail prompt below to generate cover art directly,
          and save your winning prompts + search keywords to train future AI
          generations and Reel search discovery.
        </p>
        <textarea
          rows={3}
          aria-label="Paste custom thumbnail prompt"
          value={customPrompt}
          onChange={(e) => onCustomPromptChange(e.target.value)}
          placeholder="Paste your thumbnail prompt here (e.g., Ultra-crisp studio shot of a minimalist desk setup with glowing pink & indigo accent light, dramatic depth of field, high contrast)…"
        />
        <div className="row">
          <button
            type="button"
            className="primary"
            disabled={customPrompt.trim().length < 3}
            onClick={generateCustom}
          >
            <Sparkles />
            Generate from pasted prompt
          </button>
          <input
            style={{ flex: 1, minWidth: 160 }}
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder="Training preset name (e.g. Neon Tech Hook)"
          />
          <input
            style={{ flex: 1.5, minWidth: 200 }}
            value={presetKeywords}
            onChange={(e) => setPresetKeywords(e.target.value)}
            placeholder="Search engine keywords (comma separated: ai tools, productivity)"
          />
          <button
            type="button"
            disabled={savingPreset || customPrompt.trim().length < 3}
            onClick={() => void handleSavePreset()}
          >
            <BookmarkPlus />
            {savingPreset ? 'Saving…' : 'Save & Train Engine'}
          </button>
        </div>

        {trainedPrompts.length > 0 && (
          <div className="stack">
            <small>Saved Prompt &amp; Search Engine Training Library ({trainedPrompts.length}):</small>
            <div className="row">
              {trainedPrompts.map((p) => (
                <div key={p.id} className="pill">
                  <button
                    type="button"
                    style={{ border: 0, background: 'transparent', padding: 0, minHeight: 'auto' }}
                    title={p.prompt}
                    onClick={() => {
                      onCustomPromptChange(p.prompt);
                      if (p.keywords?.length) {
                        setPresetKeywords(p.keywords.join(', '));
                      }
                      toast.success(`Loaded "${p.name}" prompt`);
                    }}
                  >
                    <b>{p.name}</b>
                    {p.keywords?.length ? ` (${p.keywords.slice(0, 3).join(', ')})` : ''}
                  </button>
                  <button
                    type="button"
                    aria-label="Delete preset"
                    style={{ border: 0, background: 'transparent', padding: '0 4px', minHeight: 'auto' }}
                    onClick={() => void onDeleteTrainedPrompt(p.id)}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
      )}

      {!a ? (
        <section>
          <h3>Start with a template</h3>
          <p>
            Generate 3 AI concepts, paste your own thumbnail prompt above, or
            customize a layout with your own images.
          </p>
          <div className="variants">
            {styles.map((s, i) => {
              const v = compose(
                {
                  i,
                  headline: title || 'Your next Reel',
                  image: '',
                  prompt: '',
                  source: 'Template',
                  ratio: activeRatio,
                },
                brand,
                activeRatio,
              );
              return (
                <button type="button" key={s} onClick={() => change([v], 0, -1)}>
                  <Preview art={v} />
                  {s}
                </button>
              );
            })}
          </div>
        </section>
      ) : (
        <>
          <div className="editor">
            <section className="tools">
              <strong>Templates</strong>
              {styles.map((s, i) => (
                <button
                  type="button"
                  key={s}
                  onClick={() =>
                    replace(
                      compose(
                        {
                          ...a,
                          i,
                          headline: a.layers.find((v) => v.text)?.text || title,
                          ratio: activeRatio,
                        },
                        brand,
                        activeRatio,
                      ),
                    )
                  }
                >
                  {s}
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  add({
                    ...layer(
                      'New text',
                      Math.round(dim.w * 0.1),
                      Math.round(dim.h * 0.7),
                      Math.round(dim.w * 0.8),
                      140,
                    ),
                    size: 72,
                  })
                }
              >
                <Type />
                Text
              </button>
              {file('Uploads')}
              <strong>Images</strong>
              {arts.map(
                (v, i) =>
                  v.image && (
                    <button
                      type="button"
                      key={i}
                      onClick={() =>
                        add({
                          ...layer('', Math.round(dim.w * 0.2), Math.round(dim.h * 0.2), 540, 540),
                          image: v.image,
                        })
                      }
                    >
                      <img src={v.image} alt={'Image ' + (i + 1)} />
                    </button>
                  ),
              )}
              <strong>Elements</strong>
              {['Bar', 'Dot'].map((s) => (
                <button
                  type="button"
                  key={s}
                  onClick={() =>
                    add({
                      ...layer(
                        '',
                        80,
                        Math.round(dim.h * 0.75),
                        s === 'Bar' ? 330 : 86,
                        86,
                      ),
                      shape: s,
                      color: a.accent,
                    })
                  }
                >
                  <Shapes />
                  {s}
                </button>
              ))}
              {file('Backgrounds', true)}
              <button type="button" onClick={() => pick(-1)}>
                <Palette />
                Backdrop
              </button>
              <strong>Brand Kit</strong>
              {brand ? (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      add({
                        ...layer(brand.brandName, 64, 60, 450, 80),
                        font: brand.fontFamily,
                        size: 44,
                      })
                    }
                  >
                    {brand.brandName}
                  </button>
                  {[brand.primaryColor, brand.secondaryColor].map(
                    (color, i) => (
                      <button
                        type="button"
                        key={i}
                        onClick={() =>
                          l ? edit({ color }) : replace({ ...a, bg: color })
                        }
                      >
                        <span
                          style={{ background: color, width: 22, height: 18 }}
                        />
                        {color}
                      </button>
                    ),
                  )}
                </>
              ) : (
                <small>Set up in Content Studio</small>
              )}
            </section>

            <section className="min-w-0">
              <div className="row">
                <button
                  type="button"
                  aria-label="Undo"
                  disabled={!past.current.length}
                  onClick={() => {
                    future.current.push(a);
                    replace(past.current.pop()!, false);
                  }}
                >
                  <Undo2 />
                </button>
                <button
                  type="button"
                  aria-label="Redo"
                  disabled={!future.current.length}
                  onClick={() => {
                    past.current.push(a);
                    replace(future.current.pop()!, false);
                  }}
                >
                  <Redo2 />
                </button>
                <button
                  type="button"
                  aria-label="Zoom out"
                  disabled={zoom <= 50}
                  onClick={() => setZoom(zoom - 25)}
                >
                  <Minus />
                </button>
                {zoom}%
                <button
                  type="button"
                  aria-label="Zoom in"
                  disabled={zoom >= 200}
                  onClick={() => setZoom(zoom + 25)}
                >
                  <Plus />
                </button>
              </div>
              <div
                className="stage"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.files[0]) {
                    void load(e.dataTransfer.files[0]);
                  }
                }}
              >
                <div
                  style={{
                    position: 'relative',
                    width: zoom + '%',
                    maxWidth: activeRatio === '9:16' ? 340 : undefined,
                    margin: 'auto',
                  }}
                  onPointerDown={() => pick(-1)}
                >
                  <Preview art={a} onReport={reportTo} />
                  {a.layers.map((v, i) => (
                    <div
                      key={i}
                      className={'box ' + (i === sel ? 'chosen' : '')}
                      style={{
                        left: (v.x / dim.w) * 100 + '%',
                        top: (v.y / dim.h) * 100 + '%',
                        width: (v.w / dim.w) * 100 + '%',
                        height: (v.h / dim.h) * 100 + '%',
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        pick(i);
                        setDrag(true);
                        pointer.current = {
                          x: e.clientX,
                          y: e.clientY,
                          l: v,
                          resize: e.target !== e.currentTarget,
                        };
                        e.currentTarget.setPointerCapture(e.pointerId);
                        past.current = [...past.current.slice(-29), a];
                        future.current = [];
                      }}
                      onLostPointerCapture={() => setDrag(false)}
                      onPointerMove={(e) => {
                        if (!e.currentTarget.hasPointerCapture(e.pointerId))
                          return;
                        const { x, y, l: b, resize } = pointer.current;
                        const kx = dim.w / e.currentTarget.parentElement!.clientWidth;
                        const ky = dim.h / e.currentTarget.parentElement!.clientHeight;
                        const dx = (e.clientX - x) * kx;
                        const dy = (e.clientY - y) * ky;
                        const clamp = (n: number, max: number, min = 0) =>
                          Math.max(min, Math.min(max, n));
                        const snap = (n: number, max: number) =>
                          Math.abs(n - max / 2) < 12 ? max / 2 : clamp(n, max);
                        if (resize) {
                          const w = clamp(b.w + dx, dim.w - b.x, 36);
                          if (b.image) {
                            const scale = Math.min(w / b.w, (dim.h - b.y) / b.h);
                            edit({ w: b.w * scale, h: b.h * scale }, false);
                          } else {
                            edit(
                              { w, h: clamp(b.h + dy, dim.h - b.y, 36) },
                              false,
                            );
                          }
                        } else {
                          edit(
                            {
                              x: snap(b.x + dx, dim.w - b.w),
                              y: snap(b.y + dy, dim.h - b.h),
                            },
                            false,
                          );
                        }
                      }}
                    >
                      {i === sel && <i />}
                    </div>
                  ))}
                  {drag && <div className="guides" />}
                </div>
              </div>
              <p>
                {a.source} · {dim.w} × {dim.h}
              </p>
              <div className="row">
                <button
                  type="button"
                  className="primary"
                  onClick={() => change(arts, selected, selected)}
                >
                  {selected === final
                    ? '✓ Final cover selected'
                    : 'Set as final cover'}
                </button>
                {['png', 'jpeg'].map((ext) => (
                  <button
                    type="button"
                    key={ext}
                    onClick={async () => {
                      const r = await render(a);
                      download(
                        ext === 'png' ? r.c.toDataURL() : r.jpeg,
                        'instagram-cover.' + ext,
                      );
                    }}
                  >
                    <Download />
                    {ext.toUpperCase()}
                  </button>
                ))}
              </div>
              <details>
                <summary>Creative prompt used</summary>
                {a.prompt || 'Manual design'}
              </details>
            </section>

            <section className="tools">
              <strong>
                <Layers /> Layers
              </strong>
              <select value={sel} onChange={(e) => pick(+e.target.value)}>
                <option value={-1}>Background</option>
                {a.layers.map((v, i) => (
                  <option key={i} value={i}>
                    {i + 1} · {(v.text || v.shape || 'Image').slice(0, 18)}
                  </option>
                ))}
              </select>
              {l ? (
                <>
                  {!l.image && !l.shape && (
                    <>
                      <textarea
                        aria-label="Headline"
                        maxLength={150}
                        value={l.text}
                        onChange={(e) => edit({ text: e.target.value })}
                      />
                      <select
                        aria-label="Font family"
                        value={l.font}
                        onChange={(e) => edit({ font: e.target.value })}
                      >
                        {[
                          ...new Set([
                            l.font,
                            '"Inter Variable", Inter, sans-serif',
                            'Impact',
                            'Georgia',
                            'Arial',
                            'Courier New',
                            'Verdana',
                            'Tahoma',
                            'Trebuchet MS',
                            'Times New Roman',
                            'Palatino Linotype',
                            'Garamond',
                            'Comic Sans MS',
                            'Lucida Console',
                            'sans-serif',
                            'serif',
                          ]),
                        ].map((f) => (
                          <option key={f} value={f}>
                            {f.includes('Inter') ? 'Inter' : f}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Font weight"
                        value={l.weight}
                        onChange={(e) => edit({ weight: +e.target.value })}
                      >
                        {[400, 600, 700, 900].map((f) => (
                          <option key={f}>{f}</option>
                        ))}
                      </select>
                      {slider('Max font size', 'size', 220, 12)}
                      {slider('Outline', 'stroke', 12)}
                      {slider('Shadow', 'shadow', 32)}
                    </>
                  )}
                  {!l.image && (
                    <label>
                      Color
                      <input
                        type="color"
                        value={l.color}
                        onChange={(e) => edit({ color: e.target.value })}
                      />
                    </label>
                  )}
                  {l.highlight && (
                    <label>
                      Headline accent
                      <input
                        type="color"
                        value={l.highlight}
                        onChange={(e) => edit({ highlight: e.target.value })}
                      />
                    </label>
                  )}
                  {slider('Opacity', 'opacity', 100)}
                  <div className="row">
                    <button type="button" onClick={() => edit({ x: (dim.w - l.w) / 2 })}>
                      Center X
                    </button>
                    <button type="button" onClick={() => edit({ y: (dim.h - l.h) / 2 })}>
                      Center Y
                    </button>
                    <button type="button" onClick={() => reorder(0)}>Back</button>
                    <button type="button" onClick={() => reorder(a.layers.length - 1)}>
                      Front
                    </button>
                    <button
                      type="button"
                      aria-label="Delete layer"
                      onClick={() => {
                        replace({
                          ...a,
                          layers: a.layers.filter((_, i) => i !== sel),
                        });
                        pick(0);
                      }}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </>
              ) : (
                <label>
                  Background color
                  <input
                    type="color"
                    value={a.bg}
                    onChange={(e) =>
                      replace({
                        ...a,
                        bg: e.target.value,
                        image: '',
                        source: 'Template',
                      })
                    }
                  />
                </label>
              )}
              {!l && a.image && (
                <label>
                  Vertical crop · {a.cropY ?? 50}%
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={a.cropY ?? 50}
                    onChange={(e) => replace({ ...a, cropY: +e.target.value })}
                  />
                </label>
              )}
              {(!l || l.image) && (
                <>
                  {slider('Brightness', 'brightness', 200)}
                  {slider('Contrast', 'contrast', 200)}
                </>
              )}
            </section>
          </div>

          <div className="variants">
            {arts.map((v, i) => (
              <section key={i}>
                <button
                  type="button"
                  className={selected === i ? 'active' : ''}
                  onClick={() => select(i)}
                >
                  <Preview art={v} />
                  {styles[v.i % styles.length]} {final === i ? '· Final' : ''}
                </button>
                <div className="row">
                  <button type="button" onClick={() => generate(i)}>
                    <RefreshCw />
                    Regenerate
                  </button>
                  <button type="button" onClick={() => select(arts.length, [...arts, v])}>
                    <Copy />
                    Duplicate
                  </button>
                </div>
              </section>
            ))}
          </div>

          <section>
            <div className="row">
              <h3>Instagram &amp; Facebook Preview</h3>
              {['Reel cover grid', 'Mobile Reel feed', 'Facebook video'].map(
                (m) => (
                  <button
                    type="button"
                    key={m}
                    className={mode === m ? 'active' : ''}
                    onClick={() => view(m)}
                  >
                    {m}
                  </button>
                ),
              )}
            </div>
            <div className="split">
              <div
                style={{
                  maxWidth:
                    mode === 'Mobile Reel feed'
                      ? 270
                      : mode === 'Reel cover grid'
                        ? 240
                        : 420,
                }}
              >
                <Preview art={a} />
                <div className="flex gap-2 mt-2 items-center">
                  {account?.avatarUrl && (
                    <img
                      className="size-8 rounded-full"
                      src={account.avatarUrl}
                      alt=""
                    />
                  )}
                  <div>
                    <b>{title || 'Untitled Reel'}</b>
                    <p>{account?.handle || account?.name || 'Instagram Account'}</p>
                  </div>
                </div>
              </div>
              {report && (
                <div>
                  <h3>Design checks · heuristic</h3>
                  {Object.entries({
                    'Readable type': report.checks.readable,
                    'Sampled contrast ≥ 3:1': report.checks.contrast,
                    'Safe margins': report.checks.safe,
                    [`${dim.w} × ${dim.h}`]: true,
                    '2–6 word headline': report.checks.headline,
                    'JPEG under 2 MB': report.jpeg.length < 2700000,
                  }).map(([k, v]) => (
                    <div key={k}>
                      {v ? '✓' : 'Review'} · {k}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </>
  );
}
