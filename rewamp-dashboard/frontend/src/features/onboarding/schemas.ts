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
  mainNiche: z.string().optional(),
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

  // Optional legacy/module defaults preserved cleanly for existing stored user profiles
  creativity: z.number().min(0).max(100).optional(),
  emojiUsage: z.enum(['none', 'a_few', 'lots']).optional(),
  hashtagsPerPost: z.number().min(0).max(30).optional(),
  subtitleStyle: z.string().optional(),
  approveBeforePublishing: z.boolean().optional(),
  smartInboxReplyMode: z
    .enum(['review_every', 'auto_faq_review_rest', 'send_all', 'no_ai_replies'])
    .optional(),
  replyTone: z.string().optional(),

  monthlyBudget: z.string().optional(),
  openToPaidPromotion: z.boolean().optional(),
  toolsUsedToday: z.array(z.string()).optional(),
  teamSize: z.string().optional(),

  // 3. Script preferences
  scriptDurationSec: z.number().min(15).max(900).optional(),
  scriptTone: z.string().optional(),
  scriptFormat: z.string().optional(),
  signatureTagline: z
    .string()
    .max(300, 'Signature tagline must be 300 characters or fewer')
    .optional(),

  // 4. Notifications
  emailAlerts: z.boolean(),
  inAppAlerts: z.boolean(),
  weeklyDigest: z.boolean(),
  notificationFrequency: z.enum(['instant', 'daily', 'weekly']).optional(),
  notificationCategories: z
    .object({
      content: z.boolean(),
      publishing: z.boolean(),
      inbox: z.boolean(),
      accounts: z.boolean(),
      trends: z.boolean(),
    })
    .optional(),
});

export type PreferencesFormValues = z.infer<typeof preferencesSchema>;

export const preferencesDefaultValues: PreferencesFormValues = {
  fullName: '',
  accountType: 'solo_creator',
  country: 'IN',
  timezone: 'Asia/Kolkata',
  contentLanguages: ['English'],
  shortBio: '',

  brandName: '',
  mainNiche: '',
  industry: 'technology',
  brandVoice: [],
  audienceAgeRanges: [],
  audienceLocation: 'global',
  audienceDescription: '',
  goals: [],

  platforms: [],
  postingFrequency: '3_5_week',
  bestPostingTimes: [],
  preferredFormats: [],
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

  scriptDurationSec: 60,
  scriptTone: 'Conversational',
  scriptFormat: 'Auto — AI Recommended',
  signatureTagline: '',

  emailAlerts: true,
  inAppAlerts: true,
  weeklyDigest: true,
  notificationFrequency: 'instant',
  notificationCategories: {
    content: true,
    publishing: true,
    inbox: true,
    accounts: true,
    trends: true,
  },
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

  // Optional legacy field kept non-mandatory for backwards compatibility
  topicPlans: z
    .array(topicPlanSchema)
    .max(10, 'You can add up to 10 topic plans')
    .optional(),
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

  trendSources: [],
  trendWindow: 'this_week',
  keywordsToTrack: [],
  topicsToAvoid: [],

  topicPlans: [],
};
