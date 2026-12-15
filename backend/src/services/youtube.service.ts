import { google, youtube_v3 } from 'googleapis';
import { prisma } from '../utils/prisma.js';

function getYouTubeClient(): youtube_v3.Youtube {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    throw new Error(
      'YOUTUBE_API_KEY is not configured in backend environment variables.'
    );
  }
  return google.youtube({ version: 'v3', auth: apiKey });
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
    throw err;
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

export async function resolveYouTubeChannel(rawInput: string): Promise<ResolvedChannel> {
  const yt = getYouTubeClient();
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
    const yt = getYouTubeClient();
    const channelData = await resolveYouTubeChannel(account.externalId);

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

    await prisma.youTubeChannel.upsert({
      where: { socialAccountId: account.id },
      create: {
        socialAccountId: account.id,
        channelId: channelData.channelId,
        title: channelData.title,
        description: channelData.description,
        customUrl: channelData.customUrl,
        thumbnailUrl: channelData.thumbnailUrl,
        subscriberCount: channelData.subscriberCount,
        viewCount: channelData.viewCount,
        videoCount: channelData.videoCount,
        uploadsPlaylistId: channelData.uploadsPlaylistId,
      },
      update: {
        title: channelData.title,
        description: channelData.description,
        customUrl: channelData.customUrl,
        thumbnailUrl: channelData.thumbnailUrl,
        subscriberCount: channelData.subscriberCount,
        viewCount: channelData.viewCount,
        videoCount: channelData.videoCount,
        uploadsPlaylistId: channelData.uploadsPlaylistId,
      },
    });

    let videosSynced = 0;
    let commentsSynced = 0;

    // Fetch uploaded videos via uploadsPlaylistId (cost-efficient: 1 unit per call)
    if (channelData.uploadsPlaylistId) {
      let videoIds: string[] = [];
      try {
        const playlistRes = await withRetry(() =>
          yt.playlistItems.list({
            part: ['contentDetails'],
            playlistId: channelData.uploadsPlaylistId!,
            maxResults: 25,
          })
        );

        videoIds = (playlistRes.data.items || [])
          .map((i) => i.contentDetails?.videoId)
          .filter((id): id is string => Boolean(id));
      } catch (playlistErr) {
        // Channels with 0 public videos do not have an active uploads playlist yet
        console.warn(`Uploads playlist skipped for ${channelData.channelId}:`, (playlistErr as Error).message);
      }

      if (videoIds.length > 0) {
        const videosRes = await withRetry(() =>
          yt.videos.list({
            part: ['snippet', 'statistics', 'contentDetails'],
            id: videoIds,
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

export async function searchYouTubeTrends(opts: {
  query?: string;
  regionCode?: string;
  videoCategoryId?: string;
  maxResults?: number;
}) {
  const yt = getYouTubeClient();
  const maxResults = Math.min(opts.maxResults || 12, 25);

  if (!opts.query?.trim()) {
    const res = await withRetry(() =>
      yt.videos.list({
        part: ['snippet', 'statistics', 'contentDetails'],
        chart: 'mostPopular',
        regionCode: opts.regionCode || 'US',
        videoCategoryId: opts.videoCategoryId || undefined,
        maxResults,
      })
    );
    return (res.data.items || []).map((v) => ({
      id: v.id,
      title: v.snippet?.title,
      channelTitle: v.snippet?.channelTitle,
      publishedAt: v.snippet?.publishedAt,
      thumbnailUrl: v.snippet?.thumbnails?.high?.url || v.snippet?.thumbnails?.medium?.url,
      viewCount: Number(v.statistics?.viewCount || 0),
      likeCount: Number(v.statistics?.likeCount || 0),
      commentCount: Number(v.statistics?.commentCount || 0),
      url: `https://www.youtube.com/watch?v=${v.id}`,
    }));
  }

  const searchRes = await withRetry(() =>
    yt.search.list({
      part: ['snippet'],
      q: opts.query,
      type: ['video'],
      regionCode: opts.regionCode || 'US',
      videoCategoryId: opts.videoCategoryId || undefined,
      maxResults,
      order: 'viewCount',
    })
  );

  const ids = (searchRes.data.items || [])
    .map((i) => i.id?.videoId)
    .filter((id): id is string => Boolean(id));

  if (ids.length === 0) return [];

  const videosRes = await withRetry(() =>
    yt.videos.list({
      part: ['snippet', 'statistics', 'contentDetails'],
      id: ids,
    })
  );

  return (videosRes.data.items || []).map((v) => ({
    id: v.id,
    title: v.snippet?.title,
    channelTitle: v.snippet?.channelTitle,
    publishedAt: v.snippet?.publishedAt,
    thumbnailUrl: v.snippet?.thumbnails?.high?.url || v.snippet?.thumbnails?.medium?.url,
    viewCount: Number(v.statistics?.viewCount || 0),
    likeCount: Number(v.statistics?.likeCount || 0),
    commentCount: Number(v.statistics?.commentCount || 0),
    url: `https://www.youtube.com/watch?v=${v.id}`,
  }));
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
