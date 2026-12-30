export type ComposerSectionId =
  | 'idea'
  | 'personalize'
  | 'script'
  | 'video'
  | 'thumbnail'
  | 'details';

export interface ComposerDraftState {
  id?: string;
  title: string;
  topic: string;
  treatedAsScript?: boolean;
  script: string;
  scriptPrevious?: string;
  scriptVersion: number;
  thumbnailGeneratedForVersion?: number;
  detailsGeneratedForVersion?: number;
  nicheId?: string;
  nicheName: string;
  language: string;
  customLanguage?: string;
  languageScriptStyle?: 'mixed' | 'devanagari' | 'roman';
  languageMix?: '70_30' | '50_50' | '30_70';
  tone: string;
  customTone?: string;
  scriptFormat?: string;
  customScriptFormat?: string;
  speakingSpeed?: 'slow' | 'normal' | 'fast' | 'custom';
  customWpm?: number;
  scriptView?: 'clean' | 'production';
  productionScript?: string;
  durationSec: number;
  personalize?: {
    keyTakeaway?: string;
    personalAngle?: string;
    painPoint?: string;
    proofOrExample?: string;
    cta?: string;
    requiredKeywords?: string;
    restrictedKeywords?: string;
  };
  videoUrl: string;
  videoName: string;
  videoSize?: number;
  videoAspectRatio?: '9:16' | '16:9' | '4:5' | '1:1' | 'custom';
  thumbnailUrl: string;
  thumbnailVariants?: Record<string, string>;
  thumbnailBaseUrl?: string;
  thumbnailProject?: string;
  thumbnailHeadline?: string;
  thumbnailHeadlineOptions?: string[];
  thumbnailOverlay?: {
    enabled?: boolean;
    position?: 'auto' | 'top' | 'bottom' | 'left' | 'right';
    style?: 'bold_contrast' | 'clean_shadow' | 'highlighted_pill';
    accentColor?: string;
    placementHint?: string;
    contrastHint?: string;
  };
  thumbnailSource?: 'manual' | 'ai';
  thumbnailPrompt?: string;
  thumbnailComponents?: Array<{ name: string; description: string; role: string }>;
  scriptSources?: Array<{
    title: string;
    publisher: string;
    publishedAt?: string;
    url: string;
    claim: string;
  }>;
  caption: string;
  hashtags: string[];
  platformOverrides: {
    youtube?: { title?: string; description?: string; privacy?: string };
    instagram?: { caption?: string; shareToFeed?: boolean };
    facebook?: { caption?: string };
  };
  selectedPlatforms: ('youtube' | 'instagram' | 'facebook')[];
  lastOpenSection: ComposerSectionId;
  updatedAt?: string;
}

export const DEFAULT_COMPOSER_STATE: ComposerDraftState = {
  title: 'Untitled post',
  topic: '',
  script: '',
  scriptVersion: 0,
  nicheName: 'Default Niche',
  language: 'English',
  tone: 'Conversational',
  durationSec: 60,
  videoUrl: '',
  videoName: '',
  thumbnailUrl: '',
  caption: '',
  hashtags: [],
  platformOverrides: {},
  selectedPlatforms: ['youtube', 'instagram'],
  lastOpenSection: 'script',
};
