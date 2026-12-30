import type { Response } from 'express';
import { prisma } from '../utils/prisma.js';
import { sendEmail } from '../utils/mailer.js';

export type NotificationCategory =
  | 'content'
  | 'publishing'
  | 'inbox'
  | 'accounts'
  | 'trends'
  | 'system';

export type NotificationSeverity = 'info' | 'success' | 'warning' | 'error';
export type NotificationFrequency = 'instant' | 'daily' | 'weekly';

export interface NotificationCategoryPreferences {
  content: boolean;
  publishing: boolean;
  inbox: boolean;
  accounts: boolean;
  trends: boolean;
}

export interface NotificationPreferences {
  inAppAlerts: boolean;
  emailAlerts: boolean;
  weeklyDigest: boolean;
  frequency: NotificationFrequency;
  categories: NotificationCategoryPreferences;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  inAppAlerts: true,
  emailAlerts: true,
  weeklyDigest: true,
  frequency: 'instant',
  categories: {
    content: true,
    publishing: true,
    inbox: true,
    accounts: true,
    trends: true,
  },
};

const sseClients = new Map<string, Set<Response>>();

export function subscribeUserNotifications(userId: string, res: Response): () => void {
  let set = sseClients.get(userId);
  if (!set) {
    set = new Set<Response>();
    sseClients.set(userId, set);
  }
  set.add(res);

  return () => {
    const current = sseClients.get(userId);
    if (!current) return;
    current.delete(res);
    if (current.size === 0) {
      sseClients.delete(userId);
    }
  };
}

function pushSseEvent(userId: string, eventName: string, payload: unknown): void {
  const clients = sseClients.get(userId);
  if (!clients || clients.size === 0) return;
  const serialized = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of clients) {
    try {
      client.write(serialized);
    } catch {
      clients.delete(client);
    }
  }
}

export function normalizeNotificationPreferences(raw: unknown): NotificationPreferences {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawCats =
    obj.notificationCategories && typeof obj.notificationCategories === 'object'
      ? (obj.notificationCategories as Record<string, unknown>)
      : obj.categories && typeof obj.categories === 'object'
        ? (obj.categories as Record<string, unknown>)
        : {};

  const freqRaw = String(obj.notificationFrequency || obj.frequency || 'instant').toLowerCase();
  const frequency: NotificationFrequency =
    freqRaw === 'daily' || freqRaw === 'weekly' ? freqRaw : 'instant';

  return {
    inAppAlerts:
      typeof obj.inAppAlerts === 'boolean'
        ? obj.inAppAlerts
        : DEFAULT_NOTIFICATION_PREFERENCES.inAppAlerts,
    emailAlerts:
      typeof obj.emailAlerts === 'boolean'
        ? obj.emailAlerts
        : DEFAULT_NOTIFICATION_PREFERENCES.emailAlerts,
    weeklyDigest:
      typeof obj.weeklyDigest === 'boolean'
        ? obj.weeklyDigest
        : DEFAULT_NOTIFICATION_PREFERENCES.weeklyDigest,
    frequency,
    categories: {
      content: typeof rawCats.content === 'boolean' ? rawCats.content : true,
      publishing: typeof rawCats.publishing === 'boolean' ? rawCats.publishing : true,
      inbox: typeof rawCats.inbox === 'boolean' ? rawCats.inbox : true,
      accounts: typeof rawCats.accounts === 'boolean' ? rawCats.accounts : true,
      trends: typeof rawCats.trends === 'boolean' ? rawCats.trends : true,
    },
  };
}

export async function getUserNotificationPreferences(
  userId: string,
  workspaceId?: string | null
): Promise<NotificationPreferences> {
  const row = workspaceId
    ? await prisma.onboardingPreference
        .findUnique({ where: { workspaceId_userId: { workspaceId, userId } } })
        .catch(() => null)
    : await prisma.onboardingPreference
        .findFirst({ where: { userId }, orderBy: { updatedAt: 'desc' } })
        .catch(() => null);
  return normalizeNotificationPreferences(row?.data);
}

export async function updateUserNotificationPreferences(
  userId: string,
  patch: Partial<NotificationPreferences>,
  workspaceId?: string | null
): Promise<NotificationPreferences> {
  let targetWorkspaceId = workspaceId || '';
  if (!targetWorkspaceId) {
    const ws = await prisma.workspace.findFirst({
      where: { OR: [{ ownerId: userId }, { memberships: { some: { userId } } }] },
      select: { id: true },
    });
    targetWorkspaceId = ws?.id || '';
  }

  const existing = targetWorkspaceId
    ? await prisma.onboardingPreference
        .findUnique({ where: { workspaceId_userId: { workspaceId: targetWorkspaceId, userId } } })
        .catch(() => null)
    : await prisma.onboardingPreference
        .findFirst({ where: { userId }, orderBy: { updatedAt: 'desc' } })
        .catch(() => null);

  const resolvedWsId = existing?.workspaceId || targetWorkspaceId;
  const existingData =
    existing?.data && typeof existing.data === 'object'
      ? (existing.data as Record<string, unknown>)
      : {};
  const merged = normalizeNotificationPreferences({
    ...existingData,
    ...(typeof patch.inAppAlerts === 'boolean' ? { inAppAlerts: patch.inAppAlerts } : {}),
    ...(typeof patch.emailAlerts === 'boolean' ? { emailAlerts: patch.emailAlerts } : {}),
    ...(typeof patch.weeklyDigest === 'boolean' ? { weeklyDigest: patch.weeklyDigest } : {}),
    ...(patch.frequency ? { notificationFrequency: patch.frequency } : {}),
    notificationCategories: {
      ...normalizeNotificationPreferences(existingData).categories,
      ...(patch.categories || {}),
    },
  });

  const nextData = {
    ...existingData,
    inAppAlerts: merged.inAppAlerts,
    emailAlerts: merged.emailAlerts,
    weeklyDigest: merged.weeklyDigest,
    notificationFrequency: merged.frequency,
    notificationCategories: merged.categories,
  };

  if (resolvedWsId) {
    await prisma.onboardingPreference.upsert({
      where: { workspaceId_userId: { workspaceId: resolvedWsId, userId } },
      create: { workspaceId: resolvedWsId, userId, data: nextData as never },
      update: { data: nextData as never },
    });
  }

  return merged;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildNotificationEmailHtml(params: {
  title: string;
  message: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  link?: string | null;
}): string {
  const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/+$/, '');
  const fullLink =
    params.link && params.link.startsWith('http')
      ? params.link
      : `${frontendUrl}${params.link || '/dashboard'}`;
  const accent =
    params.severity === 'error'
      ? '#dc2626'
      : params.severity === 'warning'
        ? '#d97706'
        : params.severity === 'success'
          ? '#059669'
          : '#5b3ff9';

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f8fafc; padding:24px;">
      <div style="max-width:560px; margin:0 auto; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; overflow:hidden;">
        <div style="height:4px; background:${accent};"></div>
        <div style="padding:24px;">
          <p style="margin:0 0 8px; font-size:11px; text-transform:uppercase; letter-spacing:0.08em; color:#64748b; font-weight:600;">
            RewampAI · ${escapeHtml(params.category)}
          </p>
          <h2 style="margin:0 0 12px; font-size:18px; color:#0f172a;">${escapeHtml(params.title)}</h2>
          <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#334155;">${escapeHtml(params.message)}</p>
          <a href="${escapeHtml(fullLink)}" style="display:inline-block; background:#5b3ff9; color:#ffffff; text-decoration:none; padding:10px 18px; border-radius:8px; font-size:13px; font-weight:600;">
            Open in RewampAI
          </a>
        </div>
      </div>
    </div>
  `;
}

export interface EmitNotificationInput {
  userId: string;
  workspaceId?: string | null;
  type: NotificationSeverity;
  category: NotificationCategory;
  title: string;
  message: string;
  link?: string;
  dedupeKey?: string;
  sendEmailOverride?: boolean;
}

export async function emitNotification(input: EmitNotificationInput) {
  const prefs = await getUserNotificationPreferences(input.userId, input.workspaceId);

  if (input.category !== 'system') {
    const enabledForCategory = prefs.categories[input.category];
    if (!enabledForCategory) {
      return null;
    }
  }

  if (input.dedupeKey) {
    const fifteenMinutesAgo = new Date(Date.now() - 15 * 60_000);
    const duplicate = await prisma.notification.findFirst({
      where: {
        userId: input.userId,
        dedupeKey: input.dedupeKey,
        createdAt: { gte: fifteenMinutesAgo },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (duplicate) {
      return duplicate;
    }
  }

  if (!prefs.inAppAlerts && !prefs.emailAlerts && !input.sendEmailOverride) {
    return null;
  }

  let created: Awaited<ReturnType<typeof prisma.notification.create>> | null = null;
  if (prefs.inAppAlerts) {
    created = await prisma.notification.create({
      data: {
        userId: input.userId,
        workspaceId: input.workspaceId ?? undefined,
        type: input.type,
        category: input.category,
        title: input.title,
        message: input.message,
        link: input.link,
        dedupeKey: input.dedupeKey,
        emailSent: false,
      },
    });
    pushSseEvent(input.userId, 'notification', { ...created, read: created.isRead });
  }

  const isAllowedAutoEmailEvent =
    Boolean(input.dedupeKey?.startsWith('login:')) ||
    (Boolean(input.dedupeKey?.startsWith('publish:')) &&
      input.type === 'success' &&
      !/^Post scheduled:/i.test(input.title)) ||
    Boolean(input.dedupeKey?.startsWith('prod-rem:')) ||
    Boolean(input.dedupeKey?.startsWith('task-due:'));

  const shouldEmail =
    typeof input.sendEmailOverride === 'boolean'
      ? input.sendEmailOverride
      : prefs.emailAlerts && prefs.frequency === 'instant' && isAllowedAutoEmailEvent;

  if (shouldEmail) {
    const user = await prisma.user.findUnique({
      where: { id: input.userId },
      select: { email: true },
    });
    if (user?.email) {
      const result = await sendEmail({
        to: user.email,
        subject: `[RewampAI] ${input.title}`,
        html: buildNotificationEmailHtml({
          title: input.title,
          message: input.message,
          category: input.category,
          severity: input.type,
          link: input.link,
        }),
        text: `${input.title}\n\n${input.message}`,
      });

      if (created) {
        created = await prisma.notification.update({
          where: { id: created.id },
          data: {
            emailSent: result.delivered,
            emailError: result.delivered ? null : (result.reason || 'Email delivery failed'),
          },
        }).catch(() => created);
      }
    }
  }

  return created;
}

export async function emitWorkspaceNotification(
  workspaceId: string,
  input: Omit<EmitNotificationInput, 'userId' | 'workspaceId'>
): Promise<void> {
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: {
      ownerId: true,
      memberships: { select: { userId: true }, take: 25 },
    },
  });
  if (!workspace) return;
  const userIds = Array.from(
    new Set([workspace.ownerId, ...workspace.memberships.map((m) => m.userId)])
  );
  await Promise.allSettled(
    userIds.map((uid) =>
      emitNotification({
        ...input,
        userId: uid,
        workspaceId,
        dedupeKey: input.dedupeKey ? `${input.dedupeKey}:${uid}` : undefined,
      })
    )
  );
}
