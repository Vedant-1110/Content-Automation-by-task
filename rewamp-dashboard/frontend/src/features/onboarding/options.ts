export interface SelectOption {
  value: string;
  label: string;
}

export const SCRIPT_DURATION_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 15, label: '15 seconds' },
  { value: 30, label: '30 seconds' },
  { value: 45, label: '45 seconds' },
  { value: 60, label: '60 seconds' },
  { value: 90, label: '90 seconds' },
  { value: 120, label: '2 minutes' },
  { value: 180, label: '3 minutes' },
  { value: 300, label: '5 minutes' },
  { value: 480, label: '8 minutes' },
  { value: 600, label: '10 minutes' },
  { value: 900, label: '15 minutes' },
];

export const SCRIPT_TONE_OPTIONS: SelectOption[] = [
  'Conversational',
  'Professional',
  'Educational',
  'Friendly',
  'Authoritative',
  'Informative',
  'Energetic',
  'Humorous',
  'Witty',
  'Motivational',
  'Emotional',
  'Inspirational',
  'Analytical',
  'Persuasive',
  'Dramatic',
  'Casual',
  'Storytelling',
  'Investigative',
  'News Anchor',
].map((t) => ({ value: t, label: t }));

export const SCRIPT_FORMAT_OPTIONS: SelectOption[] = [
  'Auto — AI Recommended',
  'Talking Head',
  'Problem–Solution',
  'Hook–Value–CTA',
  'Storytelling',
  'Educational Explainer',
  'Myth vs Reality',
  'Comparison',
  'Listicle',
  'Case Study',
  'News and Trending Updates',
  'Step-by-Step Tutorial',
  'Question and Answer',
  'Podcast Style',
  'Faceless Video / Voiceover',
  'Documentary Style',
].map((f) => ({ value: f, label: f }));

export const ACCOUNT_TYPE_OPTIONS: SelectOption[] = [
  { value: 'solo_creator', label: 'Solo creator' },
  { value: 'business', label: 'Business' },
  { value: 'agency', label: 'Agency' },
  { value: 'student', label: 'Student' },
];

export const COUNTRY_OPTIONS: SelectOption[] = [
  { value: 'US', label: 'United States' },
  { value: 'GB', label: 'United Kingdom' },
  { value: 'CA', label: 'Canada' },
  { value: 'AU', label: 'Australia' },
  { value: 'IN', label: 'India' },
  { value: 'DE', label: 'Germany' },
  { value: 'FR', label: 'France' },
  { value: 'SG', label: 'Singapore' },
  { value: 'AE', label: 'United Arab Emirates' },
  { value: 'BR', label: 'Brazil' },
  { value: 'OTHER', label: 'Other' },
];

export const TIMEZONE_OPTIONS: SelectOption[] = [
  { value: 'America/New_York', label: 'Eastern Time (ET)' },
  { value: 'America/Chicago', label: 'Central Time (CT)' },
  { value: 'America/Denver', label: 'Mountain Time (MT)' },
  { value: 'America/Los_Angeles', label: 'Pacific Time (PT)' },
  { value: 'America/Toronto', label: 'Toronto (ET)' },
  { value: 'America/Sao_Paulo', label: 'São Paulo (BRT)' },
  { value: 'Europe/London', label: 'London (GMT/BST)' },
  { value: 'Europe/Paris', label: 'Paris (CET)' },
  { value: 'Europe/Berlin', label: 'Berlin (CET)' },
  { value: 'Asia/Dubai', label: 'Dubai (GST)' },
  { value: 'Asia/Kolkata', label: 'India (IST)' },
  { value: 'Asia/Singapore', label: 'Singapore (SGT)' },
  { value: 'Australia/Sydney', label: 'Sydney (AEST)' },
  { value: 'UTC', label: 'UTC' },
];

const COUNTRY_TIMEZONE_MAP: Record<string, string> = {
  US: 'America/New_York',
  GB: 'Europe/London',
  CA: 'America/Toronto',
  AU: 'Australia/Sydney',
  IN: 'Asia/Kolkata',
  DE: 'Europe/Berlin',
  FR: 'Europe/Paris',
  SG: 'Asia/Singapore',
  AE: 'Asia/Dubai',
  BR: 'America/Sao_Paulo',
  OTHER: 'UTC',
};

export function getDefaultTimezoneForCountry(country: string): string {
  return COUNTRY_TIMEZONE_MAP[country] ?? 'UTC';
}

export const CONTENT_LANGUAGE_OPTIONS: SelectOption[] = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'Hindi' },
  { value: 'gu', label: 'Gujarati' },
  { value: 'hinglish', label: 'Hinglish' },
];

export const INDUSTRY_OPTIONS: SelectOption[] = [
  { value: 'technology', label: 'Technology & SaaS' },
  { value: 'ecommerce', label: 'E-commerce & retail' },
  { value: 'education', label: 'Education & coaching' },
  { value: 'finance', label: 'Finance & fintech' },
  { value: 'health_wellness', label: 'Health & wellness' },
  { value: 'media_entertainment', label: 'Media & entertainment' },
  { value: 'marketing_agency', label: 'Marketing & creative' },
  { value: 'real_estate', label: 'Real estate' },
  { value: 'hospitality', label: 'Food, travel & hospitality' },
  { value: 'other', label: 'Other' },
];

export const BRAND_VOICE_OPTIONS: SelectOption[] = [
  { value: 'professional', label: 'Professional' },
  { value: 'informative', label: 'Informative' },
  { value: 'conversational', label: 'Conversational' },
  { value: 'entertaining', label: 'Entertaining' },
  { value: 'inspirational', label: 'Inspirational' },
  { value: 'bold', label: 'Bold' },
  { value: 'minimal', label: 'Minimal' },
];

export const AUDIENCE_AGE_OPTIONS: SelectOption[] = [
  { value: '13_17', label: '13–17' },
  { value: '18_24', label: '18–24' },
  { value: '25_34', label: '25–34' },
  { value: '35_44', label: '35–44' },
  { value: '45_54', label: '45–54' },
  { value: '55_plus', label: '55+' },
];

export const AUDIENCE_LOCATION_OPTIONS: SelectOption[] = [
  { value: 'global', label: 'Global' },
  { value: 'north_america', label: 'North America' },
  { value: 'europe', label: 'Europe' },
  { value: 'asia_pacific', label: 'Asia-Pacific' },
  { value: 'latin_america', label: 'Latin America' },
  { value: 'middle_east_africa', label: 'Middle East & Africa' },
  { value: 'local', label: 'Local / regional' },
];

export const GOAL_OPTIONS: SelectOption[] = [
  { value: 'grow_followers', label: 'Grow followers' },
  { value: 'engagement', label: 'Engagement' },
  { value: 'leads', label: 'Leads' },
  { value: 'sales', label: 'Sales' },
  { value: 'awareness', label: 'Awareness' },
  { value: 'save_time', label: 'Save time' },
  { value: 'personal_brand', label: 'Personal brand' },
];

export const PLATFORM_OPTIONS: SelectOption[] = [
  { value: 'instagram', label: 'Instagram' },
  { value: 'x', label: 'X' },
  { value: 'youtube', label: 'YouTube' },
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'facebook', label: 'Facebook' },
  { value: 'threads', label: 'Threads' },
  { value: 'tiktok', label: 'TikTok' },
];

export const POSTING_FREQUENCY_OPTIONS: SelectOption[] = [
  { value: 'daily', label: 'Daily' },
  { value: '3_5_week', label: '3–5 times per week' },
  { value: '1_2_week', label: '1–2 times per week' },
  { value: 'few_month', label: 'A few times a month' },
];

export const POSTING_TIME_OPTIONS: SelectOption[] = [
  { value: 'morning', label: 'Morning' },
  { value: 'afternoon', label: 'Afternoon' },
  { value: 'evening', label: 'Evening' },
  { value: 'late_night', label: 'Late night' },
  { value: 'ai_decide', label: 'Let AI decide' },
];

export const FORMAT_OPTIONS: SelectOption[] = [
  { value: 'reels', label: 'Reels' },
  { value: 'short_videos', label: 'Short videos' },
  { value: 'carousels', label: 'Carousels' },
  { value: 'static_posts', label: 'Static posts' },
  { value: 'text_posts', label: 'Text posts' },
  { value: 'threads', label: 'Threads' },
  { value: 'stories', label: 'Stories' },
];

export const VIDEO_LENGTH_OPTIONS: SelectOption[] = [
  { value: 'under_15s', label: 'Under 15 seconds' },
  { value: '15_30s', label: '15–30 seconds' },
  { value: '30_60s', label: '30–60 seconds' },
  { value: '1_3m', label: '1–3 minutes' },
  { value: 'over_3m', label: '3+ minutes' },
  { value: 'no_preference', label: 'No preference' },
];

export const EMOJI_USAGE_OPTIONS: SelectOption[] = [
  { value: 'none', label: 'None' },
  { value: 'a_few', label: 'A few' },
  { value: 'lots', label: 'Lots' },
];

export const SUBTITLE_STYLE_OPTIONS: SelectOption[] = [
  { value: 'clean_minimal', label: 'Clean minimal' },
  { value: 'bold_dynamic', label: 'Bold & dynamic' },
  { value: 'highlighted_keywords', label: 'Highlighted keywords' },
  { value: 'classic_captions', label: 'Classic captions' },
  { value: 'none', label: 'No subtitles' },
];

export const SMART_INBOX_MODE_OPTIONS: SelectOption[] = [
  { value: 'review_every', label: 'Review every reply' },
  { value: 'auto_faq_review_rest', label: 'Auto-send FAQs and review the rest' },
  { value: 'send_all', label: 'Send all automatically' },
  { value: 'no_ai_replies', label: 'No AI replies' },
];

export const REPLY_TONE_OPTIONS: SelectOption[] = [
  { value: 'match_brand', label: 'Match brand voice' },
  { value: 'warm_friendly', label: 'Warm & friendly' },
  { value: 'concise_helpful', label: 'Concise & helpful' },
  { value: 'professional', label: 'Professional' },
  { value: 'playful', label: 'Playful' },
];

interface CurrencyConfig {
  code: string;
  locale: string;
  multiplier: number;
  roundTo: number;
}

const COUNTRY_CURRENCY_MAP: Record<string, CurrencyConfig> = {
  US: { code: 'USD', locale: 'en-US', multiplier: 1, roundTo: 10 },
  GB: { code: 'GBP', locale: 'en-GB', multiplier: 0.8, roundTo: 10 },
  CA: { code: 'CAD', locale: 'en-CA', multiplier: 1.4, roundTo: 10 },
  AU: { code: 'AUD', locale: 'en-AU', multiplier: 1.5, roundTo: 10 },
  IN: { code: 'INR', locale: 'en-IN', multiplier: 85, roundTo: 500 },
  DE: { code: 'EUR', locale: 'de-DE', multiplier: 0.9, roundTo: 5 },
  FR: { code: 'EUR', locale: 'fr-FR', multiplier: 0.9, roundTo: 5 },
  SG: { code: 'SGD', locale: 'en-SG', multiplier: 1.35, roundTo: 10 },
  AE: { code: 'AED', locale: 'en-AE', multiplier: 3.67, roundTo: 50 },
  BR: { code: 'BRL', locale: 'pt-BR', multiplier: 5.5, roundTo: 50 },
  OTHER: { code: 'USD', locale: 'en-US', multiplier: 1, roundTo: 10 },
};

const BUDGET_TIERS = [
  { value: 'under_50', minUsd: null, maxUsd: 50 },
  { value: '50_200', minUsd: 50, maxUsd: 200 },
  { value: '200_500', minUsd: 200, maxUsd: 500 },
  { value: '500_2000', minUsd: 500, maxUsd: 2000 },
  { value: 'over_2000', minUsd: 2000, maxUsd: null },
] as const;

function formatCurrencyAmount(usdAmount: number, cfg: CurrencyConfig): string {
  const raw = usdAmount * cfg.multiplier;
  const rounded = Math.max(cfg.roundTo, Math.round(raw / cfg.roundTo) * cfg.roundTo);
  return new Intl.NumberFormat(cfg.locale, {
    style: 'currency',
    currency: cfg.code,
    maximumFractionDigits: 0,
  }).format(rounded);
}

export function getCountryCurrencyCode(country: string): string {
  return (COUNTRY_CURRENCY_MAP[country] ?? COUNTRY_CURRENCY_MAP.US).code;
}

export function getMonthlyBudgetOptions(country: string): SelectOption[] {
  const cfg = COUNTRY_CURRENCY_MAP[country] ?? COUNTRY_CURRENCY_MAP.US;

  return BUDGET_TIERS.map((tier) => {
    if (tier.minUsd === null && tier.maxUsd !== null) {
      return {
        value: tier.value,
        label: `Under ${formatCurrencyAmount(tier.maxUsd, cfg)} / month`,
      };
    }
    if (tier.minUsd !== null && tier.maxUsd === null) {
      return {
        value: tier.value,
        label: `${formatCurrencyAmount(tier.minUsd, cfg)}+ / month`,
      };
    }
    return {
      value: tier.value,
      label: `${formatCurrencyAmount(tier.minUsd!, cfg)}–${formatCurrencyAmount(tier.maxUsd!, cfg)} / month`,
    };
  });
}

export const MONTHLY_BUDGET_OPTIONS: SelectOption[] = getMonthlyBudgetOptions('US');

export const TEAM_SIZE_OPTIONS: SelectOption[] = [
  { value: 'solo', label: 'Just me' },
  { value: '2_5', label: '2–5 people' },
  { value: '6_15', label: '6–15 people' },
  { value: '16_50', label: '16–50 people' },
  { value: '50_plus', label: '50+ people' },
];

export const INTEREST_OPTIONS: SelectOption[] = [
  { value: 'ai_tech', label: 'AI and tech' },
  { value: 'coding', label: 'Coding' },
  { value: 'startups', label: 'Startups' },
  { value: 'finance', label: 'Finance' },
  { value: 'productivity', label: 'Productivity' },
  { value: 'education', label: 'Education' },
  { value: 'health_fitness', label: 'Health and fitness' },
  { value: 'food', label: 'Food' },
  { value: 'travel', label: 'Travel' },
  { value: 'fashion', label: 'Fashion' },
  { value: 'gaming', label: 'Gaming' },
  { value: 'movies_music', label: 'Movies and music' },
  { value: 'sports', label: 'Sports' },
  { value: 'news', label: 'News' },
  { value: 'humour', label: 'Humour' },
  { value: 'personal_growth', label: 'Personal growth' },
];

export const TREND_SOURCE_OPTIONS: SelectOption[] = [
  { value: 'google_trends', label: 'Google Trends' },
  { value: 'x', label: 'X' },
  { value: 'reddit', label: 'Reddit' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'blogs', label: 'Blogs' },
  { value: 'news_feeds', label: 'News feeds' },
];

export const TREND_WINDOW_OPTIONS: SelectOption[] = [
  { value: 'this_week', label: 'This week' },
  { value: 'this_month', label: 'This month' },
  { value: 'evergreen', label: 'Evergreen' },
];

export const PRIORITY_OPTIONS: SelectOption[] = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];
