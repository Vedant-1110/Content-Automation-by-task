import crypto from 'node:crypto';
import { prisma } from '../utils/prisma.js';
import { emitNotification } from './notification.service.js';

export type StageType = 'script' | 'shoot' | 'editing' | 'metadata' | 'publish';
export type StageStatus = 'not_started' | 'in_progress' | 'completed' | 'skipped';

export interface ProductionStage {
  type: StageType;
  label: string;
  scheduledAt: string | null;
  status: StageStatus;
  notes: string;
  completedAt: string | null;
}

export interface ContentProject {
  id: string;
  workspaceId: string;
  userId: string;
  topic: string;
  platforms: string[];
  format: string;
  linkedDraftId: string | null;
  notes: string;
  stages: ProductionStage[];
  createdAt: string;
  updatedAt: string;
}

export const STAGE_DEFS: Array<{ type: StageType; label: string }> = [
  { type: 'script', label: 'Script' },
  { type: 'shoot', label: 'Shoot' },
  { type: 'editing', label: 'Editing' },
  { type: 'metadata', label: 'Metadata' },
  { type: 'publish', label: 'Publish' },
];

const PROJECT_PREFIX = '__PROD_PROJECT__:';

function parseProject(row: {
  id: string;
  workspaceId: string;
  userId: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
}): ContentProject | null {
  try {
    const raw = JSON.parse(row.body) as Partial<ContentProject>;
    if (!raw || typeof raw.topic !== 'string') return null;
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      userId: row.userId,
      topic: raw.topic,
      platforms: Array.isArray(raw.platforms) ? raw.platforms : ['YOUTUBE'],
      format: raw.format || 'Short / Reel',
      linkedDraftId: raw.linkedDraftId || null,
      notes: raw.notes || '',
      stages: Array.isArray(raw.stages) ? raw.stages : [],
      createdAt: raw.createdAt || row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch {
    return null;
  }
}

export async function listContentProjects(workspaceId: string): Promise<ContentProject[]> {
  const rows = await prisma.contentDraft.findMany({
    where: { workspaceId, title: { startsWith: PROJECT_PREFIX } },
    orderBy: { updatedAt: 'desc' },
    take: 100,
  });
  return rows.map(parseProject).filter((p): p is ContentProject => Boolean(p));
}

export async function createContentProject(params: {
  workspaceId: string;
  userId: string;
  topic: string;
  platforms?: string[];
  format?: string;
  linkedDraftId?: string | null;
  notes?: string;
  stageDates?: Partial<Record<StageType, string | null>>;
}): Promise<ContentProject> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const stages: ProductionStage[] = STAGE_DEFS.map((def) => ({
    type: def.type,
    label: def.label,
    scheduledAt: params.stageDates?.[def.type] || null,
    status: 'not_started',
    notes: '',
    completedAt: null,
  }));

  const project: ContentProject = {
    id,
    workspaceId: params.workspaceId,
    userId: params.userId,
    topic: params.topic.trim(),
    platforms: params.platforms?.length ? params.platforms : ['YOUTUBE'],
    format: params.format || 'Short / Reel',
    linkedDraftId: params.linkedDraftId || null,
    notes: params.notes || '',
    stages,
    createdAt: now,
    updatedAt: now,
  };

  await prisma.contentDraft.create({
    data: {
      id,
      workspaceId: params.workspaceId,
      userId: params.userId,
      title: `${PROJECT_PREFIX}${id}`,
      body: JSON.stringify(project),
      platform: 'YOUTUBE',
      status: 'DRAFT',
    },
  });

  return project;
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
    stages?: ProductionStage[];
  }
): Promise<ContentProject | null> {
  const row = await prisma.contentDraft.findFirst({
    where: { id: projectId, workspaceId, title: { startsWith: PROJECT_PREFIX } },
  });
  if (!row) return null;
  const existing = parseProject(row);
  if (!existing) return null;

  const updated: ContentProject = {
    ...existing,
    ...(patch.topic !== undefined ? { topic: patch.topic.trim() } : {}),
    ...(patch.platforms !== undefined ? { platforms: patch.platforms } : {}),
    ...(patch.format !== undefined ? { format: patch.format } : {}),
    ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
    ...(patch.linkedDraftId !== undefined ? { linkedDraftId: patch.linkedDraftId } : {}),
    ...(patch.stages !== undefined ? { stages: patch.stages } : {}),
    updatedAt: new Date().toISOString(),
  };

  await prisma.contentDraft.update({
    where: { id: projectId },
    data: { body: JSON.stringify(updated) },
  });

  return updated;
}

export async function deleteContentProject(workspaceId: string, projectId: string): Promise<boolean> {
  const row = await prisma.contentDraft.findFirst({
    where: { id: projectId, workspaceId, title: { startsWith: PROJECT_PREFIX } },
    select: { id: true },
  });
  if (!row) return false;
  await prisma.contentDraft.delete({ where: { id: projectId } });
  return true;
}

let reminderTimer: NodeJS.Timeout | null = null;
let reminderRunning = false;

export function startProductionReminderScheduler(): void {
  if (reminderTimer) return;
  const checkDue = async () => {
    if (reminderRunning) return;
    reminderRunning = true;
    try {
      const rows = await prisma.contentDraft.findMany({
        where: { title: { startsWith: PROJECT_PREFIX } },
        take: 100,
      });
      const now = new Date();
      const todayKey = now.toISOString().slice(0, 10);

      for (const row of rows) {
        const proj = parseProject(row);
        if (!proj) continue;
        for (const stage of proj.stages) {
          if (!stage.scheduledAt) continue;
          if (stage.status === 'completed' || stage.status === 'skipped') continue;
          const stageDate = new Date(stage.scheduledAt);
          if (Number.isNaN(stageDate.getTime())) continue;
          const stageKey = stageDate.toISOString().slice(0, 10);
          if (stageKey === todayKey && now >= stageDate) {
            await emitNotification({
              userId: proj.userId,
              workspaceId: proj.workspaceId,
              type: 'info',
              category: 'publishing',
              title: `${stage.label} Due Today`,
              message: `Your ${stage.label.toLowerCase()} for "${proj.topic}" is scheduled for today.`,
              link: '/dashboard/content?tab=calendar',
              dedupeKey: `prod-rem:${proj.id}:${stage.type}:${stageKey}`,
            }).catch(() => {});
          }
        }
      }
    } catch (err) {
      console.warn('[ProductionReminder] tick error:', (err as Error).message);
    } finally {
      reminderRunning = false;
    }
  };

  setTimeout(() => void checkDue(), 15_000);
  reminderTimer = setInterval(() => void checkDue(), 60_000);
}
