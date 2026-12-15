import { prisma } from '../utils/prisma.js';

const BUFFER_GRAPHQL_URL = 'https://api.buffer.com';
const BUFFER_LEGACY_REST_URL = 'https://api.bufferapp.com/1';

export interface BufferChannel {
  id: string;
  organizationId: string;
  organizationName: string;
  name: string;
  displayName: string;
  service: string;
  avatar: string | null;
  isQueuePaused: boolean;
  source: 'graphql' | 'legacy';
}

function getBufferApiKey(): string {
  const key = process.env.BUFFER_API_KEY?.trim();
  if (!key) {
    throw new Error('BUFFER_API_KEY is not configured in backend .env.');
  }
  return key;
}

async function bufferGraphQL<T>(
  query: string,
  variables?: Record<string, unknown>,
  apiKey?: string
): Promise<T> {
  const token = apiKey || getBufferApiKey();
  const res = await fetch(BUFFER_GRAPHQL_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, ...(variables ? { variables } : {}) }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const err = new Error(`Buffer GraphQL error (${res.status}): ${body || res.statusText}`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }

  const json = (await res.json()) as {
    data?: T;
    errors?: Array<{ message: string }>;
  };

  if (json.errors && json.errors.length > 0) {
    throw new Error(`Buffer API error: ${json.errors.map((e) => e.message).join('; ')}`);
  }

  if (!json.data) {
    throw new Error('Buffer API returned an empty response.');
  }

  return json.data;
}

export async function listBufferChannels(
  serviceFilter?: string,
  apiKey?: string
): Promise<BufferChannel[]> {
  const token = apiKey || getBufferApiKey();

  try {
    const orgData = await bufferGraphQL<{
      account?: {
        organizations?: Array<{ id: string; name?: string | null }>;
      };
    }>(
      `query GetOrganizations {
        account {
          organizations {
            id
            name
          }
        }
      }`,
      undefined,
      token
    );

    const orgs = orgData.account?.organizations || [];
    const allChannels: BufferChannel[] = [];

    for (const org of orgs) {
      const chData = await bufferGraphQL<{
        channels?: Array<{
          id: string;
          name?: string | null;
          displayName?: string | null;
          service?: string | null;
          avatar?: string | null;
          isQueuePaused?: boolean | null;
        }>;
      }>(
        `query GetChannels($organizationId: OrganizationId!) {
          channels(input: { organizationId: $organizationId }) {
            id
            name
            displayName
            service
            avatar
            isQueuePaused
          }
        }`,
        { organizationId: org.id },
        token
      );

      for (const ch of chData.channels || []) {
        allChannels.push({
          id: ch.id,
          organizationId: org.id,
          organizationName: org.name || 'Buffer Organization',
          name: ch.displayName || ch.name || 'LinkedIn Channel',
          displayName: ch.displayName || ch.name || 'LinkedIn Channel',
          service: (ch.service || '').toLowerCase(),
          avatar: ch.avatar || null,
          isQueuePaused: Boolean(ch.isQueuePaused),
          source: 'graphql',
        });
      }
    }

    if (serviceFilter) {
      const target = serviceFilter.toLowerCase();
      return allChannels.filter((c) => c.service.includes(target));
    }
    return allChannels;
  } catch (graphqlErr) {
    // Fallback to legacy Buffer REST v1 API in case the user provided a legacy access token
    try {
      const restRes = await fetch(
        `${BUFFER_LEGACY_REST_URL}/profiles.json?access_token=${encodeURIComponent(token)}`
      );
      if (!restRes.ok) {
        throw graphqlErr;
      }
      const profiles = (await restRes.json()) as Array<{
        id: string;
        service: string;
        service_username?: string;
        formatted_username?: string;
        avatar?: string;
        paused?: boolean;
      }>;
      const mapped: BufferChannel[] = profiles.map((p) => ({
        id: p.id,
        organizationId: 'legacy',
        organizationName: 'Buffer',
        name: p.formatted_username || p.service_username || 'LinkedIn Profile',
        displayName: p.formatted_username || p.service_username || 'LinkedIn Profile',
        service: (p.service || '').toLowerCase(),
        avatar: p.avatar || null,
        isQueuePaused: Boolean(p.paused),
        source: 'legacy',
      }));
      if (serviceFilter) {
        const target = serviceFilter.toLowerCase();
        return mapped.filter((c) => c.service.includes(target));
      }
      return mapped;
    } catch {
      throw graphqlErr;
    }
  }
}

export async function connectBufferLinkedInChannels(
  userId: string,
  workspaceId: string,
  channelId?: string
) {
  const linkedInChannels = await listBufferChannels('linkedin');

  if (linkedInChannels.length === 0) {
    throw new Error(
      'No LinkedIn channels found in your Buffer account. Connect your LinkedIn profile or page in Buffer first, then try again.'
    );
  }

  const targets = channelId
    ? linkedInChannels.filter((c) => c.id === channelId)
    : linkedInChannels;

  if (targets.length === 0) {
    throw new Error(`Buffer LinkedIn channel "${channelId}" was not found.`);
  }

  const connectedAccounts = [];

  for (const ch of targets) {
    const account = await prisma.socialAccount.upsert({
      where: {
        workspaceId_platform_externalId: {
          workspaceId,
          platform: 'LINKEDIN',
          externalId: ch.id,
        },
      },
      create: {
        workspaceId,
        userId,
        platform: 'LINKEDIN',
        connectionType: 'OAUTH_AUTHORIZED',
        externalId: ch.id,
        name: ch.displayName || ch.name,
        handle: ch.name !== ch.displayName ? ch.name : `buffer:${ch.id}`,
        avatarUrl: ch.avatar,
        status: 'ACTIVE',
        followerCount: 0,
        metadata: {
          provider: 'buffer',
          organizationId: ch.organizationId,
          organizationName: ch.organizationName,
          service: ch.service,
          source: ch.source,
        },
      },
      update: {
        connectionType: 'OAUTH_AUTHORIZED',
        name: ch.displayName || ch.name,
        avatarUrl: ch.avatar,
        status: 'ACTIVE',
        metadata: {
          provider: 'buffer',
          organizationId: ch.organizationId,
          organizationName: ch.organizationName,
          service: ch.service,
          source: ch.source,
        },
      },
    });

    await syncBufferLinkedInAccount(account.id).catch((err) => {
      console.warn(`Initial Buffer sync warning for ${ch.id}:`, (err as Error).message);
    });

    const refreshed = await prisma.socialAccount.findUnique({
      where: { id: account.id },
      include: {
        youtubeChannel: true,
        _count: { select: { videos: true, conversations: true } },
      },
    });
    if (refreshed) connectedAccounts.push(refreshed);
  }

  return connectedAccounts;
}

export async function syncBufferLinkedInAccount(socialAccountId: string): Promise<{
  postsSynced: number;
  commentsSynced: number;
  note?: string;
}> {
  const account = await prisma.socialAccount.findUnique({
    where: { id: socialAccountId },
  });

  if (!account || account.platform !== 'LINKEDIN') {
    throw new Error('LinkedIn social account not found');
  }

  const meta = (account.metadata as Record<string, unknown> | null) || {};
  const organizationId = typeof meta.organizationId === 'string' ? meta.organizationId : null;
  const source = meta.source === 'legacy' ? 'legacy' : 'graphql';

  const syncJob = await prisma.syncJob.create({
    data: {
      socialAccountId: account.id,
      status: 'RUNNING',
    },
  });

  try {
    const token = getBufferApiKey();

    // Refresh channel metadata
    const channels = await listBufferChannels('linkedin', token);
    const matched = channels.find((c) => c.id === account.externalId);
    if (matched) {
      await prisma.socialAccount.update({
        where: { id: account.id },
        data: {
          name: matched.displayName || matched.name,
          avatarUrl: matched.avatar || account.avatarUrl,
          status: 'ACTIVE',
          lastSyncedAt: new Date(),
        },
      });
    } else {
      await prisma.socialAccount.update({
        where: { id: account.id },
        data: { status: 'ACTIVE', lastSyncedAt: new Date() },
      });
    }

    let postsSynced = 0;

    if (source === 'legacy') {
      const sentRes = await fetch(
        `${BUFFER_LEGACY_REST_URL}/profiles/${encodeURIComponent(account.externalId)}/updates/sent.json?access_token=${encodeURIComponent(token)}&count=25`
      );
      if (sentRes.ok) {
        const data = (await sentRes.json()) as {
          updates?: Array<{
            id: string;
            text?: string;
            sent_at?: number;
            created_at?: number;
            statistics?: { clicks?: number; likes?: number; comments?: number; reach?: number };
          }>;
        };
        for (const u of data.updates || []) {
          const text = u.text || 'LinkedIn Post';
          const title = text.length > 90 ? `${text.slice(0, 87)}...` : text;
          const ts = (u.sent_at || u.created_at) ? new Date((u.sent_at || u.created_at)! * 1000) : new Date();
          await prisma.socialVideo.upsert({
            where: {
              socialAccountId_externalId: {
                socialAccountId: account.id,
                externalId: u.id,
              },
            },
            create: {
              socialAccountId: account.id,
              externalId: u.id,
              title,
              description: text,
              publishedAt: ts,
              viewCount: BigInt(u.statistics?.reach || 0),
              likeCount: Number(u.statistics?.likes || 0),
              commentCount: Number(u.statistics?.comments || 0),
            },
            update: {
              title,
              description: text,
              viewCount: BigInt(u.statistics?.reach || 0),
              likeCount: Number(u.statistics?.likes || 0),
              commentCount: Number(u.statistics?.comments || 0),
            },
          });
          postsSynced++;
        }
      }
    } else if (organizationId && organizationId !== 'legacy') {
      const postsData = await bufferGraphQL<{
        posts?: {
          edges?: Array<{
            node?: {
              id: string;
              text?: string | null;
              createdAt?: string | null;
              dueAt?: string | null;
              channelId?: string | null;
            };
          }>;
        };
      }>(
        `query GetChannelPosts($organizationId: OrganizationId!, $channelIds: [ChannelId!]) {
          posts(
            input: {
              organizationId: $organizationId
              sort: [{ field: dueAt, direction: desc }, { field: createdAt, direction: desc }]
              filter: { status: sent, channelIds: $channelIds }
            }
          ) {
            edges {
              node {
                id
                text
                createdAt
                dueAt
                channelId
              }
            }
          }
        }`,
        { organizationId, channelIds: [account.externalId] },
        token
      );

      for (const edge of postsData.posts?.edges || []) {
        const node = edge.node;
        if (!node?.id) continue;
        const text = node.text || 'LinkedIn Post';
        const title = text.length > 90 ? `${text.slice(0, 87)}...` : text;
        const dateStr = node.dueAt || node.createdAt;
        const publishedAt = dateStr ? new Date(dateStr) : new Date();

        await prisma.socialVideo.upsert({
          where: {
            socialAccountId_externalId: {
              socialAccountId: account.id,
              externalId: node.id,
            },
          },
          create: {
            socialAccountId: account.id,
            externalId: node.id,
            title,
            description: text,
            publishedAt,
          },
          update: {
            title,
            description: text,
          },
        });
        postsSynced++;
      }
    }

    await prisma.syncJob.update({
      where: { id: syncJob.id },
      data: {
        status: 'SUCCESS',
        itemsSynced: postsSynced,
        completedAt: new Date(),
      },
    });

    return {
      postsSynced,
      commentsSynced: 0,
      ...(postsSynced === 0 ? { note: 'Synced Buffer LinkedIn profile (no sent posts found yet).' } : {}),
    };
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

export async function createBufferPost(
  socialAccountId: string,
  text: string,
  mode: 'addToQueue' | 'shareNow' = 'addToQueue'
): Promise<{ id: string; dueAt?: string | null }> {
  const account = await prisma.socialAccount.findUnique({
    where: { id: socialAccountId },
  });

  if (!account) {
    throw new Error('Social account not found.');
  }

  const token = getBufferApiKey();
  const meta = (account.metadata as Record<string, unknown> | null) || {};

  if (meta.source === 'legacy') {
    const res = await fetch(`${BUFFER_LEGACY_REST_URL}/updates/create.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        access_token: token,
        'profile_ids[]': account.externalId,
        text,
        ...(mode === 'shareNow' ? { now: 'true' } : {}),
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Buffer publish failed (${res.status}): ${errText}`);
    }
    const data = (await res.json()) as { updates?: Array<{ id: string }> };
    return { id: data.updates?.[0]?.id || `buffer-${Date.now()}` };
  }

  const result = await bufferGraphQL<{
    createPost?: {
      post?: { id: string; dueAt?: string | null };
      message?: string;
    };
  }>(
    `mutation CreateBufferPost($input: CreatePostInput!) {
      createPost(input: $input) {
        ... on PostActionSuccess {
          post {
            id
            dueAt
          }
        }
        ... on MutationError {
          message
        }
      }
    }`,
    {
      input: {
        text,
        channelId: account.externalId,
        schedulingType: 'automatic',
        mode,
      },
    },
    token
  );

  if (result.createPost?.message) {
    throw new Error(result.createPost.message);
  }

  if (!result.createPost?.post?.id) {
    throw new Error('Buffer did not return a created post.');
  }

  return result.createPost.post;
}
