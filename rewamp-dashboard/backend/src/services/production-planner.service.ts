import {
  Prisma,
  ProductionStageStatus,
  ProductionStageType,
  ReminderDeliveryStatus,
} from '@prisma/client';
import { prisma } from '../utils/prisma.js';
import { emitNotification } from './notification.service.js';

export type StageType = 'script' | 'shoot' | 'editing' | 'metadata' | 'publish';
export type StageStatus = 'not_started' | 'in_progress' | 'completed' | 'skipped';

export interface ProductionStageDTO {
  id: string;
  type: StageType;
  label: string;
  scheduledDate: string | null;
  scheduledTime: string | null;
  scheduledAt: string | null;
  status: StageStatus;
  notes: string;
  content: Record<string, unknown>;
  reminderEnabled: boolean;
  reminderTime: string | null;
  scheduleRevision: number;
  completedAt: string | null;
  reminder?: {
    id: string;
    scheduledFor: string;
    deliveryStatus: string;
    deliveredAt: string | null;
  } | null;
}

export interface LinkedDraftSummary {
  id: string;
  title: string;
  status: string;
  scheduledFor: string | null;
  script: string;
  caption: string;
  description: string;
  hashtags: string[];
  thumbnailUrl: string;
  videoUrl: string;
  videoName: string;
  platformOverrides: Record<string, unknown>;
  results: Record<string, unknown>;
}

export interface ContentProjectDTO {
  id: string;
  workspaceId: string;
  userId: string;
  topic: string;
  platforms: string[];
  format: string;
  notes: string;
  linkedDraftId: string | null;
  linkedDraft: LinkedDraftSummary | null;
  timezone: string;
  defaultReminderTime: string;
  remindersEnabled: boolean;
  progressPercent: number;
  completedCount: number;
  totalStages: number;
  stages: ProductionStageDTO[];
  createdAt: string;
  updatedAt: string;
}

export const STAGE_DEFS: Array<{
  type: StageType;
  prismaType: ProductionStageType;
  label: string;
}> = [
  { type: 'script', prismaType: 'SCRIPT', label: 'Script' },
  { type: 'shoot', prismaType: 'SHOOT', label: 'Shoot' },
  { type: 'editing', prismaType: 'EDITING', label: 'Editing' },
  { type: 'metadata', prismaType: 'METADATA', label: 'Metadata' },
  { type: 'publish', prismaType: 'PUBLISH', label: 'Publish' },
];

const PRISMA_TO_STAGE: Record<ProductionStageType, StageType> = {
  SCRIPT: 'script',
  SHOOT: 'shoot',
  EDITING: 'editing',
  METADATA: 'metadata',
  PUBLISH: 'publish',
};

const STAGE_TO_PRISMA: Record<StageType, ProductionStageType> = {
  script: 'SCRIPT',
  shoot: 'SHOOT',
  editing: 'EDITING',
  metadata: 'METADATA',
  publish: 'PUBLISH',
};

const STATUS_TO_PRISMA: Record<StageStatus, ProductionStageStatus> = {
  not_started: 'NOT_STARTED',
  in_progress: 'IN_PROGRESS',
  completed: 'COMPLETED',
  skipped: 'SKIPPED',
};

const PRISMA_TO_STATUS: Record<ProductionStageStatus, StageStatus> = {
  NOT_STARTED: 'not_started',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  SKIPPED: 'skipped',
};

export function normalizeTimeZone(tz?: string | null): string {
  const candidate = (tz || '').trim() || 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return candidate;
  } catch {
    return 'UTC';
  }
}

export function normalizeTimeHHMM(time?: string | null, fallback = '09:00'): string {
  const raw = (time || '').trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(raw);
  if (!match) return fallback;
  const hh = Math.min(23, Math.max(0, Number(match[1])));
  const mm = Math.min(59, Math.max(0, Number(match[2])));
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function getTodayDateInTimeZone(timeZone: string, now = new Date()): string {
  const tz = normalizeTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

/**
 * Converts a wall-clock YYYY-MM-DD + HH:MM in an IANA timezone to a UTC Date.
 */
export function zonedDateTimeToUtc(
  dateStr: string,
  timeStr: string,
  timeZone: string
): Date | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!dateMatch) return null;
  const cleanTime = normalizeTimeHHMM(timeStr, '09:00');
  const [hh, mm] = cleanTime.split(':').map(Number);
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const tz = normalizeTimeZone(timeZone);

  const targetAsUtcMs = Date.UTC(year, month - 1, day, hh, mm, 0, 0);
  let guess = new Date(targetAsUtcMs);

  // Two-pass offset refinement handles DST and half-hour offsets cleanly
  for (let i = 0; i < 2; i += 1) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(guess);
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const observedHour = Number(map.hour === '24' ? '00' : map.hour);
    const observedUtcMs = Date.UTC(
      Number(map.year),
      Number(map.month) - 1,
      Number(map.day),
      observedHour,
      Number(map.minute),
      Number(map.second),
      0
    );
    const diffMs = targetAsUtcMs - observedUtcMs;
    guess = new Date(guess.getTime() + diffMs);
  }
  return guess;
}

export function computeReminderScheduledFor(params: {
  scheduledDate: string | null;
  reminderTime: string;
  timeZone: string;
  now?: Date;
}): Date | null {
  if (!params.scheduledDate) return null;
  const now = params.now || new Date();
  const tz = normalizeTimeZone(params.timeZone);
  const todayInTz = getTodayDateInTimeZone(tz, now);

  // Do not create retroactive reminders for dates strictly before today
  if (params.scheduledDate < todayInTz) {
    return null;
  }

  const targetUtc = zonedDateTimeToUtc(params.scheduledDate, params.reminderTime, tz);
  if (!targetUtc) return null;

  // If created/scheduled today after the reminder time has already passed, fire on next tick
  if (params.scheduledDate === todayInTz && targetUtc.getTime() <= now.getTime()) {
    return now;
  }

  return targetUtc;
}

function parseLinkedDraftSummary(draft: {
  id: string;
  title: string;
  status: string;
  scheduledFor: Date | null;
  body: string;
} | null): LinkedDraftSummary | null {
  if (!draft) return null;
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(draft.body) as Record<string, unknown>;
  } catch {
    body = {};
  }
  return {
    id: draft.id,
    title: draft.title,
    status: draft.status,
    scheduledFor: draft.scheduledFor ? draft.scheduledFor.toISOString() : null,
    script: typeof body.script === 'string' ? body.script : '',
    caption: typeof body.caption === 'string' ? body.caption : '',
    description: typeof body.description === 'string' ? body.description : '',
    hashtags: Array.isArray(body.hashtags) ? body.hashtags.map(String) : [],
    thumbnailUrl:
      typeof body.thumbnailUrl === 'string'
        ? body.thumbnailUrl
        : typeof body.thumbnail === 'string'
          ? body.thumbnail
          : '',
    videoUrl: typeof body.videoUrl === 'string' ? body.videoUrl : '',
    videoName: typeof body.videoName === 'string' ? body.videoName : '',
    platformOverrides:
      body.platformOverrides && typeof body.platformOverrides === 'object'
        ? (body.platformOverrides as Record<string, unknown>)
        : {},
    results:
      body.results && typeof body.results === 'object'
        ? (body.results as Record<string, unknown>)
        : {},
  };
}

function serializeProject(row: {
  id: string;
  workspaceId: string;
  userId: string;
  topic: string;
  platforms: string[];
  format: string;
  notes: string;
  linkedDraftId: string | null;
  timezone: string;
  defaultReminderTime: string;
  remindersEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
  linkedDraft: {
    id: string;
    title: string;
    status: string;
    scheduledFor: Date | null;
    body: string;
  } | null;
  stages: Array<{
    id: string;
    stageType: ProductionStageType;
    scheduledDate: string | null;
    scheduledTime: string | null;
    scheduledAt: Date | null;
    status: ProductionStageStatus;
    notes: string;
    content: Prisma.JsonValue;
    reminderEnabled: boolean;
    reminderTime: string | null;
    scheduleRevision: number;
    completedAt: Date | null;
    reminders?: Array<{
      id: string;
      scheduledFor: Date;
      deliveryStatus: ReminderDeliveryStatus;
      deliveredAt: Date | null;
    }>;
  }>;
}): ContentProjectDTO {
  const stageMap = new Map(row.stages.map((s) => [PRISMA_TO_STAGE[s.stageType], s]));
  const stages: ProductionStageDTO[] = STAGE_DEFS.map((def) => {
    const s = stageMap.get(def.type);
    if (!s) {
      return {
        id: '',
        type: def.type,
        label: def.label,
        scheduledDate: null,
        scheduledTime: null,
        scheduledAt: null,
        status: 'not_started',
        notes: '',
        content: {},
        reminderEnabled: true,
        reminderTime: null,
        scheduleRevision: 1,
        completedAt: null,
        reminder: null,
      };
    }
    const latestReminder = s.reminders?.[0] || null;
    return {
      id: s.id,
      type: def.type,
      label: def.label,
      scheduledDate: s.scheduledDate,
      scheduledTime: s.scheduledTime,
      scheduledAt: s.scheduledAt ? s.scheduledAt.toISOString() : null,
      status: PRISMA_TO_STATUS[s.status],
      notes: s.notes,
      content:
        s.content && typeof s.content === 'object' && !Array.isArray(s.content)
          ? (s.content as Record<string, unknown>)
          : {},
      reminderEnabled: s.reminderEnabled,
      reminderTime: s.reminderTime,
      scheduleRevision: s.scheduleRevision,
      completedAt: s.completedAt ? s.completedAt.toISOString() : null,
      reminder: latestReminder
        ? {
            id: latestReminder.id,
            scheduledFor: latestReminder.scheduledFor.toISOString(),
            deliveryStatus: latestReminder.deliveryStatus,
            deliveredAt: latestReminder.deliveredAt
              ? latestReminder.deliveredAt.toISOString()
              : null,
          }
        : null,
    };
  });

  const completedCount = stages.filter((s) => s.status === 'completed').length;
  const skippedCount = stages.filter((s) => s.status === 'skipped').length;
  const effectiveTotal = Math.max(1, stages.length - skippedCount);
  const progressPercent = Math.min(100, Math.round((completedCount / effectiveTotal) * 100));

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    userId: row.userId,
    topic: row.topic,
    platforms: row.platforms,
    format: row.format,
    notes: row.notes,
    linkedDraftId: row.linkedDraftId,
    linkedDraft: parseLinkedDraftSummary(row.linkedDraft),
    timezone: row.timezone,
    defaultReminderTime: row.defaultReminderTime,
    remindersEnabled: row.remindersEnabled,
    progressPercent,
    completedCount,
    totalStages: stages.length,
    stages,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const PROJECT_INCLUDE = {
  linkedDraft: {
    select: {
      id: true,
      title: true,
      status: true,
      scheduledFor: true,
      body: true,
    },
  },
  stages: {
    include: {
      reminders: {
        orderBy: { scheduleRevision: 'desc' as const },
        take: 1,
      },
    },
  },
} satisfies Prisma.ContentProjectInclude;

export async function listContentProjects(workspaceId: string): Promise<ContentProjectDTO[]> {
  const rows = await prisma.contentProject.findMany({
    where: { workspaceId },
    include: PROJECT_INCLUDE,
    orderBy: { updatedAt: 'desc' },
    take: 100,
  });
  return rows.map(serializeProject);
}

export async function listCalendarProjects(workspaceId: string) {
  const projects = await prisma.contentProject.findMany({
    where: { workspaceId, stages: { some: { scheduledAt: { not: null } } } },
    select: {
      id: true, topic: true, platforms: true, linkedDraftId: true,
      linkedDraft: { select: { status: true } },
      stages: { select: {
        stageType: true, scheduledDate: true, scheduledTime: true, scheduledAt: true,
        status: true, notes: true,
      } },
    },
  });
  return projects.map((project) => {
    const completed = project.stages.filter((stage) => stage.status === 'COMPLETED').length;
    const skipped = project.stages.filter((stage) => stage.status === 'SKIPPED').length;
    return {
      ...project,
      progressPercent: Math.round(100 * completed / Math.max(1, STAGE_DEFS.length - skipped)),
      stages: project.stages.map((stage) => ({
        ...stage,
        type: PRISMA_TO_STAGE[stage.stageType],
        label: STAGE_DEFS.find((def) => def.prismaType === stage.stageType)!.label,
        status: PRISMA_TO_STATUS[stage.status],
      })),
    };
  });
}

export function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function ensureProjectLinkedDraft(
  workspaceId: string,
  projectId: string
): Promise<ContentProjectDTO | null> {
  const updatedId = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      Array<{
        id: string;
        userId: string;
        topic: string;
        platforms: string[];
        linkedDraftId: string | null;
      }>
    >`SELECT id, "userId", topic, platforms, "linkedDraftId" FROM "ContentProject" WHERE id = ${projectId} AND "workspaceId" = ${workspaceId} FOR UPDATE`;
    const row = locked[0];
    if (!row) return null;

    if (row.linkedDraftId) {
      const exists = await tx.contentDraft.findFirst({
        where: { id: row.linkedDraftId, workspaceId },
        select: { id: true },
      });
      if (exists) return row.id;
    }

    const platforms = row.platforms?.length ? row.platforms : ['YOUTUBE'];
    const primaryPlat =
      platforms[0] === 'INSTAGRAM' || platforms[0] === 'FACEBOOK' ? platforms[0] : 'YOUTUBE';
    const draft = await tx.contentDraft.create({
      data: {
        workspaceId,
        userId: row.userId,
        title: row.topic,
        platform: primaryPlat,
        status: 'DRAFT',
        body: JSON.stringify({
          title: row.topic,
          topic: row.topic,
          selectedPlatforms: platforms,
          lastOpenSection: 'script',
        }),
      },
    });
    await tx.contentProject.update({
      where: { id: row.id },
      data: { linkedDraftId: draft.id },
    });
    return row.id;
  });

  if (!updatedId) return null;
  const full = await prisma.contentProject.findFirst({
    where: { id: updatedId, workspaceId },
    include: PROJECT_INCLUDE,
  });
  return full ? serializeProject(full) : null;
}

export async function getContentProject(
  workspaceId: string,
  projectId: string
): Promise<ContentProjectDTO | null> {
  const row = await prisma.contentProject.findFirst({
    where: { id: projectId, workspaceId },
    include: PROJECT_INCLUDE,
  });
  if (!row) return null;
  if (!row.linkedDraftId || !row.linkedDraft) {
    return ensureProjectLinkedDraft(workspaceId, projectId);
  }
  return serializeProject(row);
}

export interface StageScheduleInput {
  date?: string | null;
  time?: string | null;
}

export async function createContentProject(params: {
  workspaceId: string;
  userId: string;
  topic: string;
  platforms?: string[];
  format?: string;
  notes?: string;
  linkedDraftId?: string | null;
  timezone?: string;
  defaultReminderTime?: string;
  remindersEnabled?: boolean;
  stageSchedules?: Partial<Record<StageType, StageScheduleInput | null>>;
}): Promise<ContentProjectDTO> {
  const tz = normalizeTimeZone(params.timezone);
  const defaultRemTime = normalizeTimeHHMM(params.defaultReminderTime, '09:00');
  const remindersEnabled = params.remindersEnabled !== false;
  const platforms = params.platforms?.length ? params.platforms : ['YOUTUBE'];
  const cleanTopic = params.topic.trim();

  const created = await prisma.$transaction(async (tx) => {
    let linkedDraftId = params.linkedDraftId || null;
    if (!linkedDraftId) {
      const primaryPlat =
        platforms[0] === 'INSTAGRAM' || platforms[0] === 'FACEBOOK' ? platforms[0] : 'YOUTUBE';
      const draft = await tx.contentDraft.create({
        data: {
          workspaceId: params.workspaceId,
          userId: params.userId,
          title: cleanTopic,
          platform: primaryPlat,
          status: 'DRAFT',
          body: JSON.stringify({
            title: cleanTopic,
            topic: cleanTopic,
            selectedPlatforms: platforms,
          }),
        },
      });
      linkedDraftId = draft.id;
    }

    const project = await tx.contentProject.create({
      data: {
        workspaceId: params.workspaceId,
        userId: params.userId,
        topic: cleanTopic,
        platforms,
        format: params.format?.trim() || 'Short / Reel',
        notes: params.notes?.trim() || '',
        linkedDraftId,
        timezone: tz,
        defaultReminderTime: defaultRemTime,
        remindersEnabled,
      },
    });

    for (const def of STAGE_DEFS) {
      const sched = params.stageSchedules?.[def.type];
      const scheduledDate = sched?.date?.trim() || null;
      const scheduledTime = sched?.time?.trim() ? normalizeTimeHHMM(sched.time, '09:00') : null;
      const scheduledAt = scheduledDate
        ? zonedDateTimeToUtc(scheduledDate, scheduledTime || defaultRemTime, tz)
        : null;

      const stage = await tx.contentProjectStage.create({
        data: {
          projectId: project.id,
          stageType: def.prismaType,
          scheduledDate,
          scheduledTime,
          scheduledAt,
          status: 'NOT_STARTED',
          notes: '',
          content: {},
          reminderEnabled: true,
          scheduleRevision: 1,
        },
      });

      if (remindersEnabled && scheduledDate) {
        const remFor = computeReminderScheduledFor({
          scheduledDate,
          reminderTime: defaultRemTime,
          timeZone: tz,
        });
        if (remFor) {
          await tx.productionReminder.create({
            data: {
              stageId: stage.id,
              userId: params.userId,
              workspaceId: params.workspaceId,
              scheduledFor: remFor,
              scheduleRevision: 1,
              deliveryStatus: 'PENDING',
            },
          });
        }
      }
    }

    return tx.contentProject.findUniqueOrThrow({
      where: { id: project.id },
      include: PROJECT_INCLUDE,
    });
  });

  return serializeProject(created);
}

export async function updateContentProject(
  workspaceId: string,
  projectId: string,
  patch: {
    topic?: string;
    platforms?: string[];
    format?: string;
    notes?: string;
    linkedDraftId?: string | null;
    timezone?: string;
    defaultReminderTime?: string;
    remindersEnabled?: boolean;
  }
): Promise<ContentProjectDTO | null> {
  const existing = await prisma.contentProject.findFirst({
    where: { id: projectId, workspaceId },
    include: { stages: true },
  });
  if (!existing) return null;

  const nextTz = patch.timezone !== undefined ? normalizeTimeZone(patch.timezone) : existing.timezone;
  const nextRemTime =
    patch.defaultReminderTime !== undefined
      ? normalizeTimeHHMM(patch.defaultReminderTime, existing.defaultReminderTime)
      : existing.defaultReminderTime;
  const nextRemindersEnabled =
    patch.remindersEnabled !== undefined ? patch.remindersEnabled : existing.remindersEnabled;
  const reminderSettingsChanged =
    nextTz !== existing.timezone ||
    nextRemTime !== existing.defaultReminderTime ||
    nextRemindersEnabled !== existing.remindersEnabled;

  const updated = await prisma.$transaction(async (tx) => {
    const project = await tx.contentProject.update({
      where: { id: projectId },
      data: {
        ...(patch.topic !== undefined ? { topic: patch.topic.trim() } : {}),
        ...(patch.platforms !== undefined && patch.platforms.length > 0
          ? { platforms: patch.platforms }
          : {}),
        ...(patch.format !== undefined ? { format: patch.format } : {}),
        ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
        ...(patch.linkedDraftId !== undefined ? { linkedDraftId: patch.linkedDraftId } : {}),
        timezone: nextTz,
        defaultReminderTime: nextRemTime,
        remindersEnabled: nextRemindersEnabled,
      },
    });

    if (reminderSettingsChanged) {
      for (const stage of existing.stages) {
        if (!stage.scheduledDate) continue;
        const nextRev = stage.scheduleRevision + 1;
        await tx.productionReminder.updateMany({
          where: { stageId: stage.id, deliveryStatus: 'PENDING' },
          data: { deliveryStatus: 'SUPPRESSED' },
        });
        await tx.contentProjectStage.update({
          where: { id: stage.id },
          data: { scheduleRevision: nextRev },
        });

        const activeStatus = stage.status === 'NOT_STARTED' || stage.status === 'IN_PROGRESS';
        if (nextRemindersEnabled && stage.reminderEnabled && activeStatus) {
          const effectiveTime = stage.reminderTime || nextRemTime;
          const remFor = computeReminderScheduledFor({
            scheduledDate: stage.scheduledDate,
            reminderTime: effectiveTime,
            timeZone: nextTz,
          });
          if (remFor) {
            await tx.productionReminder.create({
              data: {
                stageId: stage.id,
                userId: existing.userId,
                workspaceId: existing.workspaceId,
                scheduledFor: remFor,
                scheduleRevision: nextRev,
                deliveryStatus: 'PENDING',
              },
            });
          }
        }
      }
    }

    return tx.contentProject.findUniqueOrThrow({
      where: { id: project.id },
      include: PROJECT_INCLUDE,
    });
  });

  return serializeProject(updated);
}

export async function updateContentProjectStage(
  workspaceId: string,
  projectId: string,
  stageType: StageType,
  patch: {
    scheduledDate?: string | null;
    scheduledTime?: string | null;
    status?: StageStatus;
    notes?: string;
    content?: Record<string, unknown>;
    reminderEnabled?: boolean;
    reminderTime?: string | null;
  }
): Promise<ContentProjectDTO | null> {
  const project = await prisma.contentProject.findFirst({
    where: { id: projectId, workspaceId },
    include: {
      linkedDraft: true,
      stages: true,
    },
  });
  if (!project) return null;

  const prismaStageType = STAGE_TO_PRISMA[stageType];
  const stage = project.stages.find((s) => s.stageType === prismaStageType);
  if (!stage) return null;

  const nextScheduledDate =
    patch.scheduledDate !== undefined
      ? patch.scheduledDate?.trim() || null
      : stage.scheduledDate;
  const nextScheduledTime =
    patch.scheduledTime !== undefined
      ? patch.scheduledTime?.trim()
        ? normalizeTimeHHMM(patch.scheduledTime, '09:00')
        : null
      : stage.scheduledTime;
  const nextReminderTime =
    patch.reminderTime !== undefined
      ? patch.reminderTime?.trim()
        ? normalizeTimeHHMM(patch.reminderTime, project.defaultReminderTime)
        : null
      : stage.reminderTime;
  const nextReminderEnabled =
    patch.reminderEnabled !== undefined ? patch.reminderEnabled : stage.reminderEnabled;

  const scheduleChanged =
    nextScheduledDate !== stage.scheduledDate ||
    nextScheduledTime !== stage.scheduledTime ||
    nextReminderTime !== stage.reminderTime ||
    nextReminderEnabled !== stage.reminderEnabled;

  const nextStatus = patch.status ? STATUS_TO_PRISMA[patch.status] : stage.status;
  const nextCompletedAt =
    nextStatus === 'COMPLETED'
      ? stage.completedAt || new Date()
      : patch.status
        ? null
        : stage.completedAt;

  const nextScheduledAt = nextScheduledDate
    ? zonedDateTimeToUtc(
        nextScheduledDate,
        nextScheduledTime || project.defaultReminderTime,
        project.timezone
      )
    : null;

  const mergedContent = {
    ...(stage.content && typeof stage.content === 'object' && !Array.isArray(stage.content)
      ? (stage.content as Record<string, unknown>)
      : {}),
    ...(patch.content || {}),
    ...(patch.notes !== undefined ? { remarks: patch.notes } : {}),
  };

  const nextNotes =
    patch.notes !== undefined
      ? patch.notes
      : typeof patch.content?.remarks === 'string'
        ? patch.content.remarks
        : stage.notes;

  const nextRevision = scheduleChanged ? stage.scheduleRevision + 1 : stage.scheduleRevision;

  const updatedProject = await prisma.$transaction(async (tx) => {
    await tx.contentProjectStage.update({
      where: { id: stage.id },
      data: {
        scheduledDate: nextScheduledDate,
        scheduledTime: nextScheduledTime,
        scheduledAt: nextScheduledAt,
        status: nextStatus,
        notes: nextNotes,
        content: mergedContent as Prisma.InputJsonObject,
        reminderEnabled: nextReminderEnabled,
        reminderTime: nextReminderTime,
        scheduleRevision: nextRevision,
        completedAt: nextCompletedAt,
      },
    });

    if (scheduleChanged || nextStatus === 'COMPLETED' || nextStatus === 'SKIPPED') {
      await tx.productionReminder.updateMany({
        where: { stageId: stage.id, deliveryStatus: 'PENDING' },
        data: { deliveryStatus: 'SUPPRESSED' },
      });
    }

    const isStageActive = nextStatus === 'NOT_STARTED' || nextStatus === 'IN_PROGRESS';
    if (
      scheduleChanged &&
      project.remindersEnabled &&
      nextReminderEnabled &&
      isStageActive &&
      nextScheduledDate
    ) {
      const remFor = computeReminderScheduledFor({
        scheduledDate: nextScheduledDate,
        reminderTime: nextReminderTime || project.defaultReminderTime,
        timeZone: project.timezone,
      });
      if (remFor) {
        await tx.productionReminder.create({
          data: {
            stageId: stage.id,
            userId: project.userId,
            workspaceId: project.workspaceId,
            scheduledFor: remFor,
            scheduleRevision: nextRevision,
            deliveryStatus: 'PENDING',
          },
        });
      }
    }

    // Synchronize Script / Metadata / Publish schedule with linked ContentDraft
    if (project.linkedDraft) {
      let draftBody: Record<string, unknown> = {};
      try {
        draftBody = JSON.parse(project.linkedDraft.body) as Record<string, unknown>;
      } catch {
        draftBody = {};
      }
      let draftTitle = project.linkedDraft.title;
      let draftScheduledFor = project.linkedDraft.scheduledFor;
      let draftDirty = false;

      if (stageType === 'script' && patch.content) {
        if (typeof patch.content.script === 'string') {
          draftBody.script = patch.content.script;
          draftDirty = true;
        }
        if (typeof patch.content.language === 'string') {
          draftBody.language = patch.content.language;
          draftDirty = true;
        }
        if (typeof patch.content.tone === 'string') {
          draftBody.tone = patch.content.tone;
          draftDirty = true;
        }
        if (typeof patch.content.durationSec === 'number') {
          draftBody.durationSec = patch.content.durationSec;
          draftDirty = true;
        }
      }

      if (stageType === 'metadata' && patch.content) {
        if (typeof patch.content.title === 'string' && patch.content.title.trim()) {
          draftTitle = patch.content.title.trim();
          draftBody.title = draftTitle;
          draftDirty = true;
        }
        if (typeof patch.content.description === 'string') {
          draftBody.description = patch.content.description;
          draftDirty = true;
        }
        if (typeof patch.content.caption === 'string') {
          draftBody.caption = patch.content.caption;
          draftDirty = true;
        }
        if (Array.isArray(patch.content.hashtags)) {
          draftBody.hashtags = patch.content.hashtags;
          draftDirty = true;
        }
        if (typeof patch.content.thumbnailUrl === 'string') {
          draftBody.thumbnailUrl = patch.content.thumbnailUrl;
          draftDirty = true;
        }
        if (
          patch.content.platformOverrides &&
          typeof patch.content.platformOverrides === 'object'
        ) {
          draftBody.platformOverrides = patch.content.platformOverrides;
          draftDirty = true;
        }
      }

      if (
        stageType === 'publish' &&
        scheduleChanged &&
        nextScheduledAt &&
        project.linkedDraft.status === 'SCHEDULED'
      ) {
        draftScheduledFor = nextScheduledAt;
        if (draftBody.targets && typeof draftBody.targets === 'object') {
          const targets = draftBody.targets as Record<string, Record<string, unknown>>;
          for (const key of Object.keys(targets)) {
            if (targets[key] && typeof targets[key] === 'object') {
              targets[key].scheduleAt = nextScheduledAt.toISOString();
            }
          }
          draftBody.targets = targets;
        }
        draftDirty = true;
      }

      if (draftDirty) {
        await tx.contentDraft.update({
          where: { id: project.linkedDraft.id },
          data: {
            title: draftTitle,
            body: JSON.stringify(draftBody),
            scheduledFor: draftScheduledFor,
          },
        });
      }
    }

    return tx.contentProject.findUniqueOrThrow({
      where: { id: project.id },
      include: PROJECT_INCLUDE,
    });
  });

  return serializeProject(updatedProject);
}

/**
 * Synchronizes actual publishing results from linked ContentDraft back to the PUBLISH stage.
 */
export async function syncProjectPublishState(
  workspaceId: string,
  projectId: string
): Promise<ContentProjectDTO | null> {
  const project = await prisma.contentProject.findFirst({
    where: { id: projectId, workspaceId },
    include: { linkedDraft: true, stages: true },
  });
  if (!project || !project.linkedDraft) return project ? getContentProject(workspaceId, projectId) : null;

  const publishStage = project.stages.find((s) => s.stageType === 'PUBLISH');
  if (!publishStage) return getContentProject(workspaceId, projectId);

  const draftStatus = String(project.linkedDraft.status || 'DRAFT').toUpperCase();
  let draftBody: Record<string, unknown> = {};
  try {
    draftBody = JSON.parse(project.linkedDraft.body) as Record<string, unknown>;
  } catch {
    draftBody = {};
  }

  const resultsObj =
    draftBody.results && typeof draftBody.results === 'object'
      ? (draftBody.results as Record<string, { status?: string }>)
      : {};
  const resultStatuses = Object.values(resultsObj).map((r) => String(r?.status || '').toLowerCase());
  const hasSuccess = resultStatuses.includes('success');
  const hasFailed = resultStatuses.includes('failed');
  const effectivePublishStatus =
    hasSuccess && hasFailed
      ? 'PARTLY_PUBLISHED'
      : draftStatus;

  const nextStageStatus: ProductionStageStatus =
    effectivePublishStatus === 'PUBLISHED'
      ? 'COMPLETED'
      : effectivePublishStatus === 'SCHEDULED' ||
          effectivePublishStatus === 'PUBLISHING' ||
          effectivePublishStatus === 'PARTLY_PUBLISHED' ||
          effectivePublishStatus === 'FAILED'
        ? 'IN_PROGRESS'
        : publishStage.status;

  const scheduledFor = project.linkedDraft.scheduledFor;
  const scheduledDate = scheduledFor
    ? getTodayDateInTimeZone(project.timezone, scheduledFor)
    : publishStage.scheduledDate;
  const scheduledTime = scheduledFor
    ? new Intl.DateTimeFormat('en-GB', {
        timeZone: project.timezone,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(scheduledFor)
    : publishStage.scheduledTime;

  await prisma.$transaction(async (tx) => {
    const existingContent =
      publishStage.content && typeof publishStage.content === 'object' && !Array.isArray(publishStage.content)
        ? (publishStage.content as Record<string, unknown>)
        : {};
    await tx.contentProjectStage.update({
      where: { id: publishStage.id },
      data: {
        status: nextStageStatus,
        completedAt: nextStageStatus === 'COMPLETED' ? new Date() : null,
        ...(scheduledFor
          ? {
              scheduledDate,
              scheduledTime,
              scheduledAt: scheduledFor,
            }
          : {}),
        content: {
          ...existingContent,
          publishStatus: effectivePublishStatus,
          platformResults: draftBody.results || {},
          lastSyncedAt: new Date().toISOString(),
        } as Prisma.InputJsonObject,
      },
    });

    if (nextStageStatus === 'COMPLETED') {
      await tx.productionReminder.updateMany({
        where: { stageId: publishStage.id, deliveryStatus: 'PENDING' },
        data: { deliveryStatus: 'SUPPRESSED' },
      });
    }
  });

  return getContentProject(workspaceId, projectId);
}

export async function deleteContentProject(
  workspaceId: string,
  projectId: string
): Promise<boolean> {
  const row = await prisma.contentProject.findFirst({
    where: { id: projectId, workspaceId },
    select: { id: true },
  });
  if (!row) return false;
  await prisma.contentProject.delete({ where: { id: projectId } });
  return true;
}

let reminderTimer: NodeJS.Timeout | null = null;
let reminderRunning = false;

export async function processDueProductionReminders(now = new Date()): Promise<number> {
  const staleLockCutoff = new Date(now.getTime() - 2 * 60_000);
  const due = await prisma.productionReminder.findMany({
    where: {
      deliveryStatus: 'PENDING',
      scheduledFor: { lte: now },
      OR: [{ lockedAt: null }, { lockedAt: { lt: staleLockCutoff } }],
    },
    take: 50,
    orderBy: { scheduledFor: 'asc' },
  });

  let sentCount = 0;

  for (const rem of due) {
    // Atomic claim to prevent concurrent workers from processing the same reminder
    const claim = await prisma.productionReminder.updateMany({
      where: {
        id: rem.id,
        deliveryStatus: 'PENDING',
        OR: [{ lockedAt: null }, { lockedAt: { lt: staleLockCutoff } }],
      },
      data: { lockedAt: now },
    });
    if (claim.count === 0) continue;

    try {
      const stage = await prisma.contentProjectStage.findUnique({
        where: { id: rem.stageId },
        include: { project: true },
      });

      if (
        !stage ||
        !stage.project.remindersEnabled ||
        !stage.reminderEnabled ||
        stage.scheduleRevision !== rem.scheduleRevision ||
        stage.status === 'COMPLETED' ||
        stage.status === 'SKIPPED'
      ) {
        await prisma.productionReminder.update({
          where: { id: rem.id },
          data: { deliveryStatus: 'SUPPRESSED', lockedAt: null },
        });
        continue;
      }

      const stageKey = PRISMA_TO_STAGE[stage.stageType];
      const stageLabel = STAGE_DEFS.find((d) => d.type === stageKey)?.label || stageKey;

      await emitNotification({
        userId: stage.project.userId,
        workspaceId: stage.project.workspaceId,
        type: 'info',
        category: 'publishing',
        title: `${stageLabel} Due Today`,
        message: `Your ${stageLabel.toLowerCase()} for "${stage.project.topic}" is scheduled for today.`,
        link: `/dashboard/content?tab=calendar&projectId=${encodeURIComponent(stage.project.id)}&stage=${stageKey}`,
        dedupeKey: `prod-rem:${stage.id}:${rem.scheduleRevision}`,
      });

      await prisma.productionReminder.update({
        where: { id: rem.id },
        data: {
          deliveryStatus: 'SENT',
          deliveredAt: new Date(),
          lockedAt: null,
        },
      });
      sentCount += 1;
    } catch (err) {
      await prisma.productionReminder
        .update({
          where: { id: rem.id },
          data: {
            deliveryStatus: 'FAILED',
            errorMessage: (err as Error).message?.slice(0, 500) || 'Reminder delivery failed',
            lockedAt: null,
          },
        })
        .catch(() => {});
    }
  }

  return sentCount;
}

export function startProductionReminderScheduler(): void {
  if (reminderTimer) return;
  const checkDue = async () => {
    if (reminderRunning) return;
    reminderRunning = true;
    try {
      await processDueProductionReminders();
    } catch (err) {
      console.warn('[ProductionReminder] tick error:', (err as Error).message);
    } finally {
      reminderRunning = false;
    }
  };

  setTimeout(() => void checkDue(), 10_000);
  reminderTimer = setInterval(() => void checkDue(), 60_000);
}
