import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Film,
  Globe,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  MessageSquare,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Video as VideoIcon,
  X,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError, apiFetch } from '../../lib/api';
import { ScoutingLoader } from '../../components/ui/ScoutingLoader';
import { Editor as ThumbnailEditor } from '../youtube/Editor';
import { compose, render as renderYoutubeArt, type Art } from '../youtube/canvas';
import { Editor as ReelThumbnailEditor, type TrainedPrompt } from '../instagram/Editor';
import {
  compose as composeReel,
  render as renderReelArt,
  type Art as ReelArt,
  type AspectRatio,
} from '../instagram/canvas';
import { EngagementPanel, type DraftEntry } from '../instagram/EngagementPanel';
import { NicheBriefStudioPanel } from './NicheBriefStudioPanel';
import { UnifiedCoverStudio } from './UnifiedCoverStudio';
import { VideoAnalyticsHoverCard } from '../../components/ui/VideoAnalyticsHoverCard';
import { FacebookEngagementSection } from './FacebookEngagementSection';
import type {
  Account,
  HistoryItem,
  LoaderTask,
  NicheBriefData,
  Reference,
  ResultValue,
  TargetState,
} from './types';
import '../youtube/workspace.css';
import '../instagram/workspace.css';

const readFileAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });

const isFacebookPersonalProfile = (account: Account): boolean => {
  const meta = account.metadata as { accountKind?: string; tokenKind?: string } | null | undefined;
  return Boolean(meta?.accountKind === 'user' && meta?.tokenKind !== 'page' && account.accountType !== 'PAGE');
};

const isPublishableAccount = (account: Account): boolean => {
  if (account.platform === 'YOUTUBE') return account.connectionType === 'OAUTH_AUTHORIZED';
  if (account.platform === 'FACEBOOK') return !isFacebookPersonalProfile(account);
  return account.connectionType === 'OAUTH_AUTHORIZED';
};

const accountWarningText = (account: Account | undefined): string | null => {
  if (!account) return null;
  if (account.platform === 'YOUTUBE' && account.connectionType !== 'OAUTH_AUTHORIZED') {
    return `"${account.name}" was added as a Public Tracked channel (read-only analytics). YouTube video uploads require Google OAuth authorization.`;
  }
  if (account.platform === 'FACEBOOK' && isFacebookPersonalProfile(account)) {
    return `"${account.name}" is connected as a personal Facebook profile. Meta Graph API only allows publishing posts or videos to a Facebook Page.`;
  }
  return null;
};



export function AutomationCenter() {
  const [params] = useSearchParams();
  const initialPlatform = params.get('platform');

  const [step, setStep] = useState(0);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [openingDraftId, setOpeningDraftId] = useState<string | null>(null);
  const [historyTab, setHistoryTab] = useState<'history' | 'facebook' | 'instagram'>('history');

  // Step 01: Discovery
  const [refs, setRefs] = useState<Reference[]>([]);
  const [selectedRefs, setSelectedRefs] = useState<Reference[]>([]);
  const [discoverySource, setDiscoverySource] = useState<
    'youtube' | 'instagram' | 'facebook' | 'all'
  >(
    initialPlatform === 'facebook'
      ? 'facebook'
      : initialPlatform === 'instagram'
        ? 'instagram'
        : initialPlatform === 'youtube'
          ? 'youtube'
          : 'all'
  );
  const [contentFormat, setContentFormat] = useState<'all' | 'shorts' | 'videos'>('all');
  const [country, setCountry] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('rewamp_discovery_country') || 'IN';
    }
    return 'IN';
  });
  const [countrySearch, setCountrySearch] = useState('');
  const [countryMenuOpen, setCountryMenuOpen] = useState(false);

  const COUNTRIES = [
    { code: 'WW', name: 'Worldwide', flag: '🌐' },
    { code: 'IN', name: 'India', flag: '🇮🇳' },
    { code: 'US', name: 'United States', flag: '🇺🇸' },
    { code: 'GB', name: 'United Kingdom', flag: '🇬🇧' },
    { code: 'CA', name: 'Canada', flag: '🇨🇦' },
    { code: 'AU', name: 'Australia', flag: '🇦🇺' },
    { code: 'AE', name: 'United Arab Emirates', flag: '🇦🇪' },
    { code: 'DE', name: 'Germany', flag: '🇩🇪' },
    { code: 'FR', name: 'France', flag: '🇫🇷' },
    { code: 'JP', name: 'Japan', flag: '🇯🇵' },
    { code: 'KR', name: 'South Korea', flag: '🇰🇷' },
    { code: 'BR', name: 'Brazil', flag: '🇧🇷' },
    { code: 'ID', name: 'Indonesia', flag: '🇮🇩' },
    { code: 'SG', name: 'Singapore', flag: '🇸🇬' },
    { code: 'SA', name: 'Saudi Arabia', flag: '🇸🇦' },
  ];
  const selectedCountryObj = COUNTRIES.find((c) => c.code === country) || COUNTRIES[1];
  const handleSelectCountry = (code: string) => {
    setCountry(code);
    setCountryMenuOpen(false);
    setCountrySearch('');
    if (typeof window !== 'undefined') {
      localStorage.setItem('rewamp_discovery_country', code);
    }
  };
  const [customRefTitle, setCustomRefTitle] = useState('');
  const [customRefUrl, setCustomRefUrl] = useState('');
  const [customRefNotes, setCustomRefNotes] = useState('');

  // Targets (toggled in 05 Target & Publish)
  const [targets, setTargets] = useState<TargetState>({
    youtube: initialPlatform === 'youtube',
    instagram: initialPlatform === 'instagram',
    facebook: initialPlatform === 'facebook',
  });

  // Step 02: Brief, Niche Brief & Unified Final Script
  const [nicheBrief, setNicheBrief] = useState<NicheBriefData | null>(null);
  const [suggestedTopics, setSuggestedTopics] = useState<string[]>([]);
  const [hasPreferences, setHasPreferences] = useState<boolean | null>(null);
  const [scriptGenMode, setScriptGenMode] = useState<'quick' | 'personalized'>('quick');
  const [perspective, setPerspective] = useState('Explain it simply');
  const [personalExperience, setPersonalExperience] = useState('');
  const [coreTakeaway, setCoreTakeaway] = useState('');
  const [hookStyle, setHookStyle] = useState('Let AI decide');
  const [ctaChoice, setCtaChoice] = useState('Follow for more');
  const [commentKeyword, setCommentKeyword] = useState('');
  const [adaptiveAnswer, setAdaptiveAnswer] = useState('');
  const [scriptFeedback, setScriptFeedback] = useState('');
  const [dmRules, setDmRules] = useState<Array<{ id: string; name: string; keywords: string[]; resourceLink?: string }>>([]);
  const [selectedPillar, setSelectedPillar] = useState('');
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [script, setScript] = useState('');
  const [audience, setAudience] = useState('');
  const [tone, setTone] = useState('Clear and practical');
  const [language, setLanguage] = useState('English');
  const [duration, setDuration] = useState('60 seconds');
  const [customDuration, setCustomDuration] = useState('');
  const [cta, setCta] = useState('Follow and share your thoughts below');
  const [instructions, setInstructions] = useState('');

  // Step 03: Cover & Thumbnail (YouTube Shorts/Video, Instagram Reels, Facebook)
  const [activeThumbPlatform, setActiveThumbPlatform] = useState<'youtube' | 'instagram' | 'facebook'>('youtube');
  const [canvasFormat, setCanvasFormat] = useState<'16:9' | '9:16' | '1:1'>('9:16');
  const [facebookThumbFormat, setFacebookThumbFormat] = useState<'9:16' | '16:9'>('9:16');
  const [platformThumbs, setPlatformThumbs] = useState<{
    youtube: string;
    instagram: string;
    facebook: string;
  }>({ youtube: '', instagram: '', facebook: '' });
  const [customCoverPrompt, setCustomCoverPrompt] = useState('');
  const [thumbRefMode, setThumbRefMode] = useState<
    'keep_layout' | 'merge_refs' | 'custom_only' | 'script_default'
  >('keep_layout');
  const [excludedThumbRefIds, setExcludedThumbRefIds] = useState<string[]>([]);
  const [focusedThumbRefId, setFocusedThumbRefId] = useState('');
  const [videoFrames, setVideoFrames] = useState<string[]>([]);
  const [thumbWarning, setThumbWarning] = useState('');
  const [detectedThumbNiche, setDetectedThumbNiche] = useState<{
    id: string;
    styleName: string;
  } | null>(null);
  const [refImageDataUrl, setRefImageDataUrl] = useState('');
  const [refImageName, setRefImageName] = useState('');
  const [canvasArts, setCanvasArts] = useState<Art[]>([]);
  const [selectedArtIdx, setSelectedArtIdx] = useState(0);
  const [finalArtIdx, setFinalArtIdx] = useState(-1);
  const [reelArts, setReelArts] = useState<ReelArt[]>([]);
  const [selectedReelIdx, setSelectedReelIdx] = useState(0);
  const [finalReelIdx, setFinalReelIdx] = useState(-1);
  const [finalThumbnailDataUrl, setFinalThumbnailDataUrl] = useState('');
  const [trainedPrompts, setTrainedPrompts] = useState<TrainedPrompt[]>([]);
  const [useTrainedPrompts, setUseTrainedPrompts] = useState(true);

  // Step 04: Video & AI Captions
  const [titleOptions, setTitleOptions] = useState<string[]>([]);
  const [caption, setCaption] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [facebookHashtags, setFacebookHashtags] = useState('');
  const [video, setVideo] = useState('');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [videoName, setVideoName] = useState('');
  const [videoPreviewUrl, setVideoPreviewUrl] = useState('');

  // Step 05: Platform Settings
  const [youtube, setYoutube] = useState({
    accountId: '',
    privacyStatus: 'private',
    isShort: true,
    madeForKids: false,
    synthetic: false,
    notifySubscribers: true,
    scheduleAt: '',
  });
  const [instagram, setInstagram] = useState({
    accountId: '',
    shareToFeed: true,
    scheduleAt: '',
  });
  const [facebook, setFacebook] = useState({
    pageId: '',
    publishType: 'video' as 'video' | 'post',
    title: '',
    description: '',
    scheduleAt: '',
  });

  const [loader, setLoader] = useState<LoaderTask | null>(null);
  const [message, setMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [results, setResults] = useState<Record<string, ResultValue>>({});
  const [automationId, setAutomationId] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  const busy = Boolean(loader);

  const load = async () => {
    const [workspace, historyRes, briefRes, igPromptsRes, dmRulesRes] = await Promise.all([
      apiFetch<{ accounts: Account[] }>('/automation/workspace'),
      apiFetch<{ items: HistoryItem[] }>('/automation/history'),
      apiFetch<{ current: NicheBriefData | null }>('/niche-brief').catch(() => ({ current: null })),
      apiFetch<{ prompts: TrainedPrompt[] }>('/instagram/prompts').catch(() => ({ prompts: [] })),
      apiFetch<{ rules: Array<{ id: string; name: string; keywords: string[]; resourceLink?: string }> }>('/inbox/automations').catch(() => ({ rules: [] })),
    ]);

    setAccounts(workspace.accounts);
    setHistory(historyRes.items);
    if (briefRes.current) {
      setNicheBrief(briefRes.current);
      setAudience((prev) => prev || briefRes.current?.persona || '');
    }
    setTrainedPrompts(igPromptsRes.prompts || []);
    setDmRules(dmRulesRes.rules || []);

    const defaults = {
      youtube: workspace.accounts.find((a) => a.platform === 'YOUTUBE')?.id || '',
      instagram: workspace.accounts.find((a) => a.platform === 'INSTAGRAM')?.id || '',
      facebook: workspace.accounts.find((a) => a.platform === 'FACEBOOK')?.id || '',
    };
    setYoutube((v) => ({ ...v, accountId: v.accountId || defaults.youtube }));
    setInstagram((v) => ({ ...v, accountId: v.accountId || defaults.instagram }));
    setFacebook((v) => ({ ...v, pageId: v.pageId || defaults.facebook }));
  };

  const loadHistory = async () => {
    setHistoryLoading(true);
    try {
      const response = await apiFetch<{ items: HistoryItem[] }>('/automation/history');
      setHistory(response.items);
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    void load().catch((e) => setErrorMsg((e as Error).message));
  }, []);

  useEffect(() => {
    if (step !== 5) return;
    void loadHistory().catch((e) => setErrorMsg((e as Error).message));
  }, [step]);

  const selectedCount = Object.values(targets).filter(Boolean).length;
  const accountFor = (platform: Account['platform']) =>
    accounts.filter((a) => a.platform === platform);

  const hasVideo = Boolean(videoPreviewUrl || videoFile || video || videoUrl.trim());
  const needsVideo = Boolean(
    targets.youtube ||
      targets.instagram ||
      (targets.facebook && facebook.publishType !== 'post')
  );
  const facebookPostReady = Boolean(
    targets.facebook &&
      facebook.publishType === 'post' &&
      (facebook.description.trim() || description.trim() || caption.trim() || facebook.title.trim() || title.trim())
  );

  const targetValid =
    selectedCount > 0 &&
    (!targets.youtube || Boolean(youtube.accountId)) &&
    (!targets.instagram || Boolean(instagram.accountId)) &&
    (!targets.facebook || Boolean(facebook.pageId)) &&
    (!needsVideo || hasVideo) &&
    (needsVideo || facebookPostReady);

  const stepLabels = [
    'Discover Top 10',
    'Script Studio',
    'Cover & Thumbnail',
    'Video & AI Captions',
    'Target & Publish',
    'Live Stats & History',
  ];

  const effectiveDuration =
    duration === 'custom' ? customDuration.trim() || 'a flexible duration' : duration;

  const resolveRefThumbnail = (ref: Reference): string => {
    if (ref.thumbnailUrl && /^https?:\/\//i.test(ref.thumbnailUrl)) return ref.thumbnailUrl;
    const ytMatch = ref.url?.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i);
    if (ytMatch?.[1]) return `https://i.ytimg.com/vi/${ytMatch[1]}/hqdefault.jpg`;
    return '';
  };

  const refThumbKey = (ref: Reference) => `${ref.platform}:${ref.id}`;
  const availableThumbRefs = selectedRefs.filter(
    (r) => Boolean(resolveRefThumbnail(r)) && !excludedThumbRefIds.includes(refThumbKey(r))
  );
  const getActiveCreatorThumbUrls = (
    modeOverride?: 'keep_layout' | 'merge_refs' | 'custom_only' | 'script_default',
    focusOverride?: string
  ): string[] => {
    const activeMode = modeOverride || thumbRefMode;
    if (activeMode === 'custom_only') return [];
    if (activeMode === 'merge_refs') {
      return availableThumbRefs.map(resolveRefThumbnail).filter(Boolean).slice(0, 3);
    }
    const targetId = focusOverride ?? focusedThumbRefId;
    const focused = availableThumbRefs.find((r) => refThumbKey(r) === targetId) || availableThumbRefs[0];
    return focused ? [resolveRefThumbnail(focused)].filter(Boolean) : [];
  };

  const toggleReference = (ref: Reference) => {
    setErrorMsg('');
    const prevAutoTopic = selectedRefs.map((r) => r.title).join(' + ').slice(0, 140);
    const exists = selectedRefs.some((r) => r.id === ref.id && r.platform === ref.platform);
    if (exists) {
      const next = selectedRefs.filter((r) => !(r.id === ref.id && r.platform === ref.platform));
      setSelectedRefs(next);
      setExcludedThumbRefIds((prev) => prev.filter((k) => k !== refThumbKey(ref)));
      if (!topic.trim() || topic === prevAutoTopic) {
        setTopic(next.map((r) => r.title).join(' + ').slice(0, 140));
      }
      if (next.length < 2 && thumbRefMode === 'merge_refs') {
        setThumbRefMode('keep_layout');
      }
      return;
    }
    if (selectedRefs.length >= 3) {
      setErrorMsg('You can select up to 3 references. Remove one to add another.');
      return;
    }
    const next = [...selectedRefs, ref];
    setSelectedRefs(next);
    setExcludedThumbRefIds((prev) => prev.filter((k) => k !== refThumbKey(ref)));
    if (!topic.trim() || topic === prevAutoTopic) {
      setTopic(next.map((r) => r.title).join(' + ').slice(0, 140));
    }
    if (!title.trim()) setTitle(ref.title);
  };

  const addCustomReference = (e: FormEvent) => {
    e.preventDefault();
    if (!customRefTitle.trim() && !customRefUrl.trim()) return;
    if (selectedRefs.length >= 3) {
      setErrorMsg('Maximum 3 references selected. Remove one first.');
      return;
    }
    const customItem: Reference = {
      id: `custom_${Date.now()}`,
      title: customRefTitle.trim() || 'Custom Reference',
      caption: customRefNotes.trim() || customRefTitle.trim() || customRefUrl.trim(),
      channelTitle: 'Custom reference',
      platform: discoverySource === 'instagram' ? 'Instagram' : discoverySource === 'youtube' ? 'YouTube' : 'Facebook',
      url: customRefUrl.trim() || undefined,
      trendScore: 100,
    };
    setSelectedRefs((prev) => [...prev, customItem]);
    if (!topic.trim()) setTopic(customItem.title);
    if (!title.trim()) setTitle(customItem.title);
    setCustomRefTitle('');
    setCustomRefUrl('');
    setCustomRefNotes('');
  };

  const discoverPersonalized = async (overrideCountry?: string) => {
    const activeCountry = overrideCountry || country;
    try {
      const ytFormat = contentFormat === 'shorts' ? 'shorts' : contentFormat === 'videos' ? 'videos' : 'all';
      const res = await apiFetch<{
        hasPreferences: boolean;
        suggestedTopics: string[];
        items: Reference[];
      }>(`/automation/discover/personalized?country=${encodeURIComponent(activeCountry)}&format=${ytFormat}`);
      setHasPreferences(res.hasPreferences);
      setSuggestedTopics(res.suggestedTopics || []);
      if (res.items?.length) {
        setRefs(res.items);
        setMessage(`Loaded ${res.items.length} personalized recommendations for your Niche Brief.`);
      }
    } catch {
      // Non-blocking: user can still search manually
    }
  };

  const discover = async (overrideQuery?: string) => {
    const searchQuery = overrideQuery !== undefined ? overrideQuery : topic;
    setErrorMsg('');
    setMessage('');
    setLoader({
      title: `Scouting Top 10 references (${discoverySource.toUpperCase()})`,
      stages: [
        'Connecting to selected platform trend feeds...',
        'Analyzing views, likes, comments & share velocity...',
        'Synthesizing Top 10 ranked references...',
      ],
      accent: discoverySource === 'facebook' ? 'blue' : discoverySource === 'instagram' ? 'pink' : 'indigo',
    });

    try {
      const found: Reference[] = [];
      const includeYoutube =
        discoverySource === 'youtube' || discoverySource === 'all';
      const includeInstagram =
        discoverySource === 'instagram' || discoverySource === 'all';
      const includeFacebook =
        discoverySource === 'facebook' || discoverySource === 'all';

      const calls: Array<Promise<void>> = [];

      if (includeYoutube) {
        calls.push(
          (async () => {
            const youtubeFormat =
              contentFormat === 'shorts' ? 'shorts' : contentFormat === 'videos' ? 'long' : 'all';
            const response = await apiFetch<{
              items: Array<Omit<Reference, 'platform'> & { description?: string; tags?: string[] }>;
            }>(
              `/workspace/trends/youtube?q=${encodeURIComponent(searchQuery)}&regionCode=${encodeURIComponent(country)}&period=30d&format=${youtubeFormat}`
            );
            found.push(
              ...(response.items || []).map((item) => ({
                ...item,
                caption: item.caption || item.description || '',
                platform: 'YouTube' as const,
              }))
            );
          })()
        );
      }

      if (includeInstagram) {
        calls.push(
          (async () => {
            const instagramFormat = contentFormat === 'shorts' ? 'reels' : 'all';
            const response = await apiFetch<{
              reels?: Array<{
                id: string;
                title: string;
                caption?: string;
                thumbnailUrl?: string;
                videoUrl?: string;
                topComments?: string[];
                trendScore?: number;
                viewCount?: number;
                likeCount?: number;
                commentCount?: number;
                ownerUsername?: string;
                permalink?: string;
              }>;
            }>(
              `/instagram/trends?q=${encodeURIComponent(searchQuery || 'finance')}&country=${encodeURIComponent(country)}&mode=top&format=${instagramFormat}`
            );
            found.push(
              ...(response.reels || []).map((item) => ({
                id: item.id,
                title: item.title,
                caption: item.caption,
                thumbnailUrl: item.thumbnailUrl,
                videoUrl: item.videoUrl,
                topComments: item.topComments,
                trendScore: item.trendScore,
                viewCount: item.viewCount,
                likeCount: item.likeCount,
                commentCount: item.commentCount,
                channelTitle: item.ownerUsername,
                url: item.permalink,
                platform: 'Instagram' as const,
              }))
            );
          })()
        );
      }

      if (includeFacebook) {
        calls.push(
          (async () => {
            const facebookFormat = contentFormat === 'all' ? 'all' : 'videos';
            const response = await apiFetch<{
              videos?: Array<{
                id: string;
                title: string;
                caption?: string;
                thumbnailUrl?: string;
                videoUrl?: string;
                trendScore?: number;
                viewCount?: number;
                likeCount?: number;
                commentCount?: number;
                shareCount?: number;
                ownerUsername?: string;
                permalink?: string;
              }>;
            }>(
              `/facebook/trends?q=${encodeURIComponent(searchQuery || 'finance')}&country=${encodeURIComponent(country)}&mode=top&format=${facebookFormat}`
            );
            found.push(
              ...(response.videos || []).map((item) => ({
                id: item.id,
                title: item.title,
                caption: item.caption,
                thumbnailUrl: item.thumbnailUrl,
                videoUrl: item.videoUrl,
                trendScore: item.trendScore,
                viewCount: item.viewCount,
                likeCount: item.likeCount,
                commentCount: item.commentCount,
                shareCount: item.shareCount,
                channelTitle: item.ownerUsername,
                url: item.permalink,
                platform: 'Facebook' as const,
              }))
            );
          })()
        );
      }

      const settled = await Promise.allSettled(calls);
      const sorted = found
        .sort((a, b) => (b.trendScore || 0) - (a.trendScore || 0))
        .slice(0, 10);
      setRefs(sorted);

      if (sorted.length) {
        setMessage(
          `Scouted ${sorted.length} top ${contentFormat === 'all' ? '' : contentFormat + ' '}references across ${discoverySource.toUpperCase()}.`
        );
      } else {
        const rejected = settled.find((s): s is PromiseRejectedResult => s.status === 'rejected');
        setMessage(
          rejected
            ? `No references loaded: ${(rejected.reason as Error)?.message || 'Provider error'}`
            : 'No references found for this filter. Try another niche or add a custom reference below.'
        );
      }
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setLoader(null);
    }
  };

  const generateScripts = async (
    action: 'Generate' | 'Shorten' | 'Expand' | 'Regenerate' = 'Generate'
  ) => {
    setErrorMsg('');
    setMessage('');
    setLoader({
      title: `${action === 'Generate' ? 'Generating' : action + 'ing'} unified Final Script`,
      stages: [
        'Reading Niche Brief, pillar & selected references...',
        'Crafting scroll-stopping hook & narrative flow...',
        'Polishing unified Final Script for YouTube, Instagram & Facebook...',
      ],
      accent: 'indigo',
    });

    try {
      const response = await apiFetch<{ script?: string }>('/automation/scripts', {
        method: 'POST',
        body: JSON.stringify({
          action,
          targetPlatform: 'unified',
          brief: {
            topic,
            title,
            script,
            targetCountry: country === 'WW' ? 'Worldwide' : `${selectedCountryObj.name} (${selectedCountryObj.code})`,
            audience: audience || nicheBrief?.persona || 'engaged viewers',
            voice: tone,
            language,
            duration: effectiveDuration,
            cta,
            instructions,
            nicheBrief,
            selectedPillar,
            personalization:
              scriptGenMode === 'personalized'
                ? {
                    mode: 'personalized',
                    perspective,
                    personalExperience,
                    coreTakeaway,
                    hookStyle,
                    ctaChoice,
                    commentKeyword: ctaChoice === 'Comment a keyword' ? commentKeyword : '',
                    adaptiveQuestion:
                      (nicheBrief?.category || topic || '').toLowerCase().includes('tech') ||
                      (topic || '').toLowerCase().includes('ai')
                        ? 'Have you personally tested this tool or technology?'
                        : (nicheBrief?.category || topic || '').toLowerCase().includes('fin')
                          ? 'Which financial misunderstanding do you want to correct?'
                          : 'What do beginners find most confusing about this topic?',
                    adaptiveAnswer,
                    feedback: scriptFeedback,
                  }
                : { mode: 'quick', feedback: scriptFeedback },
            refs: selectedRefs,
          },
        }),
      });

      if (response.script) setScript(response.script);
      setMessage(`Final Script ${action.toLowerCase()}d cleanly.`);
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setLoader(null);
    }
  };

  const draftPromptFromScript = async () => {
    if (!script.trim() && !topic.trim() && !title.trim()) {
      setErrorMsg('Write or paste your Final Script (or topic) first to draft a thumbnail prompt.');
      return;
    }
    setErrorMsg('');
    setMessage('');
    setLoader({
      title: 'Analyzing Final Script for thumbnail visuals',
      stages: [
        'Extracting key scenes, items, numbers & hooks from your script...',
        `Writing tailored ${canvasFormat} thumbnail prompt...`,
      ],
      accent: 'pink',
    });

    try {
      const response = await apiFetch<{
        prompt?: string;
        headline?: string;
        detectedNiche?: { id: string; styleName: string };
      }>('/automation/thumbnail', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'script_prompt',
          aspectRatio: canvasFormat,
          brief: {
            topic,
            title,
            script,
            targetCountry: country === 'WW' ? 'Worldwide' : `${selectedCountryObj.name} (${selectedCountryObj.code})`,
            audience,
            voice: tone,
            language,
            nicheBrief,
            refs: selectedRefs,
          },
        }),
      });

      if (response.detectedNiche) {
        setDetectedThumbNiche(response.detectedNiche);
      }
      if (response.prompt) {
        setCustomCoverPrompt(response.prompt);
      }
      if (!title.trim() && response.headline) {
        setTitle(response.headline);
      }
      setMessage('Drafted thumbnail prompt from your Final Script! Review/edit it or click Generate.');
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setLoader(null);
    }
  };

  const selectThumbPlatform = (plat: 'youtube' | 'instagram' | 'facebook') => {
    setActiveThumbPlatform(plat);
    if (plat === 'youtube') {
      setCanvasFormat(youtube.isShort ? '9:16' : '16:9');
    } else if (plat === 'instagram') {
      setCanvasFormat('9:16');
    } else {
      setCanvasFormat(facebookThumbFormat);
    }
    const existing = platformThumbs[plat];
    if (existing) setFinalThumbnailDataUrl(existing);
  };

  const syncFinalThumbnailFromArt = async (
    art: Art | ReelArt | undefined,
    format: '16:9' | '9:16' | '1:1',
    targetPlat: 'youtube' | 'instagram' | 'facebook' = activeThumbPlatform
  ) => {
    if (!art) return;
    let outUrl = art.image || '';
    try {
      if (format === '16:9') {
        const rendered = await renderYoutubeArt(art as Art);
        outUrl = rendered.jpeg;
      } else {
        const rendered = await renderReelArt(art as ReelArt);
        outUrl = rendered.jpeg;
      }
    } catch {
      outUrl = art.image || '';
    }
    if (outUrl) {
      setFinalThumbnailDataUrl(outUrl);
      setPlatformThumbs((prev) => ({ ...prev, [targetPlat]: outUrl }));
    }
  };

  const applyActiveCoverToAllPlatforms = () => {
    const active = platformThumbs[activeThumbPlatform] || finalThumbnailDataUrl;
    if (!active) {
      setErrorMsg('Generate or select a thumbnail first.');
      return;
    }
    setPlatformThumbs({ youtube: active, instagram: active, facebook: active });
    setMessage('Applied this thumbnail across YouTube Shorts/Video, Instagram Reels, and Facebook.');
  };

  const generateAllThreePlatformThumbnails = async () => {
    setErrorMsg('');
    setMessage('');
    const ytFmt: '9:16' | '16:9' = youtube.isShort ? '9:16' : '16:9';
    const fbFmt: '9:16' | '16:9' = facebookThumbFormat;
    const neededFormats = Array.from(new Set<'9:16' | '16:9'>([ytFmt, '9:16', fbFmt]));

    setLoader({
      title: 'Generating platform-specific covers for YouTube, Instagram Reels & Facebook',
      stages: [
        'Reading your Final Script visuals & formatting safe zones...',
        'Rendering native 9:16 (Profile-Grid Safe) & 16:9 artwork via Gemini...',
        'Applying typography per platform (YouTube Shorts, IG Reels, Facebook)...',
      ],
      accent: 'pink',
    });

    try {
      setThumbWarning('');
      const resultsByFormat: Partial<Record<'9:16' | '16:9', string>> = {};
      let imageWarning = '';
      const activeThumbUrls = getActiveCreatorThumbUrls();
      for (const fmt of neededFormats) {
        const res = await apiFetch<{
          suggestedPrompt?: string;
          detectedNiche?: { id: string; styleName: string };
          warning?: string;
          ideas?: Array<{
            i: number;
            headline: string;
            image: string;
            source: string;
            prompt: string;
            accent?: string;
            ratio?: AspectRatio;
          }>;
        }>('/automation/thumbnail', {
          method: 'POST',
          body: JSON.stringify({
            mode: customCoverPrompt.trim().length >= 3 ? 'custom' : 'concepts',
            thumbMode: thumbRefMode,
            prompt: customCoverPrompt.trim() || undefined,
            referenceImage: refImageDataUrl || undefined,
            referenceThumbUrls: activeThumbUrls,
            aspectRatio: fmt,
            brief: { topic, title, script, audience, voice: tone, language, nicheBrief, refs: selectedRefs },
          }),
        });

        const ideas = res.ideas || [];
        if (res.detectedNiche) setDetectedThumbNiche(res.detectedNiche);
        if (res.warning) imageWarning = res.warning;
        if (!ideas.length) continue;

        if (fmt === '16:9') {
          const composed = ideas.map((idea) => compose(idea));
          setCanvasArts(composed);
          setSelectedArtIdx(0);
          setFinalArtIdx(0);
          const rendered = await renderYoutubeArt(composed[0]).catch(() => null);
          resultsByFormat['16:9'] = rendered?.jpeg || composed[0].image || '';
        } else {
          const composed = ideas.map((idea) => composeReel(idea, undefined, '9:16'));
          setReelArts(composed);
          setSelectedReelIdx(0);
          setFinalReelIdx(0);
          const rendered = await renderReelArt(composed[0]).catch(() => null);
          resultsByFormat['9:16'] = rendered?.jpeg || composed[0].image || '';
        }
        if (!customCoverPrompt.trim() && res.suggestedPrompt) {
          setCustomCoverPrompt(res.suggestedPrompt);
        }
      }

      const nextThumbs = {
        youtube: resultsByFormat[ytFmt] || platformThumbs.youtube,
        instagram: resultsByFormat['9:16'] || platformThumbs.instagram,
        facebook: resultsByFormat[fbFmt] || platformThumbs.facebook,
      };
      setPlatformThumbs(nextThumbs);
      const preview = nextThumbs[activeThumbPlatform] || nextThumbs.youtube || nextThumbs.instagram || nextThumbs.facebook;
      if (preview) setFinalThumbnailDataUrl(preview);
      if (imageWarning) setThumbWarning(imageWarning);
      setMessage(
        imageWarning
          ? 'AI image quota unavailable right now — see warning below or use extracted video frame / creator ref base.'
          : 'Generated matched thumbnails for YouTube, Instagram Reels (grid-safe), and Facebook!'
      );
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setLoader(null);
    }
  };

  const generateThumbnails = async (
    mode: 'custom' | 'concepts',
    overrides?: {
      thumbMode?: 'keep_layout' | 'merge_refs' | 'custom_only' | 'script_default';
      focusKey?: string;
    }
  ) => {
    const activeThumbUrls = getActiveCreatorThumbUrls(overrides?.thumbMode, overrides?.focusKey);
    const activeThumbMode = overrides?.thumbMode || thumbRefMode;
    if (mode === 'custom' && customCoverPrompt.trim().length < 3 && !activeThumbUrls.length) {
      setErrorMsg('Enter a thumbnail prompt (at least 3 characters) or keep a reference video thumbnail.');
      return;
    }

    setErrorMsg('');
    setMessage('');
    setThumbWarning('');
    setLoader({
      title:
        mode === 'custom'
          ? 'Generating custom AI thumbnail'
          : 'Generating 3 AI thumbnail concepts',
      stages: [
        activeThumbUrls.length && refImageDataUrl
          ? 'Preserving creator layout & swapping your face/topic...'
          : activeThumbUrls.length
            ? 'Analyzing creator reference thumbnail layout & lighting...'
            : refImageDataUrl
              ? 'Analyzing your reference image + custom prompt...'
              : 'Crafting high-contrast visual composition prompt...',
        'Rendering AI background artwork via Gemini / FLUX...',
        `Preparing editable ${canvasFormat} thumbnail studio...`,
      ],
      accent: 'pink',
    });

    try {
      const response = await apiFetch<{
        suggestedPrompt?: string;
        detectedNiche?: { id: string; styleName: string };
        warning?: string;
        ideas?: Array<{
          i: number;
          headline: string;
          image: string;
          source: string;
          prompt: string;
          accent?: string;
          ratio?: AspectRatio;
        }>;
      }>('/automation/thumbnail', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          thumbMode: activeThumbMode,
          prompt: customCoverPrompt.trim() || undefined,
          referenceImage: refImageDataUrl || undefined,
          referenceThumbUrls: activeThumbUrls,
          aspectRatio: canvasFormat,
          brief: {
            topic,
            title,
            script,
            targetCountry: country === 'WW' ? 'Worldwide' : `${selectedCountryObj.name} (${selectedCountryObj.code})`,
            audience,
            voice: tone,
            language,
            nicheBrief,
            refs: selectedRefs,
          },
        }),
      });

      if (response.detectedNiche) {
        setDetectedThumbNiche(response.detectedNiche);
      }
      if (response.suggestedPrompt && (!customCoverPrompt.trim() || activeThumbUrls.length > 0)) {
        setCustomCoverPrompt(response.suggestedPrompt);
      }

      const ideas = response.ideas || [];
      if (!ideas.length) {
        setErrorMsg('No thumbnail concepts were returned. Please try another prompt.');
        return;
      }

      if (canvasFormat === '16:9') {
        const composed = ideas.map((idea) => compose(idea));
        if (mode === 'custom') {
          const nextArts = [composed[0], ...canvasArts.slice(0, 4)];
          setCanvasArts(nextArts);
          setSelectedArtIdx(0);
          setFinalArtIdx(0);
          await syncFinalThumbnailFromArt(composed[0], '16:9');
          setMessage('Custom 16:9 thumbnail generated and set as final thumbnail!');
        } else {
          setCanvasArts(composed);
          setSelectedArtIdx(0);
          setFinalArtIdx(0);
          await syncFinalThumbnailFromArt(composed[0], '16:9');
          setMessage(`Generated ${composed.length} 16:9 thumbnail concepts. Pick or edit any concept below.`);
        }
      } else {
        const composed = ideas.map((idea) => composeReel(idea, undefined, canvasFormat));
        if (mode === 'custom') {
          const nextReels = [composed[0], ...reelArts.slice(0, 4)];
          setReelArts(nextReels);
          setSelectedReelIdx(0);
          setFinalReelIdx(0);
          await syncFinalThumbnailFromArt(composed[0], canvasFormat);
          setMessage(`Custom ${canvasFormat} cover generated and set as final thumbnail!`);
        } else {
          setReelArts(composed);
          setSelectedReelIdx(0);
          setFinalReelIdx(0);
          await syncFinalThumbnailFromArt(composed[0], canvasFormat);
          setMessage(`Generated ${composed.length} ${canvasFormat} cover concepts. Pick or edit any concept below.`);
        }
      }

      if (response.warning) {
        setThumbWarning(response.warning);
        setMessage('AI image quota unavailable right now — use extracted video frame, reference base, or uploaded photo below.');
      }
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setLoader(null);
    }
  };

  const generateMetadata = async () => {
    setErrorMsg('');
    setMessage('');
    setLoader({
      title: 'Generating AI captions, titles & hashtags for all platforms',
      stages: [
        'Reading your Final Script & Niche Brief...',
        'Writing SEO titles, descriptions & tags...',
        'Populating platform caption fields...',
      ],
      accent: 'indigo',
    });

    try {
      const response = await apiFetch<{
        titles?: string[];
        youtubeTitle?: string;
        youtubeDescription?: string;
        youtubeTags?: string;
        instagramCaption?: string;
        instagramHashtags?: string;
        facebookTitle?: string;
        facebookDescription?: string;
        facebookHashtags?: string;
      }>('/automation/metadata', {
        method: 'POST',
        body: JSON.stringify({
          brief: {
            topic,
            title,
            script,
            targetCountry: country === 'WW' ? 'Worldwide' : `${selectedCountryObj.name} (${selectedCountryObj.code})`,
            youtubeScript: script,
            instagramScript: script,
            facebookScript: script,
            audience,
            voice: tone,
            language,
            duration: effectiveDuration,
            nicheBrief,
            selectedPillar,
            personalization:
              scriptGenMode === 'personalized'
                ? {
                    mode: 'personalized',
                    perspective,
                    personalExperience,
                    coreTakeaway,
                    hookStyle,
                    ctaChoice,
                    commentKeyword: ctaChoice === 'Comment a keyword' ? commentKeyword : '',
                    adaptiveQuestion:
                      (nicheBrief?.category || topic || '').toLowerCase().includes('tech') ||
                      (topic || '').toLowerCase().includes('ai')
                        ? 'Have you personally tested this tool or technology?'
                        : (nicheBrief?.category || topic || '').toLowerCase().includes('fin')
                          ? 'Which financial misunderstanding do you want to correct?'
                          : 'What do beginners find most confusing about this topic?',
                    adaptiveAnswer,
                    feedback: scriptFeedback,
                  }
                : { mode: 'quick', feedback: scriptFeedback },
            refs: selectedRefs,
          },
        }),
      });

      setTitleOptions(response.titles || []);
      setTitle(response.youtubeTitle || response.titles?.[0] || title || topic);
      setDescription(response.youtubeDescription || description);
      setTags(response.youtubeTags || tags);
      setCaption(response.instagramCaption || caption);
      setHashtags(response.instagramHashtags || hashtags);
      setFacebookHashtags(response.facebookHashtags || response.instagramHashtags || facebookHashtags);
      setFacebook((prev) => ({
        ...prev,
        title: response.facebookTitle || prev.title || response.titles?.[0] || title || topic,
        description: response.facebookDescription || prev.description || response.instagramCaption || '',
      }));
      setMessage('AI captions, titles, descriptions, tags & hashtags generated for YouTube, Instagram & Facebook!');
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setLoader(null);
    }
  };

  const saveDraft = async (announce = false) => {
    if (!topic.trim() && !title.trim() && !script.trim()) {
      if (announce) setMessage('Add a topic, title, or script before saving a draft.');
      return;
    }
    if (announce) {
      setLoader({
        title: 'Saving automation draft',
        stages: ['Serializing script, thumbnail & platform targets...'],
        accent: 'indigo',
      });
    }
    try {
      const response = await apiFetch<{ id: string }>('/automation/drafts', {
        method: 'POST',
        body: JSON.stringify({
          id: automationId || undefined,
          title: title || topic || 'Untitled video',
          topic,
          script,
          youtubeScript: script,
          instagramScript: script,
          facebookScript: script,
          selectedPillar,
          audience,
          tone,
          language,
          duration: effectiveDuration,
          customCoverPrompt,
          canvasFormat,
          caption,
          description,
          tags: tags.split(',').map((x) => x.trim()).filter(Boolean),
          hashtags: hashtags.split(/\s+/).filter(Boolean),
          facebookHashtags: facebookHashtags.split(/\s+/).filter(Boolean),
          videoUrl: videoUrl.trim() || undefined,
          thumbnail: platformThumbs.youtube || platformThumbs.instagram || platformThumbs.facebook || finalThumbnailDataUrl || undefined,
          thumbnails: platformThumbs,
          selectedRefs,
          targets: {
            ...(targets.youtube ? { youtube } : {}),
            ...(targets.instagram ? { instagram } : {}),
            ...(targets.facebook ? { facebook } : {}),
          },
        }),
      });
      setAutomationId(response.id);
      if (announce) setMessage('Draft saved! You can resume it anytime from Live Stats & History.');
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      if (announce) setLoader(null);
    }
  };

  const openDraft = async (id: string) => {
    setOpeningDraftId(id);
    setErrorMsg('');
    try {
      const draft = await apiFetch<{
        id: string;
        step?: number;
        title: string;
        topic?: string;
        script?: string;
        youtubeScript?: string;
        instagramScript?: string;
        facebookScript?: string;
        selectedPillar?: string;
        audience?: string;
        tone?: string;
        language?: string;
        duration?: string;
        customCoverPrompt?: string;
        canvasFormat?: '9:16' | '16:9' | '1:1';
        caption?: string;
        description?: string;
        tags?: string[];
        hashtags?: string[];
        facebookHashtags?: string[];
        videoUrl?: string;
        thumbnail?: string;
        thumbnails?: { youtube?: string; instagram?: string; facebook?: string };
        selectedRefs?: Reference[];
        targets?: Record<string, unknown>;
      }>('/automation/' + id + '?lite=1', { signal: AbortSignal.timeout(15000) });

      setAutomationId(draft.id);
      setTitle(draft.title || '');
      setTopic(draft.topic || '');
      setScript(draft.script || draft.youtubeScript || draft.instagramScript || draft.facebookScript || '');
      setSelectedPillar(draft.selectedPillar || '');
      setAudience(draft.audience || '');
      setTone(draft.tone || 'Clear and practical');
      setLanguage(draft.language || 'English');
      setDuration(draft.duration || '60 seconds');
      setCustomCoverPrompt(draft.customCoverPrompt || '');
      setCanvasFormat(draft.canvasFormat || '16:9');
      setCaption(draft.caption || '');
      setDescription(draft.description || '');
      setTags((draft.tags || []).join(', '));
      setHashtags((draft.hashtags || []).join(' '));
      setFacebookHashtags((draft.facebookHashtags || []).join(' '));
      setVideoUrl(draft.videoUrl || '');
      const fallbackThumb = draft.thumbnail || '';
      setFinalThumbnailDataUrl(fallbackThumb);
      setPlatformThumbs({
        youtube: draft.thumbnails?.youtube || fallbackThumb,
        instagram: draft.thumbnails?.instagram || fallbackThumb,
        facebook: draft.thumbnails?.facebook || fallbackThumb,
      });
      if (Array.isArray(draft.selectedRefs)) setSelectedRefs(draft.selectedRefs);
      if (draft.targets) {
        setTargets({
          youtube: Boolean(draft.targets.youtube),
          instagram: Boolean(draft.targets.instagram),
          facebook: Boolean(draft.targets.facebook),
        });
      }
      setStep(typeof draft.step === 'number' && draft.step < 5 ? draft.step : 1);
      setMessage('Draft loaded. Restoring media preview...');

      // Load heavy thumbnail media independently so draft opens immediately
      void apiFetch<{ thumbnail?: string; thumbnails?: { youtube?: string; instagram?: string; facebook?: string } }>(
        '/automation/' + id + '/media'
      )
        .then((media) => {
          const thumb = media.thumbnail || '';
          if (thumb || media.thumbnails) {
            setFinalThumbnailDataUrl(thumb);
            setPlatformThumbs({
              youtube: media.thumbnails?.youtube || thumb,
              instagram: media.thumbnails?.instagram || thumb,
              facebook: media.thumbnails?.facebook || thumb,
            });
          }
          setMessage('Draft loaded.');
        })
        .catch(() => {
          setMessage('Draft loaded (media preview unavailable).');
        });
    } catch (e) {
      const msg = (e as Error).message || '';
      setErrorMsg(
        msg.toLowerCase().includes('timed out') || msg.toLowerCase().includes('abort')
          ? 'Your draft could not be loaded in time. Your saved work is safe. Please try again.'
          : msg
      );
    } finally {
      setLoader(null);
    }
  };

  const resetAutomation = () => {
    setAutomationId('');
    setStep(0);
    setTitle('');
    setTopic('');
    setScript('');
    setSelectedRefs([]);
    setExcludedThumbRefIds([]);
    setFocusedThumbRefId('');
    setThumbRefMode('keep_layout');
    setVideoFrames([]);
    setThumbWarning('');
    setDetectedThumbNiche(null);
    setCustomCoverPrompt('');
    setRefImageDataUrl('');
    setRefImageName('');
    setCanvasArts([]);
    setReelArts([]);
    setFinalArtIdx(-1);
    setFinalReelIdx(-1);
    setFinalThumbnailDataUrl('');
    setPlatformThumbs({ youtube: '', instagram: '', facebook: '' });
    setCaption('');
    setDescription('');
    setTags('');
    setHashtags('');
    setFacebookHashtags('');
    setVideo('');
    setVideoUrl('');
    setVideoName('');
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    setVideoPreviewUrl('');
    setResults({});
    setMessage('Started a fresh automation workflow.');
    setErrorMsg('');
  };

  const handleVideoFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024 * 1024) {
      setErrorMsg('Video must be 2 GB or smaller.');
      return;
    }
    setErrorMsg('');
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    const localUrl = URL.createObjectURL(file);
    setVideoPreviewUrl(localUrl);
    setVideoName(`${file.name} (${(file.size / (1024 * 1024)).toFixed(1)} MB)`);
    setVideoFile(file);
    setVideo('');
    setVideoUrl('');
    e.target.value = '';
  };

  const clearSelectedVideo = () => {
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    setVideoPreviewUrl('');
    setVideo('');
    setVideoFile(null);
    setVideoUrl('');
    setVideoName('');
  };

  const clearFinalThumbnail = (platform?: 'youtube' | 'instagram' | 'facebook') => {
    if (platform) {
      setPlatformThumbs((prev) => ({ ...prev, [platform]: '' }));
      if (platform === activeThumbPlatform) {
        setFinalThumbnailDataUrl('');
        setFinalArtIdx(-1);
        setFinalReelIdx(-1);
      }
      setMessage(`Removed ${platform} thumbnail from this package.`);
      return;
    }
    setPlatformThumbs({ youtube: '', instagram: '', facebook: '' });
    setFinalThumbnailDataUrl('');
    setFinalArtIdx(-1);
    setFinalReelIdx(-1);
    setMessage('All thumbnails removed from this video package.');
  };

  const handleRefImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please choose a valid PNG, JPEG, or WebP image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('Reference image must be 10 MB or smaller.');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setRefImageDataUrl(dataUrl);
      setRefImageName(file.name);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const applyDataUriToCanvasBackground = async (dataUrl: string, label: string) => {
    if (!dataUrl) return;
    if (canvasFormat === '16:9') {
      const idx = canvasArts.length ? Math.max(selectedArtIdx, 0) : 0;
      const base = canvasArts.length
        ? canvasArts
        : [
            compose({
              i: 0,
              headline: title || topic || 'Your headline',
              image: dataUrl,
              source: label,
              prompt: customCoverPrompt,
            }),
          ];
      const next = base.map((art, i) =>
        i === idx
          ? { ...art, image: dataUrl, source: label }
          : art
      );
      setCanvasArts(next);
      setSelectedArtIdx(idx);
      setFinalArtIdx(idx);
      await syncFinalThumbnailFromArt(next[idx], '16:9');
    } else {
      const idx = reelArts.length ? Math.max(selectedReelIdx, 0) : 0;
      const base = reelArts.length
        ? reelArts
        : [
            composeReel(
              {
                i: 0,
                headline: title || topic || 'Your headline',
                image: dataUrl,
                source: label,
                prompt: customCoverPrompt,
              },
              undefined,
              canvasFormat
            ),
          ];
      const next = base.map((art, i) =>
        i === idx
          ? { ...art, image: dataUrl, source: label }
          : art
      );
      setReelArts(next);
      setSelectedReelIdx(idx);
      setFinalReelIdx(idx);
      await syncFinalThumbnailFromArt(next[idx], canvasFormat);
    }
    setThumbWarning('');
    setMessage(`Loaded "${label}" onto the ${canvasFormat} thumbnail canvas!`);
  };

  const applyRefImageToCanvasBackground = async () => {
    if (!refImageDataUrl) return;
    await applyDataUriToCanvasBackground(refImageDataUrl, refImageName || 'Reference Photo');
  };

  const loadCreatorThumbIntoCanvas = async (ref: Reference) => {
    const thumbUrl = resolveRefThumbnail(ref);
    if (!thumbUrl) return;
    setErrorMsg('');
    setLoader({
      title: 'Loading creator reference cover cleanly',
      stages: [`Formatting reference cover into crisp ${canvasFormat} backdrop...`],
      accent: 'pink',
    });
    try {
      const res = await apiFetch<{ image: string }>('/automation/proxy-image', {
        method: 'POST',
        body: JSON.stringify({ imageUrl: thumbUrl, aspectRatio: canvasFormat }),
      });
      await applyDataUriToCanvasBackground(res.image, `Creator Ref: ${ref.title.slice(0, 28)}`);
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setLoader(null);
    }
  };

  const extractFramesFromUploadedVideo = async () => {
    if (!video && !videoUrl.trim()) {
      setErrorMsg('Upload a video or paste a public video URL in Step 04 first.');
      return;
    }
    setErrorMsg('');
    setLoader({
      title: 'Extracting crisp frames from your video',
      stages: ['Capturing high-contrast keyframes with FFmpeg...'],
      accent: 'indigo',
    });
    try {
      const res = await apiFetch<{ frames: string[] }>('/automation/extract-frame', {
        method: 'POST',
        body: JSON.stringify({
          video: video || undefined,
          videoUrl: video ? undefined : videoUrl.trim(),
          aspectRatio: canvasFormat,
        }),
      });
      setVideoFrames(res.frames || []);
      if (res.frames?.[0]) {
        await applyDataUriToCanvasBackground(res.frames[0], 'Video Frame 1');
      }
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setLoader(null);
    }
  };

  const copyScriptText = async (key: string, text: string) => {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? '' : cur)), 1800);
    } catch {
      setErrorMsg('Clipboard copy is blocked in this browser context.');
    }
  };

  const publish = async (e: FormEvent) => {
    e.preventDefault();
    if (!targetValid) {
      setErrorMsg('Select at least one platform, a valid connected account, and provide required video/copy.');
      return;
    }

    const preflightWarnings: string[] = [];
    if (targets.youtube) {
      const selectedYt = accounts.find((a) => a.id === youtube.accountId);
      const warn = accountWarningText(selectedYt);
      if (warn) preflightWarnings.push(`YouTube: ${warn}`);
    }
    if (targets.facebook) {
      const selectedFb = accounts.find((a) => a.id === facebook.pageId);
      const warn = accountWarningText(selectedFb);
      if (warn) preflightWarnings.push(`Facebook: ${warn}`);
    }
    if (preflightWarnings.length) {
      setErrorMsg(`${preflightWarnings.join(' · ')} Connect the authorized channel/page in Connected Accounts first.`);
      return;
    }

    const scheduleValues = [
      targets.youtube ? youtube.scheduleAt : '',
      targets.instagram ? instagram.scheduleAt : '',
      targets.facebook && facebook.publishType === 'video' ? facebook.scheduleAt : '',
    ].filter(Boolean);
    for (const raw of scheduleValues) {
      const ts = new Date(raw).getTime();
      if (Number.isNaN(ts) || ts <= Date.now()) {
        setErrorMsg('Scheduled publish time must be a valid future date and time.');
        return;
      }
    }

    const activePlatforms = (['youtube', 'instagram', 'facebook'] as const).filter((k) => targets[k]);
    const isScheduled = Boolean(
      (targets.youtube && youtube.scheduleAt) ||
        (targets.instagram && instagram.scheduleAt) ||
        (targets.facebook && facebook.publishType === 'video' && facebook.scheduleAt)
    );

    setErrorMsg('');
    setMessage('');
    setLoader({
      title: isScheduled
        ? `Scheduling to ${activePlatforms.join(', ').toUpperCase()}`
        : `Publishing to ${activePlatforms.join(', ').toUpperCase()}`,
      stages: [
        'Preparing video stream & final thumbnail...',
        `Uploading & dispatching to ${activePlatforms.map((p) => p.toUpperCase()).join(' + ')}...`,
        'Waiting for platform confirmation & updating Live History...',
      ],
      accent: 'emerald',
    });

    const primaryFallbackThumb =
      platformThumbs.youtube ||
      platformThumbs.instagram ||
      platformThumbs.facebook ||
      finalThumbnailDataUrl ||
      undefined;

    const payload = {
      id: automationId || undefined,
      title: title || topic || 'Untitled video',
      description: description || script,
      caption: caption || script,
      tags: tags.split(',').map((x) => x.trim()).filter(Boolean),
      hashtags: hashtags.split(/\s+/).filter(Boolean),
      facebookHashtags: facebookHashtags.split(/\s+/).filter(Boolean),
      video: video || undefined,
      videoUrl: videoUrl.trim() || undefined,
      thumbnail: primaryFallbackThumb,
      thumbnails: {
        youtube: platformThumbs.youtube || primaryFallbackThumb,
        instagram: platformThumbs.instagram || primaryFallbackThumb,
        facebook: platformThumbs.facebook || primaryFallbackThumb,
      },
      targets: {
        ...(targets.youtube
          ? {
              youtube: {
                ...youtube,
                scheduleAt: youtube.scheduleAt ? new Date(youtube.scheduleAt).toISOString() : undefined,
                tags: tags.split(',').map((x) => x.trim()).filter(Boolean),
              },
            }
          : {}),
        ...(targets.instagram
          ? {
              instagram: {
                ...instagram,
                scheduleAt: instagram.scheduleAt ? new Date(instagram.scheduleAt).toISOString() : undefined,
              },
            }
          : {}),
        ...(targets.facebook
          ? {
              facebook: {
                ...facebook,
                scheduleAt:
                  facebook.publishType === 'video' && facebook.scheduleAt
                    ? new Date(facebook.scheduleAt).toISOString()
                    : undefined,
                title: facebook.title || title || topic,
                description: facebook.description || description || caption || script,
              },
            }
          : {}),
      },
    };

    try {
      let requestBody: BodyInit;
      if (videoFile) {
        const formData = new FormData();
        formData.append('payload', JSON.stringify(payload));
        formData.append('videoFile', videoFile);
        requestBody = formData;
      } else {
        requestBody = JSON.stringify(payload);
      }
      const response = await apiFetch<{ automationId?: string; status: string; results: typeof results }>(
        '/automation/' + (isScheduled ? 'schedule' : 'upload'),
        { method: 'POST', body: requestBody }
      );
      if (response.automationId) setAutomationId(response.automationId);
      setResults(response.results);
      setMessage(`Automation completed with status: ${response.status}.`);
      await load();
      setHistoryTab('history');
      setStep(5);
    } catch (err) {
      if (err instanceof ApiError && err.details && typeof err.details.results === 'object' && err.details.results) {
        setResults(err.details.results as Record<string, ResultValue>);
      }
      setErrorMsg((err as Error).message);
    } finally {
      setLoader(null);
    }
  };

  const goToStep = async (nextStep: number) => {
    if (nextStep === step) return;
    if (step === 2) {
      if (canvasFormat === '16:9' && finalArtIdx >= 0 && canvasArts[finalArtIdx]) {
        await syncFinalThumbnailFromArt(canvasArts[finalArtIdx], '16:9');
      } else if (canvasFormat !== '16:9' && finalReelIdx >= 0 && reelArts[finalReelIdx]) {
        await syncFinalThumbnailFromArt(reelArts[finalReelIdx], canvasFormat);
      }
    }
    setStep(nextStep);
  };

  const handleContinueFromStep3 = async () => {
    await goToStep(3);
  };

  const handleApproveScripts = () => {
    if (!script.trim()) {
      setErrorMsg('Write, paste, or generate a Final Script first before continuing.');
      return;
    }
    setErrorMsg('');
    setStep(2);
  };

  const editorArts = canvasArts.length
    ? canvasArts
    : [
        compose({
          i: 0,
          headline: title || topic || 'Your headline',
          image: '',
          source: 'Automation Center',
          prompt: '',
        }),
      ];

  const reelEditorArts = reelArts.length
    ? reelArts
    : [
        composeReel(
          {
            i: 0,
            headline: title || topic || 'Your headline',
            image: '',
            source: 'Automation Center',
            prompt: '',
          },
          undefined,
          canvasFormat === '1:1' ? '1:1' : '9:16'
        ),
      ];

  const instagramDraftEntries: DraftEntry[] = history
    .filter((h) => h.platform === 'INSTAGRAM' || Boolean(h.results?.instagram))
    .map((h) => ({
      id: h.id,
      title: h.title,
      updatedAt: h.updatedAt,
      status: h.status,
      result: h.results as DraftEntry['result'],
    }));

  const countWords = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Play className="h-6 w-6 text-indigo-600" />
            Automation Center
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Create once with your Niche Brief, then publish or schedule to YouTube, Instagram, and Facebook.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={resetAutomation}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            New Automation
          </button>
          <button
            type="button"
            onClick={() => void goToStep(5)}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border text-sm font-medium ${
              step === 5
                ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <History className="h-4 w-4" />
            History &amp; Live Stats
          </button>
        </div>
      </header>

      <nav className="grid grid-cols-2 md:grid-cols-5 gap-2">
        {stepLabels.slice(0, 5).map((label, index) => (
          <button
            key={label}
            type="button"
            onClick={() => void goToStep(index)}
            className={`p-3 rounded-lg border text-left text-sm transition-colors ${
              step === index
                ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 font-medium'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
            }`}
          >
            <span className="text-xs font-bold">0{index + 1}</span> {label}
          </button>
        ))}
      </nav>

      {loader && (
        <ScoutingLoader
          active={Boolean(loader)}
          title={loader.title}
          stages={loader.stages}
          accent={loader.accent || 'indigo'}
          sticky
        />
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} className="text-xs underline shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {message && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
          <span>{message}</span>
          <button type="button" onClick={() => setMessage('')} className="text-xs underline shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {/* STEP 01: Discover Top 10 */}
      {step === 0 && (
        <section className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl border-2 border-indigo-500/40 bg-indigo-50/40 dark:bg-indigo-950/20 text-left">
              <div className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">Option 1 · Recommended</div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">Create from a Trending Topic</div>
              <p className="text-xs text-slate-500 mt-0.5">Pick a trend below or search any topic.</p>
            </div>
            <button
              type="button"
              onClick={() => setStep(1)}
              className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-400 text-left transition-colors"
            >
              <div className="text-xs font-semibold text-slate-500">Option 2 · Fast</div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">Create from My Own Idea →</div>
              <p className="text-xs text-slate-500 mt-0.5">Skip trends and write/generate a script.</p>
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-400 text-left transition-colors"
            >
              <div className="text-xs font-semibold text-slate-500">Option 3 · Direct</div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">Upload Existing Video →</div>
              <p className="text-xs text-slate-500 mt-0.5">Already have a video? Jump straight to upload.</p>
            </button>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <div className="flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  className="input pl-9"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Search creators, #hashtags, topics, or paste a Facebook Page URL..."
                />
              </div>
              <select
                className="input w-64"
                value={discoverySource}
                onChange={(e) => setDiscoverySource(e.target.value as typeof discoverySource)}
              >
                <option value="all">YouTube + Instagram + Facebook</option>
                <option value="youtube">YouTube only</option>
                <option value="instagram">Instagram only</option>
                <option value="facebook">Facebook only</option>
              </select>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setCountryMenuOpen((o) => !o)}
                  className="input w-48 flex items-center justify-between gap-2 text-left"
                >
                  <span className="truncate">
                    {selectedCountryObj.flag} {selectedCountryObj.name}
                  </span>
                  <span className="text-xs text-slate-400">▾</span>
                </button>
                {countryMenuOpen && (
                  <div className="absolute z-30 mt-1 w-60 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-2 space-y-1.5">
                    <input
                      type="text"
                      className="input w-full text-xs py-1.5"
                      placeholder="Search country..."
                      value={countrySearch}
                      onChange={(e) => setCountrySearch(e.target.value)}
                      autoFocus
                    />
                    <div className="max-h-52 overflow-y-auto space-y-0.5">
                      {COUNTRIES.filter(
                        (c) =>
                          c.name.toLowerCase().includes(countrySearch.toLowerCase()) ||
                          c.code.toLowerCase().includes(countrySearch.toLowerCase())
                      ).map((c) => (
                        <button
                          key={c.code}
                          type="button"
                          onClick={() => handleSelectCountry(c.code)}
                          className={`w-full text-left px-2.5 py-1.5 rounded text-sm flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 ${
                            c.code === country ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 font-medium' : ''
                          }`}
                        >
                          <span>{c.flag}</span>
                          <span className="truncate">{c.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <select
                className="input w-32"
                value={contentFormat}
                onChange={(e) => setContentFormat(e.target.value as typeof contentFormat)}
              >
                <option value="all">All Formats</option>
                <option value="shorts">Shorts / Reels</option>
                <option value="videos">Videos</option>
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={() => void discover()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                {busy ? 'Scouting...' : 'Discover Top 10'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500">For You:</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (hasPreferences === false) {
                    setStep(typeof draft.step === 'number' && draft.step < 5 ? draft.step : 1);
                    return;
                  }
                  setTopic('');
                  void discoverPersonalized();
                }}
                className={`px-3 py-1 rounded-full text-xs border transition-colors ${
                  !topic
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                ✨ For You
              </button>
              {suggestedTopics.length > 0 ? (
                suggestedTopics.map((niche) => (
                  <button
                    key={niche}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setTopic(niche);
                      void discover(niche);
                    }}
                    className={`px-3 py-1 rounded-full text-xs border transition-colors ${
                      topic.toLowerCase() === niche.toLowerCase()
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    #{niche.replace(/\s+/g, '')}
                  </button>
                ))
              ) : hasPreferences === false ? (
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-xs text-amber-600 dark:text-amber-400 hover:underline text-left"
                >
                  Complete your Niche Brief in Step 02 (or search any topic above) for personalized recommendations.
                </button>
              ) : null}
            </div>
          </div>

          {/* Selected References Bar (1-3) */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Selected References ({selectedRefs.length}/3) <span className="text-xs font-normal text-slate-500">· Optional</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Pick up to 3 top-performing videos/reels to synthesize, or skip and generate directly from your Niche Brief &amp; topic.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
              >
                Continue to Script Studio
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {selectedRefs.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {selectedRefs.map((ref, idx) => (
                  <span
                    key={`${ref.platform}-${ref.id}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
                  >
                    <b>#{idx + 1} · {ref.platform}</b>
                    <span className="max-w-[180px] truncate">{ref.title}</span>
                    <button
                      type="button"
                      aria-label="Remove reference"
                      onClick={() => toggleReference(ref)}
                      className="hover:text-rose-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {busy && !refs.length && (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="h-56 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
              ))}
            </div>
          )}

          {refs.length > 0 && (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {refs.map((ref, index) => {
                const isSelected = selectedRefs.some(
                  (r) => r.id === ref.id && r.platform === ref.platform
                );
                return (
                  <VideoAnalyticsHoverCard
                    key={`${ref.platform}-${ref.id}`}
                    data={{
                      title: ref.title,
                      platform: ref.platform,
                      viewCount: ref.viewCount,
                      likeCount: ref.likeCount,
                      commentCount: ref.commentCount,
                      trendScore: ref.trendScore,
                    }}
                  >
                  <div
                    className={`rounded-xl border bg-white dark:bg-slate-900 overflow-hidden flex flex-col h-full transition-all ${
                      isSelected
                        ? 'border-indigo-600 ring-2 ring-indigo-500/20'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {ref.thumbnailUrl ? (
                      <img src={ref.thumbnailUrl} alt={ref.title} className="w-full h-36 object-cover" />
                    ) : (
                      <div className="w-full h-36 bg-gradient-to-br from-indigo-600 to-blue-700 flex items-center justify-center text-white text-xs font-semibold">
                        {ref.platform} #{index + 1}
                      </div>
                    )}
                    <div className="p-3.5 flex-1 flex flex-col gap-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-indigo-600">
                          #{index + 1} · {ref.platform}
                        </span>
                        <span className="text-slate-500">Trend {ref.trendScore || 0}/100</span>
                      </div>
                      <strong className="text-sm text-slate-900 dark:text-white line-clamp-2">
                        {ref.title}
                      </strong>
                      <p className="text-xs text-slate-500 truncate">
                        {ref.channelTitle || 'Creator'}
                        {ref.viewCount ? ` · ${ref.viewCount.toLocaleString()} views` : ''}
                        {ref.shareCount ? ` · ${ref.shareCount.toLocaleString()} shares` : ''}
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-2 mt-auto border-t border-slate-100 dark:border-slate-800">
                        {ref.url && (
                          <a
                            href={ref.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs text-indigo-600 hover:underline inline-flex items-center gap-0.5"
                          >
                            Watch <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        <div className="flex items-center gap-1.5 ml-auto">
                          <button
                            type="button"
                            onClick={() => toggleReference(ref)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                              isSelected
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            {isSelected ? '✓ Selected' : '+ Select'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!isSelected && selectedRefs.length < 3) toggleReference(ref);
                              setTopic(ref.title);
                              if (!title.trim()) setTitle(ref.title);
                              setStep(typeof draft.step === 'number' && draft.step < 5 ? draft.step : 1);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
                          >
                            Use Hook
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                  </VideoAnalyticsHoverCard>
                );
              })}
            </div>
          )}

          {!busy && !refs.length && (
            <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-sm text-slate-500">
              No references loaded yet. Search a topic, click a quick niche, or choose <strong>Discover Top 10</strong>.
            </div>
          )}

          {/* Custom Reference Form */}
          <form
            onSubmit={addCustomReference}
            className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Add Custom Video / Reel Reference (YouTube, Instagram, or Facebook)
            </h3>
            <div className="grid sm:grid-cols-3 gap-2">
              <input
                className="input"
                value={customRefTitle}
                onChange={(e) => setCustomRefTitle(e.target.value)}
                placeholder="Reference hook or topic"
              />
              <input
                className="input"
                value={customRefUrl}
                onChange={(e) => setCustomRefUrl(e.target.value)}
                placeholder="Reference URL (optional)"
              />
              <input
                className="input"
                value={customRefNotes}
                onChange={(e) => setCustomRefNotes(e.target.value)}
                placeholder="Notes on why it works"
              />
            </div>
            <button
              type="submit"
              disabled={selectedRefs.length >= 3 || (!customRefTitle.trim() && !customRefUrl.trim())}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" /> Add Reference ({selectedRefs.length}/3)
            </button>
          </form>
        </section>
      )}

      {/* STEP 02: Script Studio (with Niche Brief + One brief, three outputs) */}
      {step === 1 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-400">Generation Mode:</span>
              <span
                className={`px-2.5 py-0.5 rounded-full font-semibold ${
                  selectedRefs.length > 0
                    ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                }`}
              >
                {selectedRefs.length > 0
                  ? `Reference-Based Script (${selectedRefs.length} selected)`
                  : 'Generate from My Preferences'}
              </span>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900 text-xs">
              <button
                type="button"
                onClick={() => setScriptGenMode('quick')}
                className={`px-3 py-1 rounded-md font-medium ${scriptGenMode === 'quick' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}
              >
                Quick Generate
              </button>
              <button
                type="button"
                onClick={() => setScriptGenMode('personalized')}
                className={`px-3 py-1 rounded-md font-medium ${scriptGenMode === 'personalized' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}
              >
                Personalized Generate
              </button>
            </div>
          </div>

          {scriptGenMode === 'personalized' && (
            <div className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/30 dark:bg-indigo-950/20 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Personalize Your Script (Optional · 20–40s)
                </h3>
                <span className="text-xs text-slate-500">
                  {nicheBrief?.category || 'General'} · {language} · {tone}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-medium mb-1">1. Your Perspective</label>
                  <select className="input w-full text-xs" value={perspective} onChange={(e) => setPerspective(e.target.value)}>
                    <option>Explain it simply</option>
                    <option>I agree — here&apos;s why</option>
                    <option>Bust a common myth</option>
                    <option>Highlight an overlooked risk</option>
                    <option>Provide a practical solution</option>
                    <option>Share my personal opinion</option>
                    <option>Let AI suggest an angle</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">2. Real Experience (Optional)</label>
                  <input
                    className="input w-full text-xs"
                    placeholder="e.g. I tested this for a week and noticed..."
                    value={personalExperience}
                    onChange={(e) => setPersonalExperience(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">3. Core Takeaway</label>
                  <input
                    className="input w-full text-xs"
                    placeholder="What should viewers learn? (or leave blank for AI)"
                    value={coreTakeaway}
                    onChange={(e) => setCoreTakeaway(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">4. Hook Style</label>
                  <select className="input w-full text-xs" value={hookStyle} onChange={(e) => setHookStyle(e.target.value)}>
                    <option>Let AI decide</option>
                    <option>Relatable question</option>
                    <option>Surprising verified fact</option>
                    <option>Bold opinion</option>
                    <option>Common mistake</option>
                    <option>Personal story</option>
                    <option>Direct educational opening</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">5. Ending &amp; CTA</label>
                  <select className="input w-full text-xs" value={ctaChoice} onChange={(e) => setCtaChoice(e.target.value)}>
                    <option>Follow for more</option>
                    <option>Save this video</option>
                    <option>Share with friends</option>
                    <option>Comment a keyword</option>
                    <option>Visit link in bio</option>
                    <option>No CTA</option>
                  </select>
                  {ctaChoice === 'Comment a keyword' && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5 items-center">
                      <input
                        className="input text-xs flex-1"
                        placeholder="Keyword (e.g. PPT)"
                        value={commentKeyword}
                        onChange={(e) => setCommentKeyword(e.target.value)}
                      />
                      {dmRules.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setCommentKeyword(r.keywords[0] || '')}
                          className="px-2 py-1 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[11px]"
                        >
                          Use: {r.keywords[0]}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    6.{' '}
                    {(nicheBrief?.category || topic || '').toLowerCase().includes('tech') || (topic || '').toLowerCase().includes('ai')
                      ? 'Have you personally tested this tool or technology?'
                      : (nicheBrief?.category || topic || '').toLowerCase().includes('fin')
                        ? 'Which financial misunderstanding do you want to correct?'
                        : 'What do beginners find most confusing about this topic?'}
                  </label>
                  <input
                    className="input w-full text-xs"
                    placeholder="Optional insight..."
                    value={adaptiveAnswer}
                    onChange={(e) => setAdaptiveAnswer(e.target.value)}
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-slate-500">
                <span>Feedback on last script:</span>
                {['Sounds like me', 'Too formal', 'Too generic', 'Too promotional'].map((fb) => (
                  <button
                    key={fb}
                    type="button"
                    onClick={() => setScriptFeedback(scriptFeedback === fb ? '' : fb)}
                    className={`px-2 py-0.5 rounded-full border ${scriptFeedback === fb ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200 dark:border-slate-700'}`}
                  >
                    {fb}
                  </button>
                ))}
              </div>
            </div>
          )}
          {/* Niche Brief Integrated Panel */}
          <NicheBriefStudioPanel
            brief={nicheBrief}
            selectedPillar={selectedPillar}
            onSelectPillar={setSelectedPillar}
            onApplyToBrief={(b, pillarName) => {
              setAudience(b.persona);
              if (!topic.trim()) setTopic(pillarName || b.category);
              if (!instructions.trim()) setInstructions(`Address pain point: ${b.painPoint}. Positioning: ${b.positioningStatement}`);
              setMessage('Applied Niche Brief context to Script Studio!');
            }}
            onSaved={(saved) => {
              setNicheBrief(saved);
              setAudience((prev) => prev || saved.persona);
              setMessage(`Saved Niche Brief v${saved.version}!`);
            }}
          />

          <div className="grid lg:grid-cols-12 gap-5 items-start">
            {/* Left Column: Brief Inputs */}
            <div className="lg:col-span-5 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Script Brief
                </h2>
                {selectedPillar && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 inline-flex items-center gap-1">
                    <Layers className="h-3 w-3" /> {selectedPillar}
                  </span>
                )}
              </div>

              {selectedRefs.length > 0 && (
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-wrap gap-1.5 items-center text-xs">
                  <span className="font-medium text-slate-600 dark:text-slate-300">Using refs:</span>
                  {selectedRefs.map((ref) => (
                    <span
                      key={`${ref.platform}-${ref.id}`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                    >
                      {ref.platform}: {ref.title.slice(0, 26)}
                      <button type="button" onClick={() => toggleReference(ref)}>
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="space-y-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Topic / Core Idea
                  </label>
                  <input
                    className="input"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="What is the video about?"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Working Title
                  </label>
                  <input
                    className="input"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Working title"
                  />
                </div>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Target Audience
                    </label>
                    <input
                      className="input"
                      value={audience}
                      onChange={(e) => setAudience(e.target.value)}
                      placeholder="Who is watching?"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Language
                    </label>
                    <input
                      className="input"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      placeholder="Language"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Tone
                    </label>
                    <select className="input" value={tone} onChange={(e) => setTone(e.target.value)}>
                      <option>Clear and practical</option>
                      <option>Energetic</option>
                      <option>Documentary</option>
                      <option>Conversational</option>
                      <option>Storytelling &amp; Emotional</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Target Duration
                    </label>
                    <select
                      className="input"
                      value={duration}
                      onChange={(e) => setDuration(e.target.value)}
                    >
                      <option value="30 seconds">30 seconds</option>
                      <option value="60 seconds">60 seconds</option>
                      <option value="3 minutes">3 minutes</option>
                      <option value="8 minutes">8 minutes</option>
                      <option value="custom">Custom duration</option>
                    </select>
                  </div>
                </div>

                {duration === 'custom' && (
                  <input
                    className="input"
                    value={customDuration}
                    onChange={(e) => setCustomDuration(e.target.value)}
                    placeholder="Enter any duration, e.g. 2 minutes 30 seconds"
                    aria-label="Custom duration"
                  />
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Call to Action
                  </label>
                  <input
                    className="input"
                    value={cta}
                    onChange={(e) => setCta(e.target.value)}
                    placeholder="Call to action"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Extra Instructions / Angle
                  </label>
                  <input
                    className="input"
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    placeholder="Optional angle, props, or examples to include..."
                  />
                </div>
              </div>
            </div>

            {/* Right Column: Single Unified Final Script */}
            <div className="lg:col-span-7 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                    Final Script (All Platforms)
                  </h3>
                  <p className="text-xs text-slate-500">
                    One unified script for YouTube, Instagram, and Facebook — generate, paste, or refine below, then use it to create your matching thumbnail.
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>
                    {countWords(script)} words · ~{Math.ceil((countWords(script) / 145) * 60)}s
                  </span>
                  {script.trim() && (
                    <button
                      type="button"
                      onClick={() => void copyScriptText('final-script', script)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium text-slate-700 dark:text-slate-200"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {copiedKey === 'final-script' ? 'Copied ✓' : 'Copy Script'}
                    </button>
                  )}
                </div>
              </div>

              <textarea
                rows={13}
                className="input min-h-80 text-sm leading-relaxed"
                value={script}
                onChange={(e) => setScript(e.target.value)}
                placeholder="Write or paste your Final Script here, or click Generate Final Script..."
              />

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void generateScripts('Generate')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium disabled:opacity-50"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    {busy ? 'Generating...' : 'Generate Final Script'}
                  </button>
                  <button
                    type="button"
                    disabled={busy || !script.trim()}
                    onClick={() => void generateScripts('Shorten')}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                  >
                    Shorten
                  </button>
                  <button
                    type="button"
                    disabled={busy || !script.trim()}
                    onClick={() => void generateScripts('Expand')}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                  >
                    Expand
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void generateScripts('Regenerate')}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                  >
                    Regenerate
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleApproveScripts}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium"
                >
                  <Check className="h-4 w-4" />
                  Use Final Script &amp; Create Thumbnail
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* STEP 03: Unified Cover & Thumbnail Studio */}
      {step === 2 && (
        <UnifiedCoverStudio
          title={title}
          topic={topic}
          script={script}
          nicheName={nicheBrief?.category}
          finalThumbnailDataUrl={finalThumbnailDataUrl}
          setFinalThumbnailDataUrl={setFinalThumbnailDataUrl}
          platformThumbs={platformThumbs}
          setPlatformThumbs={setPlatformThumbs}
          onBack={() => setStep(1)}
          onSaveDraft={() => void saveDraft()}
          onContinue={() => void handleContinueFromStep3()}
          busy={busy}
        />
      )}

      {/* STEP 04: Video & AI Captions (with Video & Final Thumbnail Previews + Remove buttons) */}
      {step === 3 && (
        <section className="space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Video Upload, Final Thumbnail Preview &amp; AI Captions
            </h2>
            <p className="text-sm text-slate-500">
              Preview your selected video and final thumbnail (remove or swap either before publishing), then generate captions for YouTube, Instagram, and Facebook.
            </p>
          </div>

          <div className="grid lg:grid-cols-2 gap-5">
            {/* Left: Video Upload & Preview */}
            <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <VideoIcon className="h-4 w-4 text-indigo-600" />
                  Video Source &amp; Preview
                </h3>
                {hasVideo && (
                  <button
                    type="button"
                    onClick={clearSelectedVideo}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-medium hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove video
                  </button>
                )}
              </div>

              {!hasVideo ? (
                <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 hover:border-indigo-500 cursor-pointer text-center">
                  <Upload className="h-6 w-6 text-indigo-600" />
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    Choose a video up to 2 GB
                  </span>
                  <span className="text-xs text-slate-400">MP4, MOV, WebM</span>
                  <input className="sr-only" type="file" accept="video/*" onChange={handleVideoFileChange} />
                </label>
              ) : (
                <div className="space-y-2">
                  <video
                    controls
                    src={videoPreviewUrl || videoUrl}
                    className="w-full max-h-64 rounded-xl bg-black border border-slate-200 dark:border-slate-800"
                  />
                  <div className="text-xs text-slate-500 truncate">
                    {videoName ? `Selected file: ${videoName}` : `Public URL: ${videoUrl}`}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Or paste a public video URL (optional)
                </label>
                <input
                  className="input"
                  value={videoUrl}
                  onChange={(e) => {
                    setVideoUrl(e.target.value);
                    if (e.target.value) {
                      setVideoFile(null);
                      setVideo('');
                      setVideoName('');
                      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
                      setVideoPreviewUrl('');
                    }
                  }}
                  placeholder="https://res.cloudinary.com/.../video/upload/..."
                />
              </div>
            </div>

            {/* Right: Final Platform Thumbnail Previews (YouTube Shorts/Video, Instagram Reels, Facebook) */}
            <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <ImageIcon className="h-4 w-4 text-pink-600" />
                  Final Platform Thumbnail Previews
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void goToStep(2)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Open Thumbnail Studio
                  </button>
                  {(platformThumbs.youtube || platformThumbs.instagram || platformThumbs.facebook) && (
                    <button
                      type="button"
                      onClick={() => clearFinalThumbnail()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-medium hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove all
                    </button>
                  )}
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3 flex-1">
                {(
                  [
                    {
                      key: 'youtube' as const,
                      label: youtube.isShort ? 'YouTube Short' : 'YouTube Video',
                      sub: youtube.isShort ? '9:16 · Frame 1 Cover' : '16:9 · Custom Thumb',
                      badge: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
                    },
                    {
                      key: 'instagram' as const,
                      label: 'Instagram Reel',
                      sub: '9:16 · Profile Grid Safe',
                      badge: 'bg-pink-100 text-pink-700 dark:bg-pink-950/60 dark:text-pink-300',
                    },
                    {
                      key: 'facebook' as const,
                      label: 'Facebook',
                      sub: `${facebookThumbFormat} ${facebookThumbFormat === '9:16' ? 'Reel' : 'Video'}`,
                      badge: 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
                    },
                  ] as const
                ).map((item) => {
                  const thumb = platformThumbs[item.key];
                  return (
                    <div
                      key={item.key}
                      className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${item.badge}`}>
                          {item.label}
                        </span>
                        {thumb && (
                          <button
                            type="button"
                            onClick={() => clearFinalThumbnail(item.key)}
                            className="text-[11px] text-rose-600 hover:underline"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">{item.sub}</div>
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={`${item.label} thumbnail`}
                          className="w-full h-36 rounded-lg object-contain bg-black"
                        />
                      ) : (
                        <div className="flex-1 min-h-32 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center p-2 text-center gap-1.5">
                          <span className="text-[11px] text-slate-400">No cover set</span>
                          <button
                            type="button"
                            onClick={() => {
                              selectThumbPlatform(item.key);
                              void goToStep(2);
                            }}
                            className="text-[11px] font-medium text-indigo-600 hover:underline"
                          >
                            Create →
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* AI Captions & Metadata */}
          <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  AI Captions, Descriptions &amp; Hashtags
                </h3>
                <p className="text-xs text-slate-500">
                  Tailored metadata generated from your Final Script in Script Studio.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void generateMetadata()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {busy ? 'Generating...' : 'Generate Platform Metadata'}
              </button>
            </div>

            {titleOptions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-slate-500">Hook title suggestions:</span>
                {titleOptions.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setTitle(opt)}
                    className={`px-2.5 py-1 rounded-lg text-xs border ${
                      title === opt
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Primary Title (YouTube / Shared)
              </label>
              <input
                className="input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Video / Reel title"
              />
            </div>

            <div className="grid md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  YouTube Description
                </label>
                <textarea
                  rows={4}
                  className="input"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="YouTube description with chapters and links"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Instagram Reel Caption
                </label>
                <textarea
                  rows={4}
                  className="input"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Instagram Reel caption"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  YouTube Tags (comma separated)
                </label>
                <input
                  className="input"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  placeholder="ai tools, productivity, tutorial"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Instagram Hashtags
                </label>
                <input
                  className="input"
                  value={hashtags}
                  onChange={(e) => setHashtags(e.target.value)}
                  placeholder="#reels #creator #ai"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Facebook Title
                </label>
                <input
                  className="input"
                  value={facebook.title}
                  onChange={(e) => setFacebook({ ...facebook, title: e.target.value })}
                  placeholder="Facebook Page post/video title"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Facebook Hashtags
                </label>
                <input
                  className="input"
                  value={facebookHashtags}
                  onChange={(e) => setFacebookHashtags(e.target.value)}
                  placeholder="#marketing #facebookvideo"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Facebook Post / Video Description
                </label>
                <textarea
                  rows={3}
                  className="input"
                  value={facebook.description}
                  onChange={(e) => setFacebook({ ...facebook, description: e.target.value })}
                  placeholder="Facebook Page copy & discussion CTA"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setStep(4)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium"
              >
                Continue to Target &amp; Publish
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* STEP 05: Target & Publish (with YouTube, Instagram, Facebook buttons right here!) */}
      {step === 4 && (
        <form onSubmit={publish} className="space-y-5">
          <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Target Platforms &amp; Schedule / Publish
                </h2>
                <p className="text-xs text-slate-500">
                  Choose which platforms to publish or schedule this package to.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { key: 'youtube', label: 'YouTube', activeClass: 'bg-rose-600 text-white border-rose-600' },
                    { key: 'instagram', label: 'Instagram', activeClass: 'bg-pink-600 text-white border-pink-600' },
                    { key: 'facebook', label: 'Facebook', activeClass: 'bg-blue-600 text-white border-blue-600' },
                  ] as const
                ).map(({ key, label, activeClass }) => {
                  const active = targets[key];
                  const count = accountFor(key.toUpperCase() as Account['platform']).length;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setTargets({ ...targets, [key]: !active })}
                      className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium border transition-colors ${
                        active
                          ? activeClass
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      {active && <Check className="h-4 w-4" />}
                      <span>{label}</span>
                      <span
                        className={`text-[11px] px-1.5 py-0.2 rounded-full ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedCount === 0 && (
              <div className="p-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-sm text-slate-500">
                Select at least one platform button above (<strong>YouTube</strong>, <strong>Instagram</strong>, or <strong>Facebook</strong>) to configure publishing.
              </div>
            )}
          </div>

          {selectedCount > 0 && (
            <div className="grid md:grid-cols-3 gap-4">
              {targets.youtube && (
                <TargetCard
                  title="YouTube"
                  accounts={accountFor('YOUTUBE')}
                  value={youtube.accountId}
                  onAccount={(accountId) => setYoutube({ ...youtube, accountId })}
                >
                  <select
                    className="input"
                    value={youtube.privacyStatus}
                    onChange={(e) => setYoutube({ ...youtube, privacyStatus: e.target.value })}
                  >
                    <option value="private">Private</option>
                    <option value="unlisted">Unlisted</option>
                    <option value="public">Public</option>
                  </select>
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={youtube.isShort}
                      onChange={(e) => setYoutube({ ...youtube, isShort: e.target.checked })}
                    />
                    YouTube Short (9:16 · embeds cover as Frame 1)
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={youtube.madeForKids}
                      onChange={(e) => setYoutube({ ...youtube, madeForKids: e.target.checked })}
                    />
                    Made for kids
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={youtube.synthetic}
                      onChange={(e) => setYoutube({ ...youtube, synthetic: e.target.checked })}
                    />
                    Contains altered / synthetic media
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={youtube.notifySubscribers}
                      onChange={(e) => setYoutube({ ...youtube, notifySubscribers: e.target.checked })}
                    />
                    Notify subscribers
                  </label>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Schedule Time (optional)
                    </label>
                    <input
                      className="input"
                      type="datetime-local"
                      value={youtube.scheduleAt}
                      onChange={(e) =>
                        setYoutube({
                          ...youtube,
                          scheduleAt: e.target.value,
                          ...(e.target.value ? { privacyStatus: 'private' } : {}),
                        })
                      }
                    />
                    {youtube.scheduleAt && (
                      <p className="text-[11px] text-slate-500 mt-1">
                        YouTube requires scheduled uploads to stay <strong>Private</strong> until publish time.
                      </p>
                    )}
                  </div>
                </TargetCard>
              )}

              {targets.instagram && (
                <TargetCard
                  title="Instagram Reels"
                  accounts={accountFor('INSTAGRAM')}
                  value={instagram.accountId}
                  onAccount={(accountId) => setInstagram({ ...instagram, accountId })}
                >
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={instagram.shareToFeed}
                      onChange={(e) => setInstagram({ ...instagram, shareToFeed: e.target.checked })}
                    />
                    Share to main profile grid
                  </label>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Schedule Time (optional)
                    </label>
                    <input
                      className="input"
                      type="datetime-local"
                      value={instagram.scheduleAt}
                      onChange={(e) => setInstagram({ ...instagram, scheduleAt: e.target.value })}
                    />
                  </div>
                </TargetCard>
              )}

              {targets.facebook && (
                <TargetCard
                  title="Facebook Page"
                  accounts={accountFor('FACEBOOK')}
                  value={facebook.pageId}
                  onAccount={(pageId) => setFacebook({ ...facebook, pageId })}
                >
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFacebook({ ...facebook, publishType: 'video' })}
                      className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border ${
                        facebook.publishType === 'video'
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <Film className="h-3.5 w-3.5" /> Video Post
                    </button>
                    <button
                      type="button"
                      onClick={() => setFacebook({ ...facebook, publishType: 'post' })}
                      className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border ${
                        facebook.publishType === 'post'
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <Globe className="h-3.5 w-3.5" /> Text Post
                    </button>
                  </div>
                  <input
                    className="input"
                    placeholder="Facebook title"
                    value={facebook.title}
                    onChange={(e) => setFacebook({ ...facebook, title: e.target.value })}
                  />
                  <textarea
                    rows={3}
                    className="input"
                    placeholder={
                      facebook.publishType === 'post'
                        ? 'Facebook Page post text *'
                        : 'Facebook video description'
                    }
                    value={facebook.description}
                    onChange={(e) => setFacebook({ ...facebook, description: e.target.value })}
                  />
                  {facebook.publishType === 'video' && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Schedule Time (optional)
                      </label>
                      <input
                        className="input"
                        type="datetime-local"
                        value={facebook.scheduleAt}
                        onChange={(e) => setFacebook({ ...facebook, scheduleAt: e.target.value })}
                      />
                    </div>
                  )}
                </TargetCard>
              )}
            </div>
          )}

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
              <div>
                <strong>Video:</strong> {hasVideo ? videoName || videoUrl : needsVideo ? 'Missing (add in Step 04)' : 'Not needed for Facebook Text Post'}
              </div>
              <div>
                <strong>Platform Covers:</strong>{' '}
                YouTube ({youtube.isShort ? '9:16 Short Frame 1' : '16:9'}) {platformThumbs.youtube ? '✓' : '—'} ·{' '}
                Instagram ({platformThumbs.instagram ? '9:16 Safe ✓' : '—'}) ·{' '}
                Facebook ({platformThumbs.facebook ? `${facebookThumbFormat} ✓` : '—'})
              </div>
            </div>
            <button
              type="submit"
              disabled={!targetValid || busy}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium disabled:opacity-40"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {busy
                ? 'Publishing...'
                : [youtube.scheduleAt, instagram.scheduleAt, facebook.publishType === 'video' ? facebook.scheduleAt : ''].some(Boolean)
                  ? 'Schedule Selected Platforms'
                  : 'Publish to Selected Platforms'}
            </button>
          </div>
          {Object.keys(results).length > 0 && (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                Platform Publish Status
              </div>
              <ResultPanel results={results} />
            </div>
          )}
        </form>
      )}

      {/* STEP 06: Live Stats & History (Unified History + Facebook Posts/Comments + Instagram Live Stats) */}
      {step === 5 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setHistoryTab('history')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium border ${
                  historyTab === 'history'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                }`}
              >
                <History className="h-4 w-4" />
                Unified History &amp; Drafts
              </button>
              <button
                type="button"
                onClick={() => setHistoryTab('facebook')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium border ${
                  historyTab === 'facebook'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                }`}
              >
                <Globe className="h-4 w-4" />
                Facebook Posts &amp; Comments
              </button>
              <button
                type="button"
                onClick={() => setHistoryTab('instagram')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium border ${
                  historyTab === 'instagram'
                    ? 'bg-pink-600 text-white border-pink-600'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                }`}
              >
                <MessageSquare className="h-4 w-4" />
                Instagram Reels &amp; Comments
              </button>
            </div>

            {historyTab === 'history' && (
              <button
                type="button"
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                onClick={() => void loadHistory()}
                disabled={historyLoading}
              >
                {historyLoading ? 'Loading…' : 'Refresh'}
              </button>
            )}
          </div>

          {Object.keys(results).length > 0 && (
            <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20">
              <div className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                Latest Publish Results
              </div>
              <ResultPanel results={results} />
            </div>
          )}

          {historyTab === 'history' && (
            <>
              {historyLoading && (
                <ScoutingLoader
                  active={historyLoading}
                  compact
                  accent="indigo"
                  title="Loading unified automation history"
                  stages={['Fetching drafts, scheduled & published items across YouTube, Instagram & Facebook...']}
                />
              )}
              {!historyLoading &&
                history.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                  >
                    <div className="flex flex-wrap items-center gap-3">
                      <strong>{item.title}</strong>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 capitalize">
                        {item.status.toLowerCase()}
                      </span>
                      {item.source === 'automation' && item.status?.toUpperCase() === 'DRAFT' && (
                        <button
                          type="button"
                          disabled={openingDraftId === item.id}
                          className="ml-auto px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium disabled:opacity-50"
                          onClick={() => void openDraft(item.id).finally(() => setOpeningDraftId(null))}
                        >
                          {openingDraftId === item.id ? 'Opening...' : 'Continue editing'}
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Updated {new Date(item.updatedAt).toLocaleString()}
                    </p>
                    <ResultPanel results={item.results || {}} platform={item.platform} />
                  </div>
                ))}
              {!historyLoading && !history.length && (
                <p className="text-sm text-slate-500">
                  No unified automation history yet. Save a draft or publish content to see it here.
                </p>
              )}
            </>
          )}

          {historyTab === 'facebook' && (
            <FacebookEngagementSection accounts={accountFor('FACEBOOK')} tone={tone} />
          )}

          {historyTab === 'instagram' && (
            <div className="ig">
              <EngagementPanel
                accounts={accountFor('INSTAGRAM').map((a) => ({
                  id: a.id,
                  name: a.name,
                  handle: a.handle,
                }))}
                defaultAccountId={instagram.accountId}
                voice={tone}
                entries={instagramDraftEntries}
                onOpenDraft={(entry) => void openDraft(entry.id)}
              />
            </div>
          )}
        </section>
      )}

      <div className="flex flex-wrap justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
        <button
          type="button"
          disabled={busy}
          className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium disabled:opacity-50"
          onClick={() => void saveDraft(true)}
        >
          Save draft
        </button>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={step === 0}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium disabled:opacity-40"
            onClick={() => void goToStep(step - 1)}
          >
            <ChevronLeft className="inline h-4 w-4" /> Back
          </button>
          <button
            type="button"
            disabled={step === 5}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium disabled:opacity-40"
            onClick={() => {
              void saveDraft();
              void goToStep(step + 1);
            }}
          >
            Next <ChevronRight className="inline h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function TargetCard({
  title,
  accounts,
  value,
  onAccount,
  children,
}: {
  title: string;
  accounts: Account[];
  value: string;
  onAccount: (value: string) => void;
  children: import('react').ReactNode;
}) {
  const selected = accounts.find((a) => a.id === value);
  const warning = accountWarningText(selected);

  return (
    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
      <h3 className="font-semibold text-slate-900 dark:text-white">{title}</h3>
      <select className="input" value={value} onChange={(e) => onAccount(e.target.value)}>
        <option value="">Choose account</option>
        {accounts.map((account) => {
          const suffix =
            account.platform === 'YOUTUBE' && account.connectionType !== 'OAUTH_AUTHORIZED'
              ? ' (Public tracked — read-only)'
              : account.platform === 'FACEBOOK' && isFacebookPersonalProfile(account)
                ? ' (Personal profile — Page required)'
                : !isPublishableAccount(account)
                  ? ' (Reconnect required)'
                  : '';
          return (
            <option key={account.id} value={account.id}>
              {account.name}
              {suffix}
            </option>
          );
        })}
      </select>
      {accounts.length === 0 && (
        <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
          <span>No {title} channel connected yet.</span>
          <Link to="/dashboard/accounts" className="font-semibold underline shrink-0">
            Connect →
          </Link>
        </div>
      )}
      {warning && (
        <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 space-y-1">
          <p>{warning}</p>
          <Link to="/dashboard/accounts" className="inline-block font-semibold underline">
            Connect authorized {title} in Connected Accounts →
          </Link>
        </div>
      )}
      {children}
    </div>
  );
}

function ResultPanel({
  results,
  platform,
}: {
  results: Record<string, unknown>;
  platform?: string;
}) {
  const source = results && typeof results === 'object' && !Array.isArray(results) ? results : {};
  const entries =
    typeof source.url === 'string'
      ? ([[platform?.toLowerCase() || 'youtube', source]] as Array<[string, unknown]>)
      : Object.entries(source);
  return (
    <div className="flex flex-wrap justify-end gap-3 mt-3">
      {entries.map(([key, value]) => {
        const result =
          value && typeof value === 'object'
            ? (value as ResultValue)
            : { status: String(value ?? 'available') };
        const url = result.url || result.result?.url;
        if (result.status === 'failed') {
          return (
            <div
              key={key}
              className="p-3 rounded-lg text-sm border bg-rose-50 text-rose-700 border-rose-200"
            >
              <strong className="capitalize">{key}</strong>: {result.error || 'Publishing failed'}
            </div>
          );
        }
        return url ? (
          <div key={key} className="inline-flex flex-col items-end gap-0.5">
            <a
              className="text-sm font-medium text-indigo-600 hover:text-indigo-700 hover:underline capitalize"
              href={url}
              target="_blank"
              rel="noreferrer"
            >
              {key} ↗
            </a>
            {result.result?.thumbnailStatus && (
              <span
                className={`text-[11px] ${
                  result.result.thumbnailStatus.includes('✓') ||
                  result.result.thumbnailStatus === 'Applied'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                Thumbnail: {result.result.thumbnailStatus}
              </span>
            )}
          </div>
        ) : result.status === 'scheduled' ? (
          <span
            key={key}
            className="text-xs px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 capitalize"
          >
            {key}: Scheduled
          </span>
        ) : null;
      })}
    </div>
  );
}
