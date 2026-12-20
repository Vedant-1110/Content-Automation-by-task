export type Account = {
  id: string;
  name: string;
  handle?: string | null;
  platform: 'YOUTUBE' | 'INSTAGRAM' | 'FACEBOOK';
  connectionType: string;
  accountType?: string | null;
  metadata?: Record<string, unknown> | null;
  followerCount: number;
};

export type TargetState = {
  youtube: boolean;
  instagram: boolean;
  facebook: boolean;
};

export type ResultValue = {
  status?: string;
  url?: string;
  error?: string;
  result?: { url?: string; thumbnailStatus?: string };
};

export type HistoryItem = {
  id: string;
  title: string;
  status: string;
  platform?: string;
  source?: string;
  createdAt: string;
  updatedAt: string;
  results: Record<string, unknown>;
};

export type Reference = {
  id: string;
  title: string;
  caption?: string;
  description?: string;
  tags?: string[];
  topComments?: string[];
  channelTitle?: string;
  thumbnailUrl?: string;
  videoUrl?: string;
  trendScore?: number;
  viewCount?: number;
  likeCount?: number;
  commentCount?: number;
  shareCount?: number;
  platform: 'YouTube' | 'Instagram' | 'Facebook';
  url?: string;
};

export type NichePillar = {
  id?: string;
  name: string;
  description?: string | null;
  targetSharePercent: number;
};

export type NicheBriefData = {
  id?: string;
  version?: number;
  category: string;
  painPoint: string;
  persona: string;
  positioningStatement: string;
  pillars: NichePillar[];
};

export type LoaderTask = {
  title: string;
  stages: string[];
  accent?: 'indigo' | 'blue' | 'pink' | 'orange' | 'emerald';
};
