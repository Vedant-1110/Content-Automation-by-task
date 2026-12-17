export type Brand = {
  primaryColor: string;
  secondaryColor: string;
  fontFamily: string;
  brandName: string;
  voice: string;
};
export type TextStyleRange = {
  start: number;
  end: number;
  color?: string;
  background?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
};
export type Idea = {
  i: number;
  headline: string;
  accent?: string;
  composition?: 'studio';
  image: string;
  source: string;
  prompt: string;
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
  styles: [] as TextStyleRange[],
  brightness: 100,
  contrast: 100,
});
export type Layer = ReturnType<typeof layer>;
export function compose(idea: Idea, b?: Brand) {
  const { i, image, headline } = idea;
  const title =
    i === 1
      ? layer(headline, 72, 410, 1136, 238)
      : i === 2
        ? layer(headline, 652, 150, 560, 420)
        : layer(headline.toUpperCase());
  if (i === 2)
    Object.assign(title, {
      color: '#101729',
      shadow: 0,
      font: b?.fontFamily || title.font,
    });
  if (i === 1) Object.assign(title, { font: 'Georgia', weight: 700 });
  const base = i === 2 ? '#faf9f4' : '#090e19';
  const suggested = idea.accent || b?.primaryColor || '';
  title.highlight =
    /^#[0-9a-f]{6}$/i.test(suggested) &&
    ratio(luminance(suggested), luminance(base)) >= 5
      ? suggested
      : ['#ffdf32', '#ffd18e', '#4134c9'][i];
  if (!i)
    Object.assign(title, {
      size: 156,
      stroke: 2,
      shadow: 14,
      w: 594,
      h: 478,
      y: 124,
    });
  if (i === 1) Object.assign(title, { size: 116, y: 396, h: 258, shadow: 16 });
  if (i === 2) Object.assign(title, { x: 684, w: 534, size: 120, weight: 800 });
  const layers = [title];
  if (b?.brandName)
    layers.push({
      ...layer(b.brandName, title.x, 54, 490, 62),
      size: 36,
      weight: 700,
      color: i === 2 ? '#101729' : '#ffffff',
    });
  return {
    ...idea,
    bg: i === 2 ? '#f5f7ff' : '#101729',
    accent: title.highlight,
    layers,
    image,
    cropY: idea.composition === "studio" && i === 1 ? 92 : 50,
    brightness: 100,
    contrast: 100,
  };
}
export type Art = ReturnType<typeof compose>;
const cache = new Map<string, Promise<HTMLImageElement>>();
function decode(src: string) {
  if (!cache.has(src)) {
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(src))
      throw Error('Use a PNG, JPEG or WebP');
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
function ratio(a: number, b: number) {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
// Sample across each line, including the area closest to the photograph.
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
    Math.floor(x),
    Math.floor(y),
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
      min = Math.min(min, ratio(bg, bg + ((ink - bg) * opacity) / 100));
    }
  return min;
}
function fit(ctx: CanvasRenderingContext2D, l: Layer) {
  const width = l.w - l.stroke * 2;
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
      lines.length * size * 1.12 <= l.h - l.stroke * 2 &&
      lines.every((s) => ctx.measureText(s).width <= width)
    )
      return { lines, size };
  }
  return { lines: [], size: 0 };
}
function styleAt(l: Layer, index: number): Omit<TextStyleRange, 'start' | 'end'> {
  return l.styles?.filter((r) => index >= r.start && index < r.end).at(-1) || {};
}
export async function render(a: Art) {
  const c = document.createElement('canvas');
  c.width = 1280;
  c.height = 720;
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
  g.fillRect(0, 0, 1280, 720);
  if (a.image) {
    const img = await decode(a.image),
      panel = a.composition === 'studio' && a.i !== 1,
      frame = panel ? 776 : 1280,
      scale = Math.max(frame / img.width, 720 / img.height);
    g.filter = filter(a);
    g.drawImage(
      img,
      (panel && a.i === 0 ? 504 : 0) + (frame - img.width * scale) / 2,
      (720 - img.height * scale) * ((a.cropY ?? 50) / 100),
      img.width * scale,
      img.height * scale,
    );
    g.filter = 'none';
  } else {
    // Editorial geometric compositions for offline use.
    g.save();
    g.translate([966, 640, 310][a.i], [340, 234, 350][a.i]);
    g.rotate(-0.32);
    for (let j = 0; j < 13; j++) {
      g.strokeStyle =
        j % 3 === 0 ? '#ff8258' : j % 3 === 1 ? a.accent : '#939cfa';
      g.lineWidth = 20;
      g.beginPath();
      if (a.i === 2)
        g.roundRect(
          -248 + j * 16,
          -248 + j * 16,
          496 - j * 32,
          496 - j * 32,
          54,
        );
      else
        g.ellipse(
          0,
          j * 17 - 95,
          300 - j * 12,
          160 - j * 9,
          j * 0.1,
          0,
          Math.PI * 2,
        );
      g.stroke();
    }
    g.restore();
  }
  const veil =
    a.i === 1
      ? g.createLinearGradient(0, 720, 0, 0)
      : g.createLinearGradient(
          a.i === 2 ? 1280 : 0,
          0,
          a.i === 2 ? 0 : 1280,
          0,
        );
  const base = a.i === 2 ? '#f8fafc' : '#080c19';
  if (a.composition === 'studio') {
    veil.addColorStop(0, base);
    veil.addColorStop(a.i === 1 ? 0.18 : 0.4, base + 'fc');
    veil.addColorStop(a.i === 1 ? 0.32 : 0.51, base + 'c9');
    veil.addColorStop(a.i === 1 ? 0.55 : 0.66, base + '00');
  } else {
    veil.addColorStop(0, base + 'fa');
    veil.addColorStop(a.i === 1 ? 0.25 : 0.44, base + 'de');
    veil.addColorStop(0.72, base + '00');
  }
  g.fillStyle = veil;
  g.fillRect(0, 0, 1280, 720);
  let first = true;
  for (const l of a.layers) {
    const { x, y, w, h } = l;
    if (x < 36 || y < 36 || x + w > 1244 || y + h > 684) checks.safe = false;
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
        checks.headline = count >= 3 && count <= 6;
        first = false;
      }
      if (size < 34 || !l.text.trim()) checks.readable = false;
      g.shadowColor = '#0009';
      g.shadowBlur = l.shadow;
      g.textBaseline = 'middle';
      g.lineWidth = l.stroke * 2;
      g.lineJoin = 'round';
      if (a.i === 1) g.textAlign = 'center';
      lines.forEach((s, j) => {
        const xx = x + (a.i === 1 ? w / 2 : l.stroke),
          yy = y + h / 2 + (j - (lines.length - 1) / 2) * size * 1.12;
        const ink =
          l.highlight && j === lines.length - 1 ? l.highlight : l.color;
        const width = g.measureText(s).width;
        const left = xx - (a.i === 1 ? width / 2 : 0);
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
          g.globalAlpha = 0.89;
          g.fillStyle = luminance(ink) > 0.18 ? '#070c14' : '#ffffff';
          g.beginPath();
          g.roundRect(left - 10, yy - size * 0.54, width + 20, size * 1.08, 10);
          g.fill();
          g.restore();
        }
        if (score() < 3) checks.contrast = false;
        const lineStart = l.text.indexOf(s, j ? l.text.indexOf(lines[j - 1]) + lines[j - 1].length : 0);
        const parts: Array<{ text: string; style: ReturnType<typeof styleAt> }> = [];
        let part = '';
        let previous = '';
        for (let char = 0; char < s.length; char++) {
          const style = styleAt(l, Math.max(0, lineStart) + char);
          const key = JSON.stringify(style);
          if (part && key !== previous) {
            parts.push({ text: part, style: styleAt(l, Math.max(0, lineStart) + char - 1) });
            part = '';
          }
          part += s[char];
          previous = key;
        }
        if (part) parts.push({ text: part, style: styleAt(l, Math.max(0, lineStart) + s.length - 1) });
        const richWidth = parts.reduce((total, part) => {
          const style = part.style;
          g.font = `${style.italic ? 'italic ' : ''}${style.bold ? 700 : l.weight} ${size}px ${l.font}`;
          return total + g.measureText(part.text).width;
        }, 0);
        let cursor = (a.i === 1 ? w / 2 : x + l.stroke) - (a.i === 1 ? richWidth / 2 : 0);
        g.textAlign = 'left';
        for (const part of parts) {
          const style = part.style;
          g.font = `${style.italic ? 'italic ' : ''}${style.bold ? 700 : l.weight} ${size}px ${l.font}`;
          const partWidth = g.measureText(part.text).width;
          if (style.background) {
            g.save();
            g.shadowBlur = 0;
            g.fillStyle = style.background;
            g.globalAlpha = l.opacity / 100;
            g.fillRect(cursor - 3, yy - size * 0.5, partWidth + 6, size);
            g.restore();
          }
          g.fillStyle = style.color || ink;
          if (l.stroke) g.strokeText(part.text, cursor, yy);
          g.fillText(part.text, cursor, yy);
          if (style.underline) {
            g.save();
            g.shadowBlur = 0;
            g.strokeStyle = style.color || ink;
            g.lineWidth = Math.max(2, size / 18);
            g.beginPath();
            g.moveTo(cursor, yy + size * 0.38);
            g.lineTo(cursor + partWidth, yy + size * 0.38);
            g.stroke();
            g.restore();
          }
          cursor += partWidth;
        }
        g.textAlign = a.i === 1 ? 'center' : 'left';
      });
    }
    g.restore();
  }
  if (first) checks.readable = false;
  let jpeg = '';
  for (const quality of [0.94, 0.86, 0.75, 0.6]) {
    jpeg = c.toDataURL('image/jpeg', quality);
    if (jpeg.length < 2700000) break;
  }
  return { c, jpeg, checks };
}
export function download(url: string, name: string) {
  const link = document.createElement('a');
  link.download = name;
  link.href = url;
  link.click();
}

