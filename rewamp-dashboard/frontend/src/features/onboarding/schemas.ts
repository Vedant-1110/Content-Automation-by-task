import { z } from 'zod';

export const preferencesSchema = z.object({
  // 1. About you
  fullName: z.string().trim().min(1, 'Full name is required'),
  accountType: z.enum(['solo_creator', 'business', 'agency', 'student']),
  country: z.string(),
  timezone: z.string(),
  contentLanguages: z.array(z.string()),
  shortBio: z
    .string()
    .max(300, 'Short bio must be 300 characters or fewer'),

  // 2. Brand and audience
  brandName: z.string(),
  mainNiche: z.string().trim().min(1, 'Main niche is required'),
  industry: z.string(),
  brandVoice: z
    .array(z.string())
    .max(3, 'Select up to 3 brand voices'),
  audienceAgeRanges: z.array(z.string()),
  audienceLocation: z.string(),
  audienceDescription: z
    .string()
    .max(300, 'Audience description must be 300 characters or fewer'),
  goals: z.array(z.string()),

  // 3. Platforms and schedule
  platforms: z.array(z.string()),
  postingFrequency: z.string(),
  bestPostingTimes: z.array(z.string()),
  preferredFormats: z.array(z.string()),
  preferredVideoLength: z.string(),

  // 4. AI and automation
  creativity: z.number().min(0).max(100),
  emojiUsage: z.enum(['none', 'a_few', 'lots']),
  hashtagsPerPost: z.number().min(0).max(30),
  subtitleStyle: z.string(),
  approveBeforePublishing: z.boolean(),
  smartInboxReplyMode: z.enum([
    'review_every',
    'auto_faq_review_rest',
    'send_all',
    'no_ai_replies',
  ]),
  replyTone: z.string(),

  // 5. Budget and team
  monthlyBudget: z.string(),
  openToPaidPromotion: z.boolean(),
  toolsUsedToday: z.array(z.string()),
  teamSize: z.string(),

  // 6. Notifications
  emailAlerts: z.boolean(),
  inAppAlerts: z.boolean(),
  weeklyDigest: z.boolean(),
});

export type PreferencesFormValues = z.infer<typeof preferencesSchema>;

export const preferencesDefaultValues: PreferencesFormValues = {
  fullName: '',
  accountType: 'solo_creator',
  country: 'US',
  timezone: 'America/New_York',
  contentLanguages: ['en'],
  shortBio: '',

  brandName: '',
  mainNiche: '',
  industry: 'technology',
  brandVoice: ['conversational', 'informative'],
  audienceAgeRanges: ['25_34'],
  audienceLocation: 'global',
  audienceDescription: '',
  goals: ['grow_followers', 'engagement'],

  platforms: ['instagram', 'linkedin'],
  postingFrequency: '3_5_week',
  bestPostingTimes: ['ai_decide'],
  preferredFormats: ['short_videos', 'carousels'],
  preferredVideoLength: '30_60s',

  creativity: 60,
  emojiUsage: 'a_few',
  hashtagsPerPost: 5,
  subtitleStyle: 'clean_minimal',
  approveBeforePublishing: true,
  smartInboxReplyMode: 'auto_faq_review_rest',
  replyTone: 'match_brand',

  monthlyBudget: '50_200',
  openToPaidPromotion: false,
  toolsUsedToday: [],
  teamSize: 'solo',

  emailAlerts: true,
  inAppAlerts: true,
  weeklyDigest: true,
};

export const topicPlanSchema = z.object({
  title: z.string().trim().min(1, 'Topic title is required'),
  platform: z.string(),
  format: z.string(),
  priority: z.enum(['high', 'medium', 'low']),
  notes: z
    .string()
    .max(200, 'Angle or notes must be 200 characters or fewer'),
});

export type TopicPlanItem = z.infer<typeof topicPlanSchema>;

export const topicsSchema = z.object({
  // 1. Your interests
  interests: z
    .array(z.string())
    .min(1, 'Select at least 1 interest'),
  customTopics: z.array(z.string()),

  // 2. Trend research
  trendSources: z
    .array(z.string())
    .min(1, 'Select at least 1 trend source'),
  trendWindow: z.enum(['this_week', 'this_month', 'evergreen']),
  keywordsToTrack: z.array(z.string()),
  topicsToAvoid: z.array(z.string()),

  // 3. Content you want to create
  topicPlans: z
    .array(topicPlanSchema)
    .max(10, 'You can add up to 10 topic plans'),
});

export type TopicsFormValues = z.infer<typeof topicsSchema>;

export const createEmptyTopicPlan = (): TopicPlanItem => ({
  title: '',
  platform: 'instagram',
  format: 'reels',
  priority: 'medium',
  notes: '',
});

export const topicsDefaultValues: TopicsFormValues = {
  interests: [],
  customTopics: [],

  trendSources: ['google_trends', 'x'],
  trendWindow: 'this_week',
  keywordsToTrack: [],
  topicsToAvoid: [],

  topicPlans: [],
};
