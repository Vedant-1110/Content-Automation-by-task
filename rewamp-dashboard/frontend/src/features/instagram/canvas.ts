export type Brand = {
  primaryColor: string;
  secondaryColor: string;
  fontFamily: string;
  brandName: string;
  voice: string;
};

export type AspectRatio = '9:16' | '1:1' | '16:9';

export const DIMENSIONS: Record<AspectRatio, { w: number; h: number; label: string }> = {
  '9:16': { w: 1080, h: 1920, label: '9:16 Reel Cover (1080×1920)' },
  '1:1': { w: 1080, h: 1080, label: '1:1 Square Feed (1080×1080)' },
  '16:9': { w: 1280, h: 720, label: '16:9 Video / Facebook (1280×720)' },
};

export type Idea = {
  i: number;
  headline: string;
  accent?: string;
  composition?: 'studio';
  image: string;
  source: string;
  prompt: string;
  ratio?: AspectRatio;
};

export const layer = (text = '', x = 64, y = 144, w = 620, h = 410) => ({
  text,
  x,
  y,
  w,
  h,
  image: '',
  shape: '',
  highlight: '',
  color: '#ffffff',
  font: '"Inter Variable", Inter, sans-serif',
  weight: 900,
  size: 126,
  stroke: 0,
  shadow: 8,
  opacity: 100,
  brightness: 100,
  contrast: 100,
});

export type Layer = ReturnType<typeof layer>;

export function compose(idea: Idea, b?: Brand, ratioOverride?: AspectRatio) {
  const ratio: AspectRatio = ratioOverride || idea.ratio || '9:16';
  const dim = DIMENSIONS[ratio];
  const { i, image, headline } = idea;

  let title: Layer;
  if (ratio === '9:16') {
    // Align each variant strictly with backend [SUBJECT PLACEMENT] & [NEGATIVE SPACE] safe zones
    // inside Instagram's 1:1 / 4:5 center profile-grid crop (x: 112..968, y: 420..1440):
    // Bold (0) & Clean (2) sit in upper safe band while hero subject stays lower-center;
    // Cinematic (1) sits in lower-middle safe band while hero stays upper-center.
    title =
      i === 1
        ? layer(headline, 112, 1080, 856, 340)
        : i === 2
          ? layer(headline, 112, 460, 856, 320)
          : layer(headline.toUpperCase(), 112, 440, 856, 320);
  } else if (ratio === '1:1') {
    title =
      i === 1
        ? layer(headline, 88, 630, 904, 320)
        : i === 2
          ? layer(headline, 88, 170, 904, 360)
          : layer(headline.toUpperCase(), 88, 300, 904, 420);
  } else {
    title =
      i === 1
        ? layer(headline, 80, 396, 1120, 258)
        : i === 2
          ? layer(headline, 668, 150, 540, 420)
          : layer(headline.toUpperCase(), 72, 124, 594, 478);
  }

  if (i === 2) {
    Object.assign(title, {
      color: '#ffffff',
      shadow: 16,
      stroke: 2,
      font: b?.fontFamily || title.font,
      size: ratio === '9:16' ? 108 : 104,
      weight: 800,
    });
  } else if (i === 1) {
    Object.assign(title, {
      font: 'Georgia',
      weight: 700,
      size: ratio === '9:16' ? 102 : 100,
      shadow: 16,
      stroke: 2,
    });
  } else {
    Object.assign(title, {
      size: ratio === '9:16' ? 118 : 124,
      stroke: 3,
      shadow: 16,
    });
  }

  const base = '#090e19';
  const suggested = idea.accent || b?.primaryColor || '';
  title.highlight =
    /^#[0-9a-f]{6}$/i.test(suggested) &&
    contrastRatio(luminance(suggested), luminance(base)) >= 4.5
      ? suggested
      : ['#ffdf32', '#f472b6', '#38bdf8'][i % 3];

  const layers: Layer[] = [title];
  if (b?.brandName) {
    layers.push({
      ...layer(b.brandName, title.x, ratio === '9:16' ? 436 : 56, Math.min(540, dim.w - title.x * 2), 48),
      size: 32,
      weight: 700,
      color: '#ffffff',
    });
  }

  return {
    ...idea,
    ratio,
    bg: '#101729',
    accent: title.highlight,
    layers,
    image,
    cropY: 50,
    brightness: 100,
    contrast: 100,
  };
}

export type Art = ReturnType<typeof compose>;

const cache = new Map<string, Promise<HTMLImageElement>>();

function decode(src: string) {
  if (!cache.has(src)) {
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(src)) {
      throw Error('Use a PNG, JPEG or WebP');
    }
    const img = new Image();
    img.src = src;
    if (cache.size > 24) cache.delete(cache.keys().next().value!);
    cache.set(
      src,
      img.decode().then(() => img),
    );
  }
  return cache.get(src)!;
}

export async function upload(file: File) {
  const img = await createImageBitmap(file);
  const c = document.createElement('canvas'),
    scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  c.width = img.width * scale;
  c.height = img.height * scale;
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return {
    image: c.toDataURL(
      file.type === 'image/png' ? 'image/png' : 'image/jpeg',
      0.9,
    ),
    ratio: c.width / c.height,
  };
}

const linear = (v: number) =>
  v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4;

function lum(r: number, g: number, b: number) {
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function luminance(hex: string) {
  const v = parseInt(hex.slice(1), 16);
  return lum(v >> 16, (v >> 8) & 255, v & 255);
}

function contrastRatio(a: number, b: number) {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function contrast(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  opacity: number,
) {
  const data = ctx.getImageData(
    Math.max(0, Math.floor(x)),
    Math.max(0, Math.floor(y)),
    Math.max(1, Math.ceil(w)),
    Math.max(1, Math.ceil(h)),
  );
  const ink = luminance(color);
  let min = Infinity;
  for (let row = 0; row < 3; row++)
    for (let col = 0; col < 11; col++) {
      const off =
        4 *
        (Math.floor(((row + 0.5) * data.height) / 3) * data.width +
          Math.floor(((col + 0.5) * data.width) / 11));
      const bg = lum(data.data[off], data.data[off + 1], data.data[off + 2]);
      min = Math.min(min, contrastRatio(bg, bg + ((ink - bg) * opacity) / 100));
    }
  return min;
}

function fit(ctx: CanvasRenderingContext2D, l: Layer) {
  const width = Math.max(40, l.w - l.stroke * 2 - 44);
  const maxHeight = Math.max(40, l.h - l.stroke * 2 - 20);
  for (let size = l.size; size >= 1; size--) {
    ctx.font = l.weight + ' ' + size + 'px ' + l.font;
    const lines: string[] = [];
    let line = '';
    for (const word of l.text.trim().split(/\s+/)) {
      const next = line ? line + ' ' + word : word;
      if (line && ctx.measureText(next).width > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
    if (
      lines.length * size * 1.14 <= maxHeight &&
      lines.every((s) => ctx.measureText(s).width <= width)
    )
      return { lines, size };
  }
  return { lines: [], size: 0 };
}

export async function render(a: Art) {
  const ratio: AspectRatio = a.ratio || '9:16';
  const dim = DIMENSIONS[ratio];
  const W = dim.w;
  const H = dim.h;

  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const checks = {
    readable: true,
    contrast: true,
    safe: true,
    headline: false,
  };
  const filter = (v: Pick<Layer, 'brightness' | 'contrast'>) =>
    'brightness(' + v.brightness + '%) contrast(' + v.contrast + '%)';

  g.fillStyle = a.bg;
  g.fillRect(0, 0, W, H);

  if (a.image) {
    const img = await decode(a.image);
    const panel = ratio === '16:9' && a.composition === 'studio' && a.i !== 1;
    const frame = panel ? 776 : W;
    const scale = Math.max(frame / img.width, H / img.height);
    g.filter = filter(a);
    g.drawImage(
      img,
      (panel && a.i === 0 ? 504 : 0) + (frame - img.width * scale) / 2,
      (H - img.height * scale) * ((a.cropY ?? 50) / 100),
      img.width * scale,
      img.height * scale,
    );
    g.filter = 'none';
  } else {
    // Clean minimal studio backdrop gradient (never draw geometric doodle swirls)
    const mesh = g.createRadialGradient(
      W * 0.5,
      H * 0.38,
      40,
      W * 0.5,
      H * 0.5,
      Math.max(W, H) * 0.72,
    );
    mesh.addColorStop(0, '#1e293b');
    mesh.addColorStop(0.55, '#0f172a');
    mesh.addColorStop(1, '#060a14');
    g.fillStyle = mesh;
    g.fillRect(0, 0, W, H);
  }

  const veil =
    ratio === '16:9' && a.i !== 1
      ? g.createLinearGradient(
          a.i === 2 ? W : 0,
          0,
          a.i === 2 ? 0 : W,
          0,
        )
      : a.i === 2
        ? g.createLinearGradient(0, 0, 0, H)
        : g.createLinearGradient(0, H, 0, 0);
  const base = '#080c19';
  veil.addColorStop(0, base + '8c');
  veil.addColorStop(0.35, base + '42');
  veil.addColorStop(0.68, base + '0f');
  veil.addColorStop(1, base + '00');
  g.fillStyle = veil;
  g.fillRect(0, 0, W, H);

  let first = true;
  for (const l of a.layers) {
    const { x, y, w, h } = l;
    if (x < 36 || y < 36 || x + w > W - 36 || y + h > H - 36) checks.safe = false;
    g.save();
    g.fillStyle = l.color;
    g.globalAlpha = l.opacity / 100;
    if (l.image) {
      g.filter = filter(l);
      const img = await decode(l.image),
        s = Math.min(w / img.width, h / img.height);
      g.drawImage(img, x, y, img.width * s, img.height * s);
    } else if (l.shape) {
      g.beginPath();
      g.roundRect(x, y, w, h, l.shape === 'Dot' ? Math.min(w, h) / 2 : 12);
      g.fill();
    } else {
      const { lines, size } = fit(g, l);
      if (first) {
        const count = l.text.trim().split(/\s+/).length;
        checks.headline = count >= 2 && count <= 6;
        first = false;
      }
      if (size < 34 || !l.text.trim()) checks.readable = false;
      g.shadowColor = '#0009';
      g.shadowBlur = l.shadow;
      g.textBaseline = 'middle';
      g.lineWidth = l.stroke * 2;
      g.lineJoin = 'round';
      if (a.i === 1 || ratio !== '16:9') g.textAlign = 'center';
      const centered = a.i === 1 || ratio !== '16:9';
      lines.forEach((s, j) => {
        const xx = x + (centered ? w / 2 : l.stroke),
          yy = y + h / 2 + (j - (lines.length - 1) / 2) * size * 1.12;
        const ink =
          l.highlight && j === lines.length - 1 ? l.highlight : l.color;
        const width = g.measureText(s).width;
        const left = xx - (centered ? width / 2 : 0);
        const score = () =>
          contrast(
            g,
            left,
            yy - size * 0.45,
            width,
            size * 0.9,
            ink,
            l.opacity,
          );
        if (l.highlight && score() < 3.5) {
          g.save();
          g.shadowBlur = 0;
          g.globalAlpha = 0.88;
          g.fillStyle = luminance(ink) > 0.18 ? '#070c14' : '#ffffff';
          const padX = 20;
          const pillX = Math.max(48, left - padX);
          const pillW = Math.min(W - pillX - 48, width + padX * 2);
          g.beginPath();
          g.roundRect(pillX, yy - size * 0.58, pillW, size * 1.16, 16);
          g.fill();
          g.restore();
        }
        if (score() < 3) checks.contrast = false;
        g.fillStyle = ink;
        if (l.stroke) g.strokeText(s, xx, yy);
        g.fillText(s, xx, yy);
      });
    }
    g.restore();
  }
  if (first) checks.readable = false;
  let jpeg = '';
  for (const quality of [0.92, 0.84, 0.72, 0.58]) {
    jpeg = c.toDataURL('image/jpeg', quality);
    if (jpeg.length < 2700000) break;
  }
  return { c, jpeg, checks, width: W, height: H };
}

export function download(url: string, name: string) {
  const link = document.createElement('a');
  link.download = name;
  link.href = url;
  link.click();
}
