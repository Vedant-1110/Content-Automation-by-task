export type ThumbnailPlatform = 'youtube' | 'instagram' | 'facebook';
export type ThumbnailAspectRatio = '16:9' | '9:16' | '4:5' | '1:1' | '1.91:1';

export interface ThumbnailPreset {
  platform: ThumbnailPlatform;
  contentType: string;
  label: string;
  width: number;
  height: number;
  aspectRatio: ThumbnailAspectRatio;
  safeZoneHint: string;
}

export const THUMBNAIL_PRESETS: ThumbnailPreset[] = [
  // YouTube
  {
    platform: 'youtube',
    contentType: 'long_video',
    label: 'Long Video',
    width: 3840,
    height: 2160,
    aspectRatio: '16:9',
    safeZoneHint:
      'Keep faces and primary subject centered within the inner 80% safe area; keep text away from outer edges and bottom-right timestamp overlay.',
  },
  {
    platform: 'youtube',
    contentType: 'shorts',
    label: 'Shorts',
    width: 2160,
    height: 3840,
    aspectRatio: '9:16',
    safeZoneHint:
      'Anchor face and headline in the upper-center 4:5 safe zone; avoid bottom 20% caption/title bar and right-edge action icons.',
  },
  {
    platform: 'youtube',
    contentType: 'live',
    label: 'Live Streams',
    width: 3840,
    height: 2160,
    aspectRatio: '16:9',
    safeZoneHint:
      'Keep faces and bold headline within the central 80% safe area, clear of top-left LIVE badge and bottom-right timestamp.',
  },
  {
    platform: 'youtube',
    contentType: 'podcast',
    label: 'Podcast Videos',
    width: 3840,
    height: 2160,
    aspectRatio: '16:9',
    safeZoneHint:
      'Frame host/guest faces and episode text inside the central 80% safe zone with clean margins away from edges and bottom-right timestamp.',
  },
  // Instagram
  {
    platform: 'instagram',
    contentType: 'reels',
    label: 'Reels Cover',
    width: 1080,
    height: 1920,
    aspectRatio: '9:16',
    safeZoneHint:
      'Center face, main subject, and headline inside the middle 1:1 / 4:5 profile-grid crop area; keep clear of top header, right-side icons, and bottom caption overlay.',
  },
  {
    platform: 'instagram',
    contentType: 'feed_portrait',
    label: 'Feed Portrait',
    width: 1080,
    height: 1350,
    aspectRatio: '4:5',
    safeZoneHint:
      'Keep face and key text inside the central 1:1 square safe zone so profile-grid cropping preserves the subject.',
  },
  {
    platform: 'instagram',
    contentType: 'feed_square',
    label: 'Feed Square',
    width: 1080,
    height: 1080,
    aspectRatio: '1:1',
    safeZoneHint:
      'Keep faces, subject, and headline comfortably inside a 10% inner margin away from all four edges.',
  },
  {
    platform: 'instagram',
    contentType: 'feed_landscape',
    label: 'Feed Landscape',
    width: 1080,
    height: 566,
    aspectRatio: '1.91:1',
    safeZoneHint:
      'Keep faces and headline within the central horizontal safe band, avoiding left/right edge cropping.',
  },
  {
    platform: 'instagram',
    contentType: 'stories',
    label: 'Stories',
    width: 1080,
    height: 1920,
    aspectRatio: '9:16',
    safeZoneHint:
      'Keep faces and text in the middle 65% vertical safe zone; leave top 15% (profile bar) and bottom 20% (reply bar) unobstructed.',
  },
  // Facebook
  {
    platform: 'facebook',
    contentType: 'reels',
    label: 'Reels',
    width: 1080,
    height: 1920,
    aspectRatio: '9:16',
    safeZoneHint:
      'Keep face and headline in the central 4:5 safe zone; avoid bottom 22% caption/controls and right-side reaction buttons.',
  },
  {
    platform: 'facebook',
    contentType: 'long_video',
    label: 'Long Videos',
    width: 1920,
    height: 1080,
    aspectRatio: '16:9',
    safeZoneHint:
      'Keep faces and headline within the central 80% safe area away from edges and bottom-right duration badge.',
  },
  {
    platform: 'facebook',
    contentType: 'feed_portrait',
    label: 'Feed Portrait',
    width: 1080,
    height: 1350,
    aspectRatio: '4:5',
    safeZoneHint:
      'Keep subject and headline inside the central 1:1 safe area with generous top/bottom margins.',
  },
  {
    platform: 'facebook',
    contentType: 'feed_square',
    label: 'Feed Square',
    width: 1080,
    height: 1080,
    aspectRatio: '1:1',
    safeZoneHint:
      'Keep faces and primary text within a 10% inner margin away from all edges.',
  },
  {
    platform: 'facebook',
    contentType: 'feed_landscape',
    label: 'Feed Landscape',
    width: 1920,
    height: 1080,
    aspectRatio: '16:9',
    safeZoneHint:
      'Keep faces and headline within the central 80% safe area away from outer edges.',
  },
  {
    platform: 'facebook',
    contentType: 'stories',
    label: 'Stories',
    width: 1080,
    height: 1920,
    aspectRatio: '9:16',
    safeZoneHint:
      'Keep faces and text in the middle 65% vertical safe zone; avoid top 15% and bottom 20% UI overlays.',
  },
  {
    platform: 'facebook',
    contentType: 'live',
    label: 'Live Streams',
    width: 1920,
    height: 1080,
    aspectRatio: '16:9',
    safeZoneHint:
      'Keep faces and headline inside the central 80% safe zone, clear of top-left LIVE indicator.',
  },
];

export function getThumbnailPreset(
  platform?: string,
  contentType?: string
): ThumbnailPreset | undefined {
  if (!platform) return undefined;
  const p = platform.toLowerCase();
  const matches = THUMBNAIL_PRESETS.filter((item) => item.platform === p);
  if (!matches.length) return undefined;
  if (contentType) {
    const exact = matches.find((item) => item.contentType === contentType);
    if (exact) return exact;
  }
  return matches[0];
}
