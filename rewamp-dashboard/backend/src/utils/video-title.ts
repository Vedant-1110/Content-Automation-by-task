import { prisma } from './prisma.js';

const PLACEHOLDER_TITLES = new Set([
  '',
  'untitled',
  'untitled post',
  'untitled video',
  'facebook post',
  'instagram post',
]);

export function normalizeTitleText(value: string | null | undefined): string {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isPlaceholderTitle(title: string | null | undefined): boolean {
  const norm = normalizeTitleText(title).toLowerCase();
  return PLACEHOLDER_TITLES.has(norm);
}

/**
 * Returns true when `title` is empty, a generic placeholder, or just a
 * truncated prefix of `caption` (which older sync code stored in SocialVideo.title).
 */
export function isTitleDerivedFromCaption(
  title: string | null | undefined,
  caption: string | null | undefined
): boolean {
  const normTitle = normalizeTitleText(title);
  if (!normTitle || isPlaceholderTitle(normTitle)) return true;

  const normCaption = normalizeTitleText(caption);
  if (!normCaption) return false;

  const titleCore = normTitle.replace(/\.{3}$/, '').trim().toLowerCase();
  if (!titleCore) return true;
  return normCaption.toLowerCase().startsWith(titleCore);
}

export function normalizeMediaUrl(url: string | null | undefined): string {
  const raw = String(url || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.protocol}//${parsed.host.toLowerCase()}${cleanPath}`;
  } catch {
    return raw.replace(/\/+$/, '');
  }
}

function captionKeys(caption: string | null | undefined): string[] {
  const norm = normalizeTitleText(caption).toLowerCase();
  if (norm.length < 24) return [];
  const keys = [norm.slice(0, 80)];
  if (norm.length >= 50) keys.push(norm.slice(0, 50));
  return keys;
}

export interface VideoTitleLookup {
  resolve: (params: {
    externalId?: string | null;
    url?: string | null;
    caption?: string | null;
    currentTitle?: string | null;
    nativeTitle?: string | null;
  }) => string | null;
}

/**
 * Builds a workspace-scoped lookup of real video titles from ContentDrafts
 * and non-caption SocialVideos (e.g. YouTube uploads) so Instagram, Facebook,
 * and YouTube calendar entries always display the video title instead of its caption.
 */
export async function buildWorkspaceTitleLookup(workspaceId: string): Promise<VideoTitleLookup> {
  const [drafts, videos] = await Promise.all([
    prisma.contentDraft.findMany({
      where: {
        workspaceId,
        NOT: [
          { title: { startsWith: '__COMMENT_' } },
          { title: { startsWith: '__PROD_PROJECT__:' } },
        ],
      },
      select: { title: true, body: true },
      orderBy: { updatedAt: 'desc' },
      take: 300,
    }),
    prisma.socialVideo.findMany({
      where: { socialAccount: { workspaceId } },
      select: { externalId: true, url: true, title: true, description: true },
      orderBy: { publishedAt: 'desc' },
      take: 300,
    }),
  ]);

  const byExternalId = new Map<string, string>();
  const byUrl = new Map<string, string>();
  const byCaptionPrefix = new Map<string, string>();

  const registerTitle = (
    title: string,
    opts: { externalId?: string | null; url?: string | null; caption?: string | null }
  ) => {
    if (isPlaceholderTitle(title)) return;
    const ext = String(opts.externalId || '').trim();
    if (ext) {
      if (!byExternalId.has(ext)) byExternalId.set(ext, title);
      const tail = ext.includes('_') ? ext.split('_').pop() : '';
      if (tail && !byExternalId.has(tail)) byExternalId.set(tail, title);
    }
    const normUrl = normalizeMediaUrl(opts.url);
    if (normUrl && !byUrl.has(normUrl)) byUrl.set(normUrl, title);

    for (const key of captionKeys(opts.caption)) {
      if (!byCaptionPrefix.has(key)) byCaptionPrefix.set(key, title);
    }
  };

  for (const draft of drafts) {
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(draft.body) as Record<string, unknown>;
    } catch {
      parsed = {};
    }

    const ytOverrideTitle =
      typeof (parsed.platformOverrides as Record<string, Record<string, unknown>> | undefined)?.youtube?.title === 'string'
        ? String((parsed.platformOverrides as Record<string, Record<string, unknown>>).youtube.title).trim()
        : '';
    const candidateTitle = normalizeTitleText(
      (!isPlaceholderTitle(draft.title) ? draft.title : '') ||
        (typeof parsed.title === 'string' && !isPlaceholderTitle(parsed.title) ? parsed.title : '') ||
        ytOverrideTitle
    );
    if (!candidateTitle) continue;

    const results = (parsed.results && typeof parsed.results === 'object'
      ? parsed.results
      : {}) as Record<string, Record<string, unknown>>;
    const targets = (parsed.targets && typeof parsed.targets === 'object'
      ? parsed.targets
      : {}) as Record<string, Record<string, unknown>>;

    for (const plat of ['youtube', 'instagram', 'facebook'] as const) {
      const r = results[plat];
      if (!r || typeof r !== 'object') continue;
      const inner = (r.result && typeof r.result === 'object' ? r.result : {}) as Record<string, unknown>;
      const ext =
        (typeof r.externalId === 'string' ? r.externalId : '') ||
        (typeof inner.videoId === 'string' ? inner.videoId : '') ||
        (typeof inner.mediaId === 'string' ? inner.mediaId : '') ||
        (typeof inner.id === 'string' ? inner.id : '');
      const url =
        (typeof r.url === 'string' ? r.url : '') ||
        (typeof inner.url === 'string' ? inner.url : '') ||
        (typeof inner.permalink === 'string' ? inner.permalink : '');
      registerTitle(candidateTitle, { externalId: ext, url });
    }

    for (const cap of [
      typeof parsed.caption === 'string' ? parsed.caption : '',
      typeof parsed.description === 'string' ? parsed.description : '',
      typeof targets.facebook?.description === 'string' ? targets.facebook.description : '',
    ]) {
      registerTitle(candidateTitle, { caption: cap });
    }
  }

  for (const v of videos) {
    if (!isTitleDerivedFromCaption(v.title, v.description)) {
      registerTitle(normalizeTitleText(v.title), {
        externalId: v.externalId,
        url: v.url,
        caption: v.description,
      });
    }
  }

  return {
    resolve({ externalId, url, caption, currentTitle, nativeTitle }) {
      const cleanNative = normalizeTitleText(nativeTitle);
      if (cleanNative && !isTitleDerivedFromCaption(cleanNative, caption)) {
        return cleanNative;
      }

      const ext = String(externalId || '').trim();
      if (ext) {
        const direct = byExternalId.get(ext);
        if (direct) return direct;
        const tail = ext.includes('_') ? ext.split('_').pop() : '';
        if (tail && byExternalId.get(tail)) return byExternalId.get(tail)!;
      }

      const normUrl = normalizeMediaUrl(url);
      if (normUrl && byUrl.get(normUrl)) return byUrl.get(normUrl)!;

      const cleanCurrent = normalizeTitleText(currentTitle);
      if (cleanCurrent && !isTitleDerivedFromCaption(cleanCurrent, caption)) {
        return cleanCurrent;
      }

      for (const key of captionKeys(caption)) {
        const matched = byCaptionPrefix.get(key);
        if (matched) return matched;
      }

      return null;
    },
  };
}
