export type StageType = 'script' | 'shoot' | 'editing' | 'metadata' | 'publish';
export type StageStatus = 'not_started' | 'in_progress' | 'completed' | 'skipped';

export interface ProductionStage {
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

export interface ContentProject {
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
  stages: ProductionStage[];
  createdAt: string;
  updatedAt: string;
}

export const STAGE_META: Record<
  StageType,
  {
    label: string;
    badgeClass: string;
    eventClass: string;
    dotClass: string;
  }
> = {
  script: {
    label: 'Script',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60',
    eventClass: 'border-violet-200 dark:border-violet-800/60 text-violet-800 dark:text-violet-200 bg-violet-50 dark:bg-violet-950/40',
    dotClass: 'bg-violet-500',
  },
  shoot: {
    label: 'Shoot',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
    eventClass: 'border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40',
    dotClass: 'bg-amber-500',
  },
  editing: {
    label: 'Editing',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60',
    eventClass: 'border-sky-200 dark:border-sky-800/60 text-sky-800 dark:text-sky-200 bg-sky-50 dark:bg-sky-950/40',
    dotClass: 'bg-sky-500',
  },
  metadata: {
    label: 'Metadata',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800/60',
    eventClass: 'border-teal-200 dark:border-teal-800/60 text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/40',
    dotClass: 'bg-teal-500',
  },
  publish: {
    label: 'Publish',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
    eventClass: 'border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40',
    dotClass: 'bg-emerald-500',
  },
};

export const STAGE_ORDER: StageType[] = ['script', 'shoot', 'editing', 'metadata', 'publish'];

export const STATUS_LABELS: Record<StageStatus, string> = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  completed: 'Completed',
  skipped: 'Skipped',
};
