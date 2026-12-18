import { useCallback, useEffect, useState } from 'react';
import { Globe, RefreshCw, Sparkles } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { ScoutingLoader } from '../../components/ui/ScoutingLoader';
import type { Account } from './types';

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

export function FacebookEngagementSection({
  accounts,
  tone,
}: {
  accounts: Account[];
  tone: string;
}) {
  const [selectedAccountId, setSelectedAccountId] = useState(accounts[0]?.id || '');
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
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!selectedAccountId && accounts[0]?.id) {
      setSelectedAccountId(accounts[0].id);
    }
  }, [accounts, selectedAccountId]);

  const loadPosts = useCallback(async (accountId: string) => {
    if (!accountId) return;
    setLoadingPosts(true);
    setError('');
    try {
      const data = await apiFetch<{ posts: FacebookPost[] }>(
        `/facebook/posts?accountId=${encodeURIComponent(accountId)}`
      );
      setPosts(data.posts || []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoadingPosts(false);
    }
  }, []);

  useEffect(() => {
    if (selectedAccountId) {
      void loadPosts(selectedAccountId);
    }
  }, [selectedAccountId, loadPosts]);

  const handleSync = async () => {
    if (!selectedAccountId) return;
    setSyncing(true);
    setError('');
    setStatusMessage('');
    try {
      const res = await apiFetch<{ syncResult: { postsSynced: number; commentsSynced: number } }>(
        '/facebook/sync',
        {
          method: 'POST',
          body: JSON.stringify({ accountId: selectedAccountId }),
        }
      );
      setStatusMessage(
        `Synced ${res.syncResult.postsSynced} Facebook posts and ${res.syncResult.commentsSynced} comments.`
      );
      await loadPosts(selectedAccountId);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSyncing(false);
    }
  };

  const handleSelectPost = async (post: FacebookPost) => {
    setSelectedPost(post);
    if (!selectedAccountId) return;
    setLoadingComments(true);
    setError('');
    try {
      const data = await apiFetch<{ comments: FacebookComment[] }>(
        `/facebook/comments?accountId=${encodeURIComponent(selectedAccountId)}&objectId=${encodeURIComponent(post.externalId)}`
      );
      setComments(data.comments || []);
    } catch (err) {
      setError((err as Error).message);
      setComments([]);
    } finally {
      setLoadingComments(false);
    }
  };

  const handleSuggestReply = async (comment: FacebookComment) => {
    setSuggestingReplyId(comment.id);
    setError('');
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
      setError((err as Error).message);
    } finally {
      setSuggestingReplyId(null);
    }
  };

  const handleSendReply = async (commentId: string) => {
    const message = (replyDrafts[commentId] || '').trim();
    if (!message || !selectedAccountId) return;
    setSendingReplyId(commentId);
    setError('');
    try {
      await apiFetch('/facebook/reply-comment', {
        method: 'POST',
        body: JSON.stringify({ accountId: selectedAccountId, commentId, message }),
      });
      setStatusMessage('Reply posted to Facebook!');
      setReplyDrafts((prev) => ({ ...prev, [commentId]: '' }));
      if (selectedPost) await handleSelectPost(selectedPost);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSendingReplyId(null);
    }
  };

  const handlePostTopComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccountId || !selectedPost || !newPostComment.trim()) return;
    setError('');
    try {
      await apiFetch('/facebook/post-comment', {
        method: 'POST',
        body: JSON.stringify({
          accountId: selectedAccountId,
          objectId: selectedPost.externalId,
          message: newPostComment.trim(),
        }),
      });
      setStatusMessage('Comment posted on Facebook!');
      setNewPostComment('');
      await handleSelectPost(selectedPost);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  if (!accounts.length) {
    return (
      <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-sm text-slate-500">
        Connect a Facebook Page in Connected Accounts to sync Page posts and reply to comments here.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Globe className="h-5 w-5 text-blue-600" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Facebook Page Posts &amp; Comment Replies
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="input w-56"
            value={selectedAccountId}
            onChange={(e) => {
              setSelectedAccountId(e.target.value);
              setSelectedPost(null);
              setComments([]);
            }}
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} ({acc.followerCount.toLocaleString()} followers)
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void handleSync()}
            disabled={syncing || !selectedAccountId}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync Posts & Comments'}
          </button>
        </div>
      </div>

      {syncing && (
        <ScoutingLoader
          active={syncing}
          accent="blue"
          compact
          title="Syncing Facebook Page posts & comments"
          stages={['Fetching recent Page posts...', 'Pulling latest viewer comments...']}
        />
      )}
      {statusMessage && (
        <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300">
          {statusMessage}
        </div>
      )}
      {error && (
        <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <div className="lg:col-span-2 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            Recent Page Posts ({posts.length})
          </div>
          {loadingPosts ? (
            <ScoutingLoader active compact accent="blue" title="Loading posts" stages={['Fetching synced Facebook posts...']} />
          ) : posts.length === 0 ? (
            <div className="text-xs text-slate-400 py-8 text-center">
              No posts synced yet. Click Sync Posts &amp; Comments or publish from Automation Center.
            </div>
          ) : (
            <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1">
              {posts.map((post) => (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => void handleSelectPost(post)}
                  className={`w-full text-left p-3 rounded-xl border transition-colors ${
                    selectedPost?.id === post.id
                      ? 'border-blue-500 bg-blue-50/60 dark:bg-blue-950/20'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="text-sm font-medium text-slate-900 dark:text-white line-clamp-2">
                    {post.title || post.description || 'Facebook Post'}
                  </div>
                  <div className="mt-1.5 flex items-center gap-3 text-xs text-slate-500">
                    <span>{post.likeCount} likes</span>
                    <span>{post.commentCount} comments</span>
                    <span>{new Date(post.publishedAt).toLocaleDateString()}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          {!selectedPost ? (
            <div className="text-sm text-slate-400 py-14 text-center">
              Select a Facebook post on the left to view comments and send AI-assisted replies.
            </div>
          ) : (
            <>
              <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {selectedPost.title || 'Selected Post'}
                </div>
                {selectedPost.description && (
                  <p className="text-xs text-slate-500 mt-1 line-clamp-2">{selectedPost.description}</p>
                )}
              </div>

              <form onSubmit={handlePostTopComment} className="flex gap-2">
                <input
                  type="text"
                  value={newPostComment}
                  onChange={(e) => setNewPostComment(e.target.value)}
                  placeholder="Add a comment as your Facebook Page..."
                  className="input flex-1"
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white shrink-0"
                >
                  Comment
                </button>
              </form>

              {loadingComments ? (
                <ScoutingLoader active compact accent="blue" title="Loading comments" stages={['Reading Facebook Graph comments...']} />
              ) : comments.length === 0 ? (
                <div className="text-xs text-slate-400 py-8 text-center">
                  No comments found on this post yet.
                </div>
              ) : (
                <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                  {comments.map((comment) => (
                    <div
                      key={comment.id}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-900 dark:text-white">{comment.author}</span>
                        <span className="text-slate-400">{new Date(comment.createdAt).toLocaleString()}</span>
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
                          className="input flex-1"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSuggestReply(comment)}
                          disabled={suggestingReplyId === comment.id}
                          className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium rounded-lg border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 disabled:opacity-50"
                        >
                          <Sparkles className="h-3 w-3" />
                          {suggestingReplyId === comment.id ? 'Thinking...' : 'AI Reply'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSendReply(comment.id)}
                          disabled={sendingReplyId === comment.id || !(replyDrafts[comment.id] || '').trim()}
                          className="px-3 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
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
    </div>
  );
}
