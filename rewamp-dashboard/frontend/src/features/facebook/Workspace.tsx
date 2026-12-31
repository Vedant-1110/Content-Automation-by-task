import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Film,
  Globe,
  Image as ImageIcon,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast, Toaster } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Discover, type FacebookVideoRef } from './Discover';

interface FacebookAccount {
  id: string;
  externalId: string;
  name: string;
  handle: string | null;
  avatarUrl: string | null;
  followerCount: number;
  lastSyncedAt: string | null;
}

interface FacebookPost {
  id: string;
  externalId: string;
  title: string;
  description: string | null;
  thumbnailUrl: string | null;
  publishedAt: string;
  likeCount: number;
  commentCount: number;
}

interface FacebookComment {
  id: string;
  author: string;
  text: string;
  createdAt: string;
  likeCount: number;
}

type ActiveTab = 'discover' | 'create' | 'publish' | 'comments';
type PublishMode = 'post' | 'video';

export function FacebookWorkspace() {
  const [accounts, setAccounts] = useState<FacebookAccount[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [loadingWorkspace, setLoadingWorkspace] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>('discover');
  const [selectedRefs, setSelectedRefs] = useState<FacebookVideoRef[]>([]);

  // Creative brief & Gemini output
  const [topic, setTopic] = useState('');
  const [audience, setAudience] = useState('');
  const [tone, setTone] = useState('Conversational & Value-Driven');
  const [objective, setObjective] = useState('Engagement');
  const [cta, setCta] = useState('Comment below or share this with your team');
  const [instructions, setInstructions] = useState('');

  const [hook, setHook] = useState('');
  const [body, setBody] = useState('');
  const [scriptCta, setScriptCta] = useState('');
  const [postCaption, setPostCaption] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [thumbnailPrompt, setThumbnailPrompt] = useState('');
  const [thumbnailHeadline, setThumbnailHeadline] = useState('');
  const [thumbnailDataUrl, setThumbnailDataUrl] = useState<string | null>(null);

  const [generatingScript, setGeneratingScript] = useState(false);
  const [generatingThumb, setGeneratingThumb] = useState(false);

  // Publishing
  const [publishMode, setPublishMode] = useState<PublishMode>('post');
  const [videoFileName, setVideoFileName] = useState('');
  const [videoFileSizeMb, setVideoFileSizeMb] = useState<number | null>(null);
  const [videoDataUrl, setVideoDataUrl] = useState('');
  const [videoTitle, setVideoTitle] = useState('');
  const [scheduleAt, setScheduleAt] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [polishingCopy, setPolishingCopy] = useState(false);

  // Posts & Comments
  const [posts, setPosts] = useState<FacebookPost[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [selectedPost, setSelectedPost] = useState<FacebookPost | null>(null);
  const [comments, setComments] = useState<FacebookComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [suggestingReplyId, setSuggestingReplyId] = useState<string | null>(null);
  const [sendingReplyId, setSendingReplyId] = useState<string | null>(null);
  const [newPostComment, setNewPostComment] = useState('');

  const loadWorkspace = useCallback(async () => {
    setLoadingWorkspace(true);
    try {
      const data = await apiFetch<{
        accounts: FacebookAccount[];
        preferences?: Record<string, unknown>;
      }>('/facebook/workspace');
      setAccounts(data.accounts);
      if (data.accounts.length > 0 && !selectedAccountId) {
        setSelectedAccountId(data.accounts[0].id);
      }
      if (data.preferences?.audienceDescription && !audience) {
        setAudience(String(data.preferences.audienceDescription));
      }
      if (data.preferences?.brandVoice) {
        setTone(String(data.preferences.brandVoice));
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoadingWorkspace(false);
    }
  }, [audience, selectedAccountId]);

  const loadPosts = useCallback(async (accountId: string) => {
    if (!accountId) return;
    setLoadingPosts(true);
    try {
      const data = await apiFetch<{ posts: FacebookPost[] }>(
        `/facebook/posts?accountId=${encodeURIComponent(accountId)}`
      );
      setPosts(data.posts);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoadingPosts(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    if (selectedAccountId) {
      void loadPosts(selectedAccountId);
    }
  }, [selectedAccountId, loadPosts]);

  const handleGenerateScript = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) {
      toast.error('Please enter a topic first.');
      return;
    }
    setGeneratingScript(true);
    try {
      const res = await apiFetch<{
        hook: string;
        body: string;
        cta: string;
        postCaption: string;
        hashtags: string[];
        thumbnailPrompt: string;
        thumbnailHeadline: string;
      }>('/facebook/generate-script', {
        method: 'POST',
        body: JSON.stringify({
          topic: topic.trim(),
          audience: audience.trim() || undefined,
          tone: tone.trim() || undefined,
          objective: objective.trim() || undefined,
          cta: cta.trim() || undefined,
          instructions: instructions.trim() || undefined,
          refs: selectedRefs.length
            ? selectedRefs.map((r) => ({
                title: r.title,
                caption: r.caption,
                ownerUsername: r.ownerUsername,
                permalink: r.permalink,
                viewCount: r.viewCount,
                likeCount: r.likeCount,
                commentCount: r.commentCount,
                shareCount: r.shareCount,
                trendScore: r.trendScore,
              }))
            : undefined,
        }),
      });
      setHook(res.hook);
      setBody(res.body);
      setScriptCta(res.cta);
      setPostCaption(res.postCaption);
      setHashtags(res.hashtags.join(' '));
      setThumbnailPrompt(res.thumbnailPrompt);
      setThumbnailHeadline(res.thumbnailHeadline);
      if (!videoTitle) setVideoTitle(topic.trim());
      toast.success('Script & Facebook post copy generated with Gemini!');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setGeneratingScript(false);
    }
  };

  const handleGenerateThumbnail = async () => {
    const promptToUse = thumbnailPrompt.trim() || `High-contrast 16:9 social media thumbnail for ${topic.trim()}`;
    if (promptToUse.length < 3) {
      toast.error('Enter a topic or thumbnail prompt first.');
      return;
    }
    setGeneratingThumb(true);
    try {
      const res = await apiFetch<{ imageDataUrl: string }>('/facebook/generate-thumbnail', {
        method: 'POST',
        body: JSON.stringify({ prompt: promptToUse }),
      });
      setThumbnailDataUrl(res.imageDataUrl);
      toast.success('Thumbnail generated with Cloudflare AI FLUX!');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setGeneratingThumb(false);
    }
  };

  const handleDownloadThumbnail = () => {
    if (!thumbnailDataUrl) return;
    const link = document.createElement('a');
    link.href = thumbnailDataUrl;
    link.download = `facebook-thumbnail-${Date.now()}.jpg`;
    link.click();
  };

  const handlePolishCopy = async () => {
    if (!topic.trim() && !postCaption.trim()) {
      toast.error('Enter a topic or draft caption first.');
      return;
    }
    setPolishingCopy(true);
    try {
      const res = await apiFetch<{ postText: string; hashtags: string[] }>('/facebook/generate-copy', {
        method: 'POST',
        body: JSON.stringify({
          topic: topic.trim() || postCaption.trim(),
          tone,
          objective,
          instructions: postCaption.trim() ? `Refine this draft: ${postCaption}` : instructions,
        }),
      });
      setPostCaption(res.postText);
      setHashtags(res.hashtags.join(' '));
      toast.success('Post copy generated with Gemini!');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setPolishingCopy(false);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccountId) {
      toast.error('Connect or select a Facebook Page first.');
      return;
    }
    const fullMessage = [postCaption.trim(), hashtags.trim()].filter(Boolean).join('\n\n');
    setPublishing(true);
    try {
      if (publishMode === 'post') {
        if (!fullMessage) {
          toast.error('Post message cannot be empty.');
          setPublishing(false);
          return;
        }
        const res = await apiFetch<{ postId: string }>('/facebook/publish-post', {
          method: 'POST',
          body: JSON.stringify({ accountId: selectedAccountId, message: fullMessage }),
        });
        toast.success(`Published post to Facebook Page! (ID: ${res.postId})`);
      } else {
        if (!videoDataUrl) {
          toast.error('Please select a video file to upload.');
          setPublishing(false);
          return;
        }
        const scheduledPublishTime = scheduleAt
          ? Math.floor(new Date(scheduleAt).getTime() / 1000)
          : undefined;
        const res = await apiFetch<{ id: string; scheduled: boolean }>('/facebook/publish-video', {
          method: 'POST',
          body: JSON.stringify({
            accountId: selectedAccountId,
            videoDataUrl,
            title: videoTitle.trim() || undefined,
            description: fullMessage || undefined,
            scheduledPublishTime,
          }),
        });
        toast.success(
          res.scheduled
            ? `Video scheduled on Facebook Page! (ID: ${res.id})`
            : `Video published to Facebook Page! (ID: ${res.id})`
        );
      }
      await loadPosts(selectedAccountId);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setPublishing(false);
    }
  };

  const handleSyncPosts = async () => {
    if (!selectedAccountId) return;
    setSyncing(true);
    try {
      const res = await apiFetch<{ syncResult: { postsSynced: number; commentsSynced: number } }>(
        '/facebook/sync',
        {
          method: 'POST',
          body: JSON.stringify({ accountId: selectedAccountId }),
        }
      );
      toast.success(
        `Synced ${res.syncResult.postsSynced} posts and ${res.syncResult.commentsSynced} comments.`
      );
      await loadPosts(selectedAccountId);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSyncing(false);
    }
  };

  const handleSelectPost = async (post: FacebookPost) => {
    setSelectedPost(post);
    if (!selectedAccountId) return;
    setLoadingComments(true);
    try {
      const data = await apiFetch<{ comments: FacebookComment[] }>(
        `/facebook/comments?accountId=${encodeURIComponent(selectedAccountId)}&objectId=${encodeURIComponent(post.externalId)}`
      );
      setComments(data.comments);
    } catch (err) {
      toast.error((err as Error).message);
      setComments([]);
    } finally {
      setLoadingComments(false);
    }
  };

  const handleSuggestReply = async (comment: FacebookComment) => {
    setSuggestingReplyId(comment.id);
    try {
      const res = await apiFetch<{ reply: string }>('/facebook/suggest-reply', {
        method: 'POST',
        body: JSON.stringify({
          commentText: comment.text,
          author: comment.author,
          postTitle: selectedPost?.title,
          tone,
        }),
      });
      setReplyDrafts((prev) => ({ ...prev, [comment.id]: res.reply }));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSuggestingReplyId(null);
    }
  };

  const handleSendReply = async (commentId: string) => {
    const message = (replyDrafts[commentId] || '').trim();
    if (!message || !selectedAccountId) return;
    setSendingReplyId(commentId);
    try {
      await apiFetch('/facebook/reply-comment', {
        method: 'POST',
        body: JSON.stringify({
          accountId: selectedAccountId,
          commentId,
          message,
        }),
      });
      toast.success('Reply posted on Facebook!');
      setReplyDrafts((prev) => ({ ...prev, [commentId]: '' }));
      if (selectedPost) await handleSelectPost(selectedPost);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSendingReplyId(null);
    }
  };

  const handlePostTopComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccountId || !selectedPost || !newPostComment.trim()) return;
    try {
      await apiFetch('/facebook/post-comment', {
        method: 'POST',
        body: JSON.stringify({
          accountId: selectedAccountId,
          objectId: selectedPost.externalId,
          message: newPostComment.trim(),
        }),
      });
      toast.success('Comment posted on Facebook!');
      setNewPostComment('');
      await handleSelectPost(selectedPost);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <Toaster position="top-right" richColors />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Globe className="h-6 w-6 text-blue-600" />
            Facebook Automation
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Generate scripts &amp; post copy with Gemini, thumbnails with Cloudflare AI FLUX, publish to Facebook Pages, and reply to comments.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {accounts.length > 0 ? (
            <select
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({acc.followerCount.toLocaleString()} followers)
                </option>
              ))}
            </select>
          ) : (
            !loadingWorkspace && (
              <Link
                to="/dashboard/accounts"
                className="px-3.5 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
              >
                Connect Facebook Page
              </Link>
            )
          )}
        </div>
      </div>

      {/* Step / Tab switcher */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('discover')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
            activeTab === 'discover'
              ? 'bg-blue-600 text-white'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50'
          }`}
        >
          <Search className="h-4 w-4" />
          1. Discover Top 10
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('create')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
            activeTab === 'create'
              ? 'bg-blue-600 text-white'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50'
          }`}
        >
          <Sparkles className="h-4 w-4" />
          2. Script &amp; Thumbnail (Gemini + FLUX)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('publish')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
            activeTab === 'publish'
              ? 'bg-blue-600 text-white'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50'
          }`}
        >
          <Send className="h-4 w-4" />
          3. Publish Post / Video
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('comments')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
            activeTab === 'comments'
              ? 'bg-blue-600 text-white'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50'
          }`}
        >
          <MessageSquare className="h-4 w-4" />
          4. Posts &amp; Comment Replies
        </button>
      </div>

      {activeTab === 'discover' && (
        <Discover
          selected={selectedRefs}
          onSelectChange={setSelectedRefs}
          onProceed={() => {
            if (!topic.trim() && selectedRefs.length > 0) {
              setTopic(selectedRefs[0].title);
            }
            setActiveTab('create');
          }}
        />
      )}

      {activeTab === 'create' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Brief & Script Generation */}
          <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Wand2 className="h-4 w-4 text-blue-600" />
              Content Brief (Gemini API)
            </h2>
            {selectedRefs.length > 0 && (
              <div className="p-3 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/30 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-medium text-blue-700 dark:text-blue-300">
                  <span>Using {selectedRefs.length} Top Facebook reference{selectedRefs.length > 1 ? 's' : ''}</span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('discover')}
                    className="underline hover:no-underline"
                  >
                    Change
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedRefs.map((ref, idx) => (
                    <span
                      key={ref.id}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-blue-200 dark:border-blue-800"
                    >
                      <b>#{idx + 1}</b>
                      <span className="max-w-[180px] truncate">{ref.title}</span>
                      <button
                        type="button"
                        aria-label="Remove reference"
                        onClick={() =>
                          setSelectedRefs((prev) => prev.filter((item) => item.id !== ref.id))
                        }
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
            <form onSubmit={handleGenerateScript} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Topic / Idea *
                </label>
                <input
                  type="text"
                  required
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="e.g. 5 AI habits that save 10 hours a week"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Target Audience
                  </label>
                  <input
                    type="text"
                    value={audience}
                    onChange={(e) => setAudience(e.target.value)}
                    placeholder="Founders, creators, marketers"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tone / Voice
                  </label>
                  <input
                    type="text"
                    value={tone}
                    onChange={(e) => setTone(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Objective
                  </label>
                  <input
                    type="text"
                    value={objective}
                    onChange={(e) => setObjective(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Call to Action
                  </label>
                  <input
                    type="text"
                    value={cta}
                    onChange={(e) => setCta(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Extra Instructions (optional)
                </label>
                <textarea
                  rows={2}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="Key points to cover, angle, or offer..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <button
                type="submit"
                disabled={generatingScript}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" />
                {generatingScript ? 'Generating Script with Gemini...' : 'Generate Script & Post Copy'}
              </button>
            </form>

            {(hook || body || scriptCta) && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-blue-600 mb-1">HOOK</label>
                  <textarea
                    rows={2}
                    value={hook}
                    onChange={(e) => setHook(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">MAIN SCRIPT</label>
                  <textarea
                    rows={4}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-emerald-600 mb-1">CTA</label>
                  <textarea
                    rows={2}
                    value={scriptCta}
                    onChange={(e) => setScriptCta(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Thumbnail Generator (Cloudflare AI FLUX) */}
          <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <ImageIcon className="h-4 w-4 text-blue-600" />
              Thumbnail Studio (Cloudflare AI FLUX)
            </h2>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Thumbnail Headline (reference)
              </label>
              <input
                type="text"
                value={thumbnailHeadline}
                onChange={(e) => setThumbnailHeadline(e.target.value)}
                placeholder="Short 3-6 word headline"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Image Prompt (sent to Cloudflare FLUX.1 schnell)
              </label>
              <textarea
                rows={3}
                value={thumbnailPrompt}
                onChange={(e) => setThumbnailPrompt(e.target.value)}
                placeholder="Describe the visual scene for your Facebook thumbnail..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleGenerateThumbnail}
                disabled={generatingThumb}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white disabled:opacity-50"
              >
                <ImageIcon className="h-4 w-4" />
                {generatingThumb ? 'Generating via Cloudflare FLUX...' : 'Generate Thumbnail'}
              </button>
              {thumbnailDataUrl && (
                <button
                  type="button"
                  onClick={handleDownloadThumbnail}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Download className="h-4 w-4" />
                  Download
                </button>
              )}
            </div>

            <div className="aspect-video rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 flex items-center justify-center overflow-hidden">
              {thumbnailDataUrl ? (
                <img
                  src={thumbnailDataUrl}
                  alt="Generated Facebook Thumbnail"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="text-center p-6 text-xs text-slate-400">
                  Generated 16:9 Cloudflare FLUX thumbnail will appear here.
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setActiveTab('publish')}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <CheckCircle2 className="h-4 w-4" />
                Proceed to Publish
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'publish' && (
        <div className="max-w-3xl p-4 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPublishMode('post')}
                className={`px-3.5 py-1.5 text-sm font-medium rounded-lg ${
                  publishMode === 'post'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                Text Post
              </button>
              <button
                type="button"
                onClick={() => setPublishMode('video')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-medium rounded-lg ${
                  publishMode === 'video'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Film className="h-4 w-4" />
                Video Post
              </button>
            </div>

            <button
              type="button"
              onClick={handlePolishCopy}
              disabled={polishingCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {polishingCopy ? 'Generating...' : 'Generate / Polish Copy (Gemini)'}
            </button>
          </div>

          <form onSubmit={handlePublish} className="space-y-4">
            {publishMode === 'video' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Upload Video File * (MP4, MOV, WebM · max 70 MB)
                  </label>
                  {!videoDataUrl ? (
                    <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 hover:border-blue-500 cursor-pointer transition-colors">
                      <Upload className="h-6 w-6 text-blue-600" />
                      <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                        Click to choose a video file from your computer
                      </span>
                      <span className="text-xs text-slate-400">
                        MP4, MOV, or WebM up to 70 MB
                      </span>
                      <input
                        type="file"
                        accept="video/mp4,video/quicktime,video/webm,video/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          if (file.size > 70 * 1024 * 1024) {
                            toast.error('Video must be 70 MB or smaller.');
                            return;
                          }
                          const reader = new FileReader();
                          reader.onload = () => {
                            if (typeof reader.result === 'string') {
                              setVideoDataUrl(reader.result);
                              setVideoFileName(file.name);
                              setVideoFileSizeMb(Number((file.size / (1024 * 1024)).toFixed(1)));
                            }
                          };
                          reader.readAsDataURL(file);
                        }}
                      />
                    </label>
                  ) : (
                    <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                          {videoFileName} {videoFileSizeMb !== null ? `(${videoFileSizeMb} MB)` : ''}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setVideoDataUrl('');
                            setVideoFileName('');
                            setVideoFileSizeMb(null);
                          }}
                          className="p-1 rounded-md text-slate-400 hover:text-rose-500 hover:bg-slate-200/60 dark:hover:bg-slate-700"
                          title="Remove video"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <video
                        src={videoDataUrl}
                        controls
                        className="w-full max-h-56 rounded-lg bg-black"
                      />
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Video Title
                    </label>
                    <input
                      type="text"
                      value={videoTitle}
                      onChange={(e) => setVideoTitle(e.target.value)}
                      placeholder="Video title"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Schedule Time (optional)
                    </label>
                    <input
                      type="datetime-local"
                      value={scheduleAt}
                      onChange={(e) => setScheduleAt(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {publishMode === 'post' ? 'Facebook Post Text *' : 'Video Description'}
              </label>
              <textarea
                rows={6}
                value={postCaption}
                onChange={(e) => setPostCaption(e.target.value)}
                placeholder="Write or generate your Facebook Page post..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Hashtags (editable)
              </label>
              <input
                type="text"
                value={hashtags}
                onChange={(e) => setHashtags(e.target.value)}
                placeholder="#marketing #automation #content"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={publishing || !selectedAccountId}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              {publishing
                ? 'Publishing...'
                : publishMode === 'post'
                  ? 'Publish Post to Facebook Page'
                  : scheduleAt
                    ? 'Schedule Video on Facebook Page'
                    : 'Publish Video to Facebook Page'}
            </button>
          </form>
        </div>
      )}

      {activeTab === 'comments' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* Posts list */}
          <div className="lg:col-span-2 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Recent Page Posts ({posts.length})
              </h2>
              <button
                type="button"
                onClick={handleSyncPosts}
                disabled={syncing || !selectedAccountId}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                Sync
              </button>
            </div>

            {loadingPosts ? (
              <div className="text-xs text-slate-400 py-8 text-center">Loading posts...</div>
            ) : posts.length === 0 ? (
              <div className="text-xs text-slate-400 py-8 text-center">
                No posts synced yet. Click Sync or publish a post.
              </div>
            ) : (
              <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                {posts.map((post) => (
                  <button
                    key={post.id}
                    type="button"
                    onClick={() => handleSelectPost(post)}
                    className={`w-full text-left p-3 rounded-xl border transition-colors ${
                      selectedPost?.id === post.id
                        ? 'border-blue-500 bg-blue-50/60 dark:bg-blue-950/20'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="text-sm font-medium text-slate-900 dark:text-white line-clamp-2">
                      {post.title || post.description || 'Facebook Post'}
                    </div>
                    <div className="mt-1.5 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                      <span>{post.likeCount} likes</span>
                      <span>{post.commentCount} comments</span>
                      <span>{new Date(post.publishedAt).toLocaleDateString()}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Comments & Replies */}
          <div className="lg:col-span-3 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            {!selectedPost ? (
              <div className="text-sm text-slate-400 py-16 text-center">
                Select a Facebook post on the left to view comments and reply.
              </div>
            ) : (
              <>
                <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {selectedPost.title || 'Selected Post'}
                  </div>
                  {selectedPost.description && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                      {selectedPost.description}
                    </p>
                  )}
                </div>

                <form onSubmit={handlePostTopComment} className="flex gap-2">
                  <input
                    type="text"
                    value={newPostComment}
                    onChange={(e) => setNewPostComment(e.target.value)}
                    placeholder="Add a comment as your Facebook Page..."
                    className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
                  >
                    Comment
                  </button>
                </form>

                {loadingComments ? (
                  <div className="text-xs text-slate-400 py-8 text-center">Loading comments...</div>
                ) : comments.length === 0 ? (
                  <div className="text-xs text-slate-400 py-8 text-center">
                    No comments found on this post yet.
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                    {comments.map((comment) => (
                      <div
                        key={comment.id}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {comment.author}
                          </span>
                          <span className="text-slate-400">
                            {new Date(comment.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-sm text-slate-700 dark:text-slate-300">{comment.text}</p>

                        <div className="flex items-center gap-2 pt-1">
                          <input
                            type="text"
                            value={replyDrafts[comment.id] || ''}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({ ...prev, [comment.id]: e.target.value }))
                            }
                            placeholder="Write a reply..."
                            className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleSuggestReply(comment)}
                            disabled={suggestingReplyId === comment.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 disabled:opacity-50"
                          >
                            <Sparkles className="h-3 w-3" />
                            {suggestingReplyId === comment.id ? 'Thinking...' : 'AI Reply'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSendReply(comment.id)}
                            disabled={
                              sendingReplyId === comment.id || !(replyDrafts[comment.id] || '').trim()
                            }
                            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
                          >
                            {sendingReplyId === comment.id ? 'Sending...' : 'Reply'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
