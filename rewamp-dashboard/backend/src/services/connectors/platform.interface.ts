export interface NormalizedProfile {
  externalId: string;
  name: string;
  handle?: string | null;
  avatarUrl?: string | null;
  followerCount: number;
}

export interface NormalizedMedia {
  externalId: string;
  title: string;
  description?: string;
  thumbnailUrl?: string | null;
  publishedAt?: Date | null;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  url?: string;
}

export interface PlatformConnector {
  platform: 'YOUTUBE' | 'INSTAGRAM' | 'FACEBOOK' | 'LINKEDIN' | 'X';
  getProfile(accountId: string): Promise<NormalizedProfile>;
  listMedia(accountId: string, limit?: number): Promise<NormalizedMedia[]>;
  replyComment?(accountId: string, parentId: string, text: string): Promise<{ id: string }>;
}
