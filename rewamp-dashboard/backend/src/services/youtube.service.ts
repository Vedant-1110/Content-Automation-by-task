import { google, youtube_v3 } from 'googleapis';
import { prisma } from '../utils/prisma.js';
import { processAutomaticReply } from './automatic-reply.service.js';

function getYouTubeClient(): youtube_v3.Youtube {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    throw new Error(
      'YOUTUBE_API_KEY is not configured in backend environment variables.'
    );
  }
  return google.youtube({ version: 'v3', auth: apiKey });
}

function sanitizeYouTubeError(err: unknown): Error {
  const anyErr = err as {
    code?: number;
    status?: number;
    message?: string;
    errors?: Array<{ reason?: string; message?: string }>;
    response?: { status?: number; data?: { error?: { message?: string; errors?: Array<{ reason?: string }> } } };
  };
  const status = anyErr?.code ?? anyErr?.status ?? anyErr?.response?.status;
  const reasons = [
    ...(anyErr?.errors || []),
    ...(anyErr?.response?.data?.error?.errors || []),
  ]
    .map((e) => e.reason || '')
    .join(' ');
  const rawMsg =
    anyErr?.response?.data?.error?.message ||
    anyErr?.message ||
    'YouTube Data API request failed.';
  const safeMsg = rawMsg
    .replace(/key=[A-Za-z0-9_-]+/gi, 'key=[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');

  if (status === 403 && /quotaExceeded|dailyLimitExceeded/i.test(`${reasons} ${safeMsg}`)) {
    return new Error('YouTube API daily quota exceeded. Please try again later or reduce refresh frequency.');
  }
  if (status === 403 && /accessNotConfigured|forbidden/i.test(`${reasons} ${safeMsg}`)) {
    return new Error('YouTube Data API v3 access is not enabled for the configured API key.');
  }
  if (status === 400 && /keyInvalid|API key not valid/i.test(`${reasons} ${safeMsg}`)) {
    return new Error('YouTube API key is invalid or misconfigured on the backend.');
  }
  if (/timeout|aborted|ETIMEDOUT/i.test(safeMsg)) {
    return new Error('YouTube API request timed out. Please try again.');
  }
  return new Error(safeMsg);
}

async function withRetry<T>(fn: () => Promise<T>, retries = 2, delayMs = 800): Promise<T> {
  try {
    return await fn();
  } catch (err: unknown) {
    const status = (err as { code?: number; status?: number })?.code ?? (err as { status?: number })?.status;
    if (retries > 0 && (status === 429 || (status && status >= 500))) {
      await new Promise((r) => setTimeout(r, delayMs));
      return withRetry(fn, retries - 1, delayMs * 2);
    }
    throw sanitizeYouTubeError(err);
  }
}

export interface ResolvedChannel {
  channelId: string;
  title: string;
  description: string;
  customUrl: string | null;
  thumbnailUrl: string | null;
  subscriberCount: number;
  viewCount: bigint;
  videoCount: number;
  uploadsPlaylistId: string | null;
}

export async function resolveYouTubeChannel(
  rawInput: string,
  authorizedClient?: youtube_v3.Youtube
): Promise<ResolvedChannel> {
  const yt = authorizedClient ?? getYouTubeClient();
  const input = rawInput.trim();

  let channelId: string | undefined;
  let handle: string | undefined;

  if (input.startsWith('UC') && input.length >= 20 && !input.includes('/')) {
    channelId = input;
  } else if (input.startsWith('@')) {
    handle = input;
  } else {
    try {
      const url = new URL(input.startsWith('http') ? input : `https://${input}`);
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts[0] === 'channel' && parts[1]) {
        channelId = parts[1];
      } else if (parts[0]?.startsWith('@')) {
        handle = parts[0];
      } else if (parts[0] === 'c' || parts[0] === 'user') {
        handle = parts[1];
      }
    } catch {
      handle = input.startsWith('@') ? input : `@${input}`;
    }
  }

  const params: youtube_v3.Params$Resource$Channels$List = {
    part: ['snippet', 'statistics', 'contentDetails'],
    maxResults: 1,
  };

  if (channelId) {
    params.id = [channelId];
  } else if (handle) {
    params.forHandle = handle.startsWith('@') ? handle : `@${handle}`;
  }

  let res = await withRetry(() => yt.channels.list(params));
  let item = res.data.items?.[0];

  // Fallback to search.list if forHandle didn't match
  if (!item && !channelId) {
    const searchRes = await withRetry(() =>
      yt.search.list({
        part: ['snippet'],
        q: input,
        type: ['channel'],
        maxResults: 1,
      })
    );
    const foundId = searchRes.data.items?.[0]?.snippet?.channelId;
    if (foundId) {
      res = await withRetry(() =>
        yt.channels.list({
          part: ['snippet', 'statistics', 'contentDetails'],
          id: [foundId],
        })
      );
      item = res.data.items?.[0];
    }
  }

  if (!item || !item.id) {
    throw new Error(`YouTube channel not found for "${rawInput}".`);
  }

  const snippet = item.snippet;
  const stats = item.statistics;
  const contentDetails = item.contentDetails;

  return {
    channelId: item.id,
    title: snippet?.title || 'Untitled Channel',
    description: snippet?.description || '',
    customUrl: snippet?.customUrl || null,
    thumbnailUrl:
      snippet?.thumbnails?.high?.url ||
      snippet?.thumbnails?.medium?.url ||
      snippet?.thumbnails?.default?.url ||
      null,
    subscriberCount: Number(stats?.subscriberCount || 0),
    viewCount: BigInt(stats?.viewCount || '0'),
    videoCount: Number(stats?.videoCount || 0),
    uploadsPlaylistId: contentDetails?.relatedPlaylists?.uploads || null,
  };
}

export async function syncYouTubeAccount(socialAccountId: string): Promise<{
  videosSynced: number;
  commentsSynced: number;
}> {
  const account = await prisma.socialAccount.findUnique({
    where: { id: socialAccountId },
    include: { youtubeChannel: true },
  });

  if (!account || account.platform !== 'YOUTUBE') {
    throw new Error('YouTube social account not found');
  }

  const syncJob = await prisma.syncJob.create({
    data: {
      socialAccountId: account.id,
      status: 'RUNNING',
    },
  });

  try {
    // OAuth-connected channels must be read with their authorized Google
    // client. The public API-key client can omit private/unlisted uploads and
    // can make a newly uploaded Short appear to be missing.
    const yt = account.connectionType === 'OAUTH_AUTHORIZED'
      ? await (await import('./google-oauth.service.js')).getAuthorizedYouTubeClient(account.id)
      : getYouTubeClient();
    const channelData = await resolveYouTubeChannel(account.externalId, yt);

    // Update SocialAccount & YouTubeChannel
    await prisma.socialAccount.update({
      where: { id: account.id },
      data: {
        name: channelData.title,
        handle: channelData.customUrl || account.handle,
        avatarUrl: channelData.thumbnailUrl || account.avatarUrl,
        followerCount: channelData.subscriberCount,
        status: 'ACTIVE',
        lastSyncedAt: new Date(),
      },
    });

    const channelFields = {
      title: channelData.title,
      description: channelData.description,
      customUrl: channelData.customUrl,
      thumbnailUrl: channelData.thumbnailUrl,
      subscriberCount: channelData.subscriberCount,
      viewCount: channelData.viewCount,
      videoCount: channelData.videoCount,
      uploadsPlaylistId: channelData.uploadsPlaylistId,
    };
    const existingChannel = await prisma.youTubeChannel.findFirst({
      where: { channelId: channelData.channelId, socialAccount: { workspaceId: account.workspaceId } },
      include: { socialAccount: { select: { id: true, workspaceId: true } } },
    });

    if (existingChannel && existingChannel.socialAccountId !== account.id) {
      if (existingChannel.socialAccount.workspaceId !== account.workspaceId) {
        throw new Error('This YouTube channel is already connected to another workspace.');
      }
      // A previous connection in this workspace owns the same global channel
      // row. Move the metadata row to the current account instead of failing
      // on YouTubeChannel.channelId uniqueness.
      await prisma.youTubeChannel.deleteMany({ where: { socialAccountId: account.id } });
      await prisma.youTubeChannel.update({ where: { id: existingChannel.id }, data: { socialAccountId: account.id, ...channelFields } });
    } else {
      await prisma.youTubeChannel.upsert({
        where: { socialAccountId: account.id },
        create: { socialAccountId: account.id, channelId: channelData.channelId, ...channelFields },
        update: channelFields,
      });
    }

    let videosSynced = 0;
    let commentsSynced = 0;

    // Fetch uploaded videos via uploadsPlaylistId (cost-efficient: 1 unit per call)
    if (channelData.uploadsPlaylistId) {
      let videoIds: string[] = [];
      try {
        let pageToken: string | undefined;
        do {
          const playlistRes = await withRetry(() =>
            yt.playlistItems.list({
              part: ['contentDetails'],
              playlistId: channelData.uploadsPlaylistId!,
              maxResults: 50,
              pageToken,
            })
          );

          videoIds.push(
            ...(playlistRes.data.items || [])
              .map((i) => i.contentDetails?.videoId)
              .filter((id): id is string => Boolean(id))
          );
          pageToken = playlistRes.data.nextPageToken || undefined;
        } while (pageToken);
      } catch (playlistErr) {
        // Channels with 0 public videos do not have an active uploads playlist yet
        console.warn(`Uploads playlist skipped for ${channelData.channelId}:`, (playlistErr as Error).message);
      }

      if (videoIds.length > 0) {
        // videos.list accepts at most 50 IDs per request.
        for (let start = 0; start < videoIds.length; start += 50) {
          const videosRes = await withRetry(() =>
            yt.videos.list({
              part: ['snippet', 'statistics', 'contentDetails'],
              id: videoIds.slice(start, start + 50),
            })
          );

          for (const v of videosRes.data.items || []) {
          if (!v.id) continue;
          const upsertedVideo = await prisma.socialVideo.upsert({
            where: {
              socialAccountId_externalId: {
                socialAccountId: account.id,
                externalId: v.id,
              },
            },
            create: {
              socialAccountId: account.id,
              externalId: v.id,
              title: v.snippet?.title || 'Untitled Video',
              description: v.snippet?.description || '',
              thumbnailUrl:
                v.snippet?.thumbnails?.high?.url ||
                v.snippet?.thumbnails?.medium?.url ||
                null,
              publishedAt: v.snippet?.publishedAt ? new Date(v.snippet.publishedAt) : null,
              duration: v.contentDetails?.duration || null,
              viewCount: BigInt(v.statistics?.viewCount || '0'),
              likeCount: Number(v.statistics?.likeCount || 0),
              commentCount: Number(v.statistics?.commentCount || 0),
              tags: v.snippet?.tags || [],
              categoryId: v.snippet?.categoryId || null,
              url: `https://www.youtube.com/watch?v=${v.id}`,
            },
            update: {
              title: v.snippet?.title || 'Untitled Video',
              description: v.snippet?.description || '',
              thumbnailUrl:
                v.snippet?.thumbnails?.high?.url ||
                v.snippet?.thumbnails?.medium?.url ||
                null,
              duration: v.contentDetails?.duration || null,
              viewCount: BigInt(v.statistics?.viewCount || '0'),
              likeCount: Number(v.statistics?.likeCount || 0),
              commentCount: Number(v.statistics?.commentCount || 0),
              tags: v.snippet?.tags || [],
              categoryId: v.snippet?.categoryId || null,
            },
          });
          videosSynced++;

          // Fetch top-level comments & replies for the 10 most recent videos
          if (videosSynced <= 10) {
            try {
              const threadsRes = await withRetry(() =>
                yt.commentThreads.list({
                  part: ['snippet', 'replies'],
                  videoId: v.id!,
                  maxResults: 20,
                  order: 'time',
                })
              );

              for (const thread of threadsRes.data.items || []) {
                const topComment = thread.snippet?.topLevelComment;
                if (!thread.id || !topComment?.snippet) continue;

                const cs = topComment.snippet;
                const publishedAt = cs.publishedAt ? new Date(cs.publishedAt) : new Date();

                const conv = await prisma.inboxConversation.upsert({
                  where: {
                    socialAccountId_externalThreadId: {
                      socialAccountId: account.id,
                      externalThreadId: thread.id,
                    },
                  },
                  create: {
                    socialAccountId: account.id,
                    videoId: upsertedVideo.id,
                    externalThreadId: thread.id,
                    platform: 'YOUTUBE',
                    authorName: cs.authorDisplayName || 'YouTube User',
                    authorAvatarUrl: cs.authorProfileImageUrl || null,
                    authorChannelId: cs.authorChannelId?.value || null,
                    lastMessageText: cs.textDisplay || cs.textOriginal || '',
                    lastMessageAt: publishedAt,
                    status: 'UNREAD',
                    unreadCount: 1,
                  },
                  update: {
                    authorName: cs.authorDisplayName || 'YouTube User',
                    authorAvatarUrl: cs.authorProfileImageUrl || null,
                  },
                });

                // Upsert top-level comment
                await prisma.inboxMessage.upsert({
                  where: {
                    conversationId_externalId: {
                      conversationId: conv.id,
                      externalId: topComment.id || thread.id,
                    },
                  },
                  create: {
                    conversationId: conv.id,
                    externalId: topComment.id || thread.id,
                    authorName: cs.authorDisplayName || 'YouTube User',
                    authorAvatarUrl: cs.authorProfileImageUrl || null,
                    isFromOwner: cs.authorChannelId?.value === channelData.channelId,
                    text: cs.textOriginal || cs.textDisplay || '',
                    likeCount: Number(cs.likeCount || 0),
                    publishedAt,
                  },
                  update: {
                    likeCount: Number(cs.likeCount || 0),
                    text: cs.textOriginal || cs.textDisplay || '',
                  },
                });
                if (cs.authorChannelId?.value !== channelData.channelId) {
                  await processAutomaticReply({
                    conversationId: conv.id,
                    workspaceId: account.workspaceId,
                    socialAccountId: account.id,
                    platform: 'YOUTUBE',
                    authorName: cs.authorDisplayName || 'YouTube User',
                    text: cs.textOriginal || cs.textDisplay || '',
                    videoTitle: v.snippet?.title,
                  });
                }
                commentsSynced++;

                // Upsert replies if any
                for (const reply of thread.replies?.comments || []) {
                  if (!reply.id || !reply.snippet) continue;
                  const rs = reply.snippet;
                  await prisma.inboxMessage.upsert({
                    where: {
                      conversationId_externalId: {
                        conversationId: conv.id,
                        externalId: reply.id,
                      },
                    },
                    create: {
                      conversationId: conv.id,
                      externalId: reply.id,
                      authorName: rs.authorDisplayName || 'YouTube User',
                      authorAvatarUrl: rs.authorProfileImageUrl || null,
                      isFromOwner: rs.authorChannelId?.value === channelData.channelId,
                      text: rs.textOriginal || rs.textDisplay || '',
                      likeCount: Number(rs.likeCount || 0),
                      publishedAt: rs.publishedAt ? new Date(rs.publishedAt) : new Date(),
                    },
                    update: {
                      likeCount: Number(rs.likeCount || 0),
                    },
                  });
                  commentsSynced++;
                }
              }
            } catch (commentErr) {
              // Comments may be disabled on a specific video; continue syncing others
              console.warn(`Comments skipped for video ${v.id}:`, (commentErr as Error).message);
            }
          }
          }
        }
      }
    }

    await prisma.syncJob.update({
      where: { id: syncJob.id },
      data: {
        status: 'SUCCESS',
        itemsSynced: videosSynced + commentsSynced,
        completedAt: new Date(),
      },
    });

    return { videosSynced, commentsSynced };
  } catch (err) {
    await prisma.syncJob.update({
      where: { id: syncJob.id },
      data: {
        status: 'FAILED',
        errorMessage: (err as Error).message,
        completedAt: new Date(),
      },
    });
    await prisma.socialAccount.update({
      where: { id: account.id },
      data: { status: 'ERROR' },
    });
    throw err;
  }
}

function mapYouTubeTrendItem(v: {
  id?: string | null;
  snippet?: {
    title?: string | null;
    description?: string | null;
    tags?: string[] | null;
    channelTitle?: string | null;
    channelId?: string | null;
    publishedAt?: string | null;
    thumbnails?: {
      maxres?: { url?: string | null };
      high?: { url?: string | null };
      medium?: { url?: string | null };
    } | null;
  } | null;
  statistics?: {
    viewCount?: string | null;
    likeCount?: string | null;
    commentCount?: string | null;
  } | null;
  contentDetails?: { duration?: string | null } | null;
}) {
  const viewCount =
    v.statistics?.viewCount !== undefined && v.statistics?.viewCount !== null
      ? Number(v.statistics.viewCount)
      : null;
  const likeCount =
    v.statistics?.likeCount !== undefined && v.statistics?.likeCount !== null
      ? Number(v.statistics.likeCount)
      : null;
  const commentCount =
    v.statistics?.commentCount !== undefined && v.statistics?.commentCount !== null
      ? Number(v.statistics.commentCount)
      : null;

  return {
    id: v.id,
    title: v.snippet?.title,
    description: v.snippet?.description ? v.snippet.description.slice(0, 600) : '',
    tags: Array.isArray(v.snippet?.tags) ? v.snippet!.tags.slice(0, 12) : [],
    channelTitle: v.snippet?.channelTitle,
    publishedAt: v.snippet?.publishedAt,
    missing: [viewCount === null, likeCount === null, commentCount === null],
    statsAvailability: {
      views: viewCount !== null,
      likes: likeCount !== null,
      comments: commentCount !== null,
    },
    channelId: v.snippet?.channelId,
    thumbnailUrl:
      v.snippet?.thumbnails?.maxres?.url ||
      v.snippet?.thumbnails?.high?.url ||
      v.snippet?.thumbnails?.medium?.url,
    viewCount,
    likeCount,
    commentCount,
    duration: v.contentDetails?.duration || null,
    url: `https://www.youtube.com/watch?v=${v.id}`,
  };
}

export async function searchYouTubeTrends(opts: {
  query?: string;
  regionCode?: string;
  videoCategoryId?: string;
  maxResults?: number;
  publishedAfter?: string; publishedBefore?: string;
  format?: 'all' | 'shorts' | 'long';
  strictCountry?: boolean;
  ytClient?: youtube_v3.Youtube;
}) {
  const yt = opts.ytClient ?? getYouTubeClient();
  const maxResults = Math.min(opts.maxResults || 12, 50);

  if (!opts.query?.trim()) {
    const res = await withRetry(() =>
      yt.videos.list({
        part: ['snippet', 'statistics', 'contentDetails'],
        chart: 'mostPopular',
        regionCode: opts.regionCode && opts.regionCode !== 'WW' ? opts.regionCode : 'US',
        videoCategoryId: opts.videoCategoryId || undefined,
        maxResults,
      })
    );
    const rawItems = (res.data.items || []).map(mapYouTubeTrendItem);
    const scoreById = new Map(rankTrendVideos(rawItems).map((r) => [r.id, r]));
    const channelIds = [...new Set(rawItems.map((v) => v.channelId).filter((id): id is string => Boolean(id)))].slice(0, 50);
    const channels = channelIds.length
      ? await withRetry(() => yt.channels.list({ part: ['snippet'], id: channelIds })).catch(() => null)
      : null;
    const chartOrdered = rawItems.map((item) => {
      const scored = scoreById.get(item.id) || {
        ...item,
        engagementRate: null,
        viewsPerDay: null,
        trendScore: 0,
      };
      const ch = channels?.data.items?.find((c) => c.id === item.channelId);
      return {
        ...scored,
        avatar: ch?.snippet?.thumbnails?.default?.url,
        channelCountry: ch?.snippet?.country,
      };
    });
    return chartOrdered.filter((v) => {
      const [h, m, s] = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(v.duration || '')?.slice(1).map((n) => Number(n || 0)) || [];
      const seconds = h * 3600 + m * 60 + s;
      return opts.format === 'shorts' ? seconds <= 180 : opts.format === 'long' ? seconds > 180 : true;
    });
  }

  // Fetch up to 50 search candidates in a single 100-unit search.list call so country/format filtering has a full pool
  const searchPoolSize = opts.regionCode && opts.regionCode !== 'WW'
    ? Math.min(50, Math.max(36, maxResults * 2))
    : Math.min(50, Math.max(25, maxResults));

  const searchRes = await withRetry(() =>
    yt.search.list({
      part: ['snippet'],
      q: opts.query,
      type: ['video'],
      regionCode: opts.regionCode && opts.regionCode !== 'WW' ? opts.regionCode : undefined,
      videoCategoryId: opts.videoCategoryId || undefined,
      maxResults: searchPoolSize,
      order: opts.regionCode && opts.regionCode !== 'WW' ? 'relevance' : 'viewCount',
      publishedAfter: opts.publishedAfter, publishedBefore:opts.publishedBefore,
      videoDuration: opts.format === 'shorts' ? 'short' : undefined,
    })
  );

  const ids = Array.from(
    new Set(
      (searchRes.data.items || [])
        .map((i) => i.id?.videoId)
        .filter((id): id is string => Boolean(id))
    )
  ).slice(0, 50);

  if (ids.length === 0) return [];

  const videosRes = await withRetry(() =>
    yt.videos.list({
      part: ['snippet', 'statistics', 'contentDetails'],
      id: ids,
    })
  );

  const ranked = rankTrendVideos((videosRes.data.items || []).map(mapYouTubeTrendItem));
  const uniqueChannelIds = [...new Set(ranked.map((v) => v.channelId).filter((id): id is string => Boolean(id)))].slice(0, 50);
  const channels = uniqueChannelIds.length
    ? await withRetry(() => yt.channels.list({ part: ['snippet'], id: uniqueChannelIds })).catch(() => null)
    : null;
  const formatFiltered = ranked.filter((v) => {
    const [h, m, s] = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(v.duration || '')?.slice(1).map((n) => Number(n || 0)) || [];
    const seconds = h * 3600 + m * 60 + s;
    return opts.format === 'shorts' ? seconds <= 180 : opts.format === 'long' ? seconds > 180 : true;
  }).map((v) => {
    const ch = channels?.data.items?.find((c) => c.id === v.channelId);
    return { ...v, avatar: ch?.snippet?.thumbnails?.default?.url, channelCountry: ch?.snippet?.country };
  });

  if (opts.regionCode && opts.regionCode !== 'WW') {
    const targetCountry = opts.regionCode.toUpperCase();
    const countryMatched = formatFiltered.filter(
      (v) => v.channelCountry?.toUpperCase() === targetCountry
    );
    if (opts.strictCountry) {
      return countryMatched.slice(0, maxResults).map((v) => ({ ...v, countryVerified: true }));
    }
    // Exclude clearly mismatched countries even when strictCountry is false
    const nonMismatched = formatFiltered.filter(
      (v) => !v.channelCountry || v.channelCountry.toUpperCase() === targetCountry
    );
    return nonMismatched.slice(0, maxResults).map((v) => ({
      ...v,
      countryVerified: v.channelCountry?.toUpperCase() === targetCountry,
    }));
  }
  return formatFiltered.slice(0, maxResults).map((v) => ({ ...v, countryVerified: false }));
}
export type RankedTrendVideo = {
  missing?: boolean[];
  statsAvailability?: { views: boolean; likes: boolean; comments: boolean };
  channelId?: string | null;
  id: string | null | undefined;
  title: string | null | undefined;
  description?: string;
  tags?: string[];
  channelTitle: string | null | undefined;
  publishedAt: string | null | undefined;
  thumbnailUrl: string | null | undefined;
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
  duration: string | null;
  url: string;
  engagementRate: number | null;
  viewsPerDay: number | null;
  trendScore: number;
};

/** Public-API ranking; views/day is an age-based estimate rather than historical growth. */
export function rankTrendVideos(videos: Array<Omit<RankedTrendVideo, 'engagementRate' | 'viewsPerDay' | 'trendScore'>>): RankedTrendVideo[] {
  const now = Date.now();
  const enriched = videos.map((video) => {
    const ageDays = Math.max(1 / 24, (now - new Date(video.publishedAt || now).getTime()) / 86_400_000);
    const views = typeof video.viewCount === 'number' ? video.viewCount : null;
    const likes = typeof video.likeCount === 'number' ? video.likeCount : null;
    const comments = typeof video.commentCount === 'number' ? video.commentCount : null;
    const engagementRate =
      views !== null && views > 0 && (likes !== null || comments !== null)
        ? (((likes ?? 0) + (comments ?? 0)) / views) * 100
        : null;
    const viewsPerDay = views !== null ? views / ageDays : null;
    return {
      ...video,
      engagementRate,
      viewsPerDay,
      _normViews: views ?? 0,
      _normLikes: likes ?? 0,
      _normEng: engagementRate ?? 0,
      _normVpd: viewsPerDay ?? 0,
      recency: 1 / Math.max(1, ageDays),
    };
  });
  const max = (key: '_normViews' | '_normLikes' | '_normEng' | '_normVpd' | 'recency') =>
    Math.max(0, ...enriched.map((item) => item[key]));
  const [viewsMax, likesMax, engMax, vpdMax, recencyMax] = [
    max('_normViews'),
    max('_normLikes'),
    max('_normEng'),
    max('_normVpd'),
    max('recency'),
  ];
  const score = (value: number, maximum: number) => (maximum ? value / maximum : 0);
  return enriched
    .map(({ recency: freshness, _normViews, _normLikes, _normEng, _normVpd, ...video }) => ({
      ...video,
      trendScore: Math.round(
        100 *
          (score(_normViews, viewsMax) * 0.3 +
            score(_normLikes, likesMax) * 0.2 +
            score(_normEng, engMax) * 0.2 +
            score(_normVpd, vpdMax) * 0.2 +
            score(freshness, recencyMax) * 0.1)
      ),
    }))
    .sort((a, b) => b.trendScore - a.trendScore);
}

export async function getYouTubeCategories(regionCode = 'US') {
  const yt = getYouTubeClient();
  const res = await withRetry(() =>
    yt.videoCategories.list({
      part: ['snippet'],
      regionCode,
    })
  );
  return (res.data.items || [])
    .filter((c) => c.snippet?.assignable)
    .map((c) => ({ id: c.id, title: c.snippet?.title }));
}
