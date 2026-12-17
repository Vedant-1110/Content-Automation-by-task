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
} from 'lucide-react';
import { toast } from 'sonner';
import {
  compose,
  layer,
  download,
  upload,
  render,
  type Art,
  type Layer,
  type Brand,
  type TextStyleRange,
} from './canvas';
export type Channel = { id: string; externalId?: string; name: string; avatarUrl?: string };
export function Preview({
  art,
  onReport,
}: {
  art: Art;
  onReport?: (r: Awaited<ReturnType<typeof render>>) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let active = true;
    render(art)
      .then((r) => {
        if (active) {
          ref.current?.getContext('2d')?.drawImage(r.c, 0, 0);
          onReport?.(r);
        }
      })
      .catch(() => toast.error('Could not draw image. Try another file.'));
    return () => {
      active = false;
    };
  }, [art, onReport]);
  return (
    <canvas ref={ref} width={1280} height={720} className="w-full rounded-lg" />
  );
}
const styles = ['Bold', 'Cinematic', 'Clean'];
export function Editor({
  arts,
  selected,
  final,
  change,
  generate,
  brand,
  title,
  channel,
}: {
  arts: Art[];
  selected: number;
  final: number;
  change: (arts: Art[], selected: number, final: number) => void;
  generate: (index?: number) => void;
  brand?: Brand;
  title: string;
  channel?: Channel;
}) {
  const a = arts[selected];
  const [sel, pick] = useState(0),
    [zoom, setZoom] = useState(100),
    [drag, setDrag] = useState(false),
    [mode, view] = useState('Desktop home');
  const [report, reportTo] = useState<Awaited<ReturnType<typeof render>>>();
  const [textSelection, setTextSelection] = useState({ start: 0, end: 0 });
  const textRef = useRef<HTMLTextAreaElement>(null);
  const past = useRef<Art[]>([]),
    future = useRef<Art[]>([]);
  const l = a?.layers[sel];
  function selectedStyle(key: keyof Omit<TextStyleRange, 'start' | 'end'>) {
    if (!l || textSelection.start === textSelection.end) return false;
    return l.styles?.some((range) => range.start < textSelection.end && range.end > textSelection.start && range[key] === true) || false;
  }
  function formatSelection(patch: Omit<TextStyleRange, 'start' | 'end'>) {
    if (!l || textSelection.start === textSelection.end) {
      toast.info('Select some headline text first.');
      return;
    }
    const { start, end } = textSelection;
    const ranges = (l.styles || []).flatMap((range) => {
      if (range.end <= start || range.start >= end) return [range];
      return [
        ...(range.start < start ? [{ ...range, end: start }] : []),
        ...(range.end > end ? [{ ...range, start: end }] : []),
      ];
    });
    edit({ styles: [...ranges, { start, end, ...patch }] });
    requestAnimationFrame(() => textRef.current?.setSelectionRange(start, end));
  }
  function colorControl(label: string, key: 'color' | 'background') {
    return <label className="text-style-color">{label}<input type="color" defaultValue={key === 'background' ? '#ffff00' : '#00ff66'} onChange={(e) => formatSelection({ [key]: e.target.value })} /></label>;
  }
  function replace(next: Art, record = true) {
    if (record) {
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
    replace(
      {
        ...a,
        layers: a.layers.map((v, i) => (i === sel ? { ...v, ...p } : v)),
      },
      record,
    );
  }
  function add(v: Layer) {
    pick(a.layers.length);
    replace({ ...a, layers: [...a.layers, v] });
  }
  async function load(file: File, bg = false) {
    try {
      const { image, ratio } = await upload(file);
      const w = Math.min(560, 560 * ratio);
      if (bg)
        replace({
          ...a,
          image,
          composition: undefined,
          source: 'Uploaded background',
        });
      else add({ ...layer('', 650, 80, w, w / ratio), image });
    } catch {
      toast.error('Choose a valid image.');
    }
  }
  function reorder(to: number) {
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
  return (
    <>
      <div className="row">
        <h2>Thumbnail Studio</h2>
        <button className="primary" onClick={() => generate()}>
          Generate three concepts
        </button>
      </div>
      {!a ? (
        <section>
          <h3>Start with a template</h3>
          <p>
            Approve a script for AI concepts, or customize a layout with your
            own images.
          </p>
          <div className="variants">
            {styles.map((s, i) => {
              const v = compose(
                {
                  i,
                  headline: title || 'Your next story',
                  image: '',
                  prompt: '',
                  source: 'Template',
                },
                brand,
              );
              return (
                <button key={s} onClick={() => change([v], 0, -1)}>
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
                  key={s}
                  onClick={() =>
                    replace(
                      compose(
                        {
                          ...a,
                          i,
                          headline: a.layers.find((v) => v.text)?.text || title,
                        },
                        brand,
                      ),
                    )
                  }
                >
                  {s}
                </button>
              ))}
              <button
                onClick={() =>
                  add({ ...layer('New text', 90, 510, 430, 114), size: 72 })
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
                      key={i}
                      onClick={() =>
                        add({
                          ...layer('', 650, 140, 540, 304),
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
                  key={s}
                  onClick={() =>
                    add({
                      ...layer('', 80, 580, s === 'Bar' ? 330 : 86, 86),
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
              <button onClick={() => pick(-1)}>
                <Palette />
                Backdrop
              </button>
              <strong>Brand Kit</strong>
              {brand ? (
                <>
                  <button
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
                  aria-label="Zoom out"
                  disabled={zoom <= 50}
                  onClick={() => setZoom(zoom - 25)}
                >
                  <Minus />
                </button>
                {zoom}%
                <button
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
                  void load(e.dataTransfer.files[0]);
                }}
              >
                <div
                  style={{
                    position: 'relative',
                    width: zoom + '%',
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
                        left: v.x / 12.8 + '%',
                        top: v.y / 7.2 + '%',
                        width: v.w / 12.8 + '%',
                        height: v.h / 7.2 + '%',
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
                        const { x, y, l: b, resize } = pointer.current,
                          k = 1280 / e.currentTarget.parentElement!.clientWidth;
                        const dx = (e.clientX - x) * k,
                          dy = (e.clientY - y) * k;
                        const clamp = (n: number, max: number, min = 0) =>
                          Math.max(min, Math.min(max, n));
                        const snap = (n: number, max: number) =>
                          Math.abs(n - max / 2) < 10 ? max / 2 : clamp(n, max);
                        if (resize) {
                          const w = clamp(b.w + dx, 1280 - b.x, 36);
                          if (b.image) {
                            const scale = Math.min(w / b.w, (720 - b.y) / b.h);
                            edit({ w: b.w * scale, h: b.h * scale }, false);
                          } else
                            edit(
                              { w, h: clamp(b.h + dy, 720 - b.y, 36) },
                              false,
                            );
                        } else
                          edit(
                            {
                              x: snap(b.x + dx, 1280 - b.w),
                              y: snap(b.y + dy, 720 - b.h),
                            },
                            false,
                          );
                      }}
                    >
                      {i === sel && <i />}
                    </div>
                  ))}
                  {drag && <div className="guides" />}
                </div>
              </div>
              <p>{a.source} · 1280 × 720</p>
              <div className="row">
                <button
                  className="primary"
                  onClick={() => change(arts, selected, selected)}
                >
                  {selected === final
                    ? '✓ Final thumbnail'
                    : 'Set as final thumbnail'}
                </button>
                {['png', 'jpeg'].map((ext) => (
                  <button
                    key={ext}
                    onClick={async () => {
                      const r = await render(a);
                      download(
                        ext === 'png' ? r.c.toDataURL() : r.jpeg,
                        'thumbnail.' + ext,
                      );
                    }}
                  >
                    <Download />
                    {ext.toUpperCase()}
                  </button>
                ))}
              </div>
              <details>
                <summary>Creative prompt</summary>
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
                        ref={textRef}
                        aria-label="Headline"
                        maxLength={150}
                        value={l.text}
                        onSelect={(e) => setTextSelection({ start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd })}
                        onKeyUp={(e) => setTextSelection({ start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd })}
                        onChange={(e) => {
                          const delta = e.target.value.length - l.text.length;
                          edit({ text: e.target.value, styles: (l.styles || []).map((range) => ({ ...range, end: range.end + (range.end >= e.target.selectionStart ? delta : 0), start: range.start >= e.target.selectionStart ? range.start + delta : range.start })).filter((range) => range.end > range.start) });
                        }}
                      />
                      <div className="text-style-toolbar" aria-label="Selected text formatting">
                        <button type="button" title="Bold" className={selectedStyle('bold') ? 'active' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => formatSelection({ bold: !selectedStyle('bold') })}><b>B</b></button>
                        <button type="button" title="Italic" className={selectedStyle('italic') ? 'active' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => formatSelection({ italic: !selectedStyle('italic') })}><i>I</i></button>
                        <button type="button" title="Underline" className={selectedStyle('underline') ? 'active' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => formatSelection({ underline: !selectedStyle('underline') })}><u>U</u></button>
                        {colorControl('Text', 'color')}
                        {colorControl('Highlight', 'background')}
                        <button type="button" title="Clear selected formatting" onMouseDown={(e) => e.preventDefault()} onClick={() => formatSelection({ color: undefined, background: undefined, bold: undefined, italic: undefined, underline: undefined })}>Clear</button>
                      </div>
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
                    <button onClick={() => edit({ x: (1280 - l.w) / 2 })}>
                      Center X
                    </button>
                    <button onClick={() => edit({ y: (720 - l.h) / 2 })}>
                      Center Y
                    </button>
                    <button onClick={() => reorder(0)}>Back</button>
                    <button onClick={() => reorder(a.layers.length - 1)}>
                      Front
                    </button>
                    <button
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
                  className={selected === i ? 'active' : ''}
                  onClick={() => select(i)}
                >
                  <Preview art={v} />
                  {styles[v.i]} {final === i ? '· Final' : ''}
                </button>
                <div className="row">
                  <button onClick={() => generate(i)}>
                    <RefreshCw />
                    Regenerate
                  </button>
                  <button onClick={() => select(arts.length, [...arts, v])}>
                    <Copy />
                    Duplicate
                  </button>
                </div>
              </section>
            ))}
          </div>
          <section>
            <div className="row">
              <h3>YouTube preview</h3>
              {['Desktop home', 'Mobile feed', 'Search', 'Suggested'].map(
                (m) => (
                  <button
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
                    mode === 'Mobile feed'
                      ? 285
                      : mode === 'Desktop home'
                        ? 400
                        : 540,
                  display: ['Search', 'Suggested'].includes(mode)
                    ? 'flex'
                    : 'block',
                  gap: 10,
                }}
              >
                <div
                  style={{
                    width:
                      mode === 'Suggested'
                        ? '42%'
                        : mode === 'Search'
                          ? '52%'
                          : '100%',
                    flexShrink: 0,
                  }}
                >
                  <Preview art={a} />
                </div>
                <div className="flex gap-2 mt-2">
                  {channel?.avatarUrl && (
                    <img
                      className="size-8 rounded-full"
                      src={channel.avatarUrl}
                    />
                  )}
                  <div>
                    <b>{title || 'Untitled video'}</b>
                    <p>{channel?.name || 'Choose a channel'}</p>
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
                    '1280 × 720': true,
                    '3–6 word headline': report.checks.headline,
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

