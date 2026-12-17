import { useCallback, useEffect, useState } from 'react';
import {
  Eye,
  Heart,
  MessageSquare,
  Send,
  RefreshCw,
  ExternalLink,
  Sparkles,
  CalendarClock,
  Trash2,
  Bookmark,
  Share2,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import type { IgAccount } from './Editor';

export type LiveMediaItem = {
  id: string;
  caption: string;
  mediaType: string;
  mediaProductType?: string;
  mediaUrl?: string;
  thumbnailUrl?: string;
  permalink: string;
  timestamp: string;
  likeCount: number;
  commentsCount: number;
  viewCount: number;
  reach?: number;
  saved?: number;
  shares?: number;
};

export type MediaComment = {
  id: string;
  text: string;
  timestamp: string;
  username: string;
  likeCount: number;
  replies: Array<{
    id: string;
    text: string;
    timestamp: string;
    username: string;
    likeCount: number;
  }>;
};

export type ScheduledJob = {
  id: string;
  cloudinaryUrl: string;
  caption?: string;
  scheduledAt: string;
  status: 'SCHEDULED' | 'PUBLISHING' | 'PUBLISHED' | 'FAILED';
  permalink?: string;
  facebookUrl?: string;
  error?: string;
};

export type DraftEntry = {
  id: string;
  title: string;
  updatedAt: string;
  status: string;
  result?: {
    url?: string;
    coverStatus?: string;
    facebook?: { ok: boolean; url?: string; error?: string } | null;
    facebookUrl?: string | null;
  };
};

const n = (v = 0) => Intl.NumberFormat('en', { notation: 'compact' }).format(v);

export function EngagementPanel({
  accounts,
  defaultAccountId,
  suggestedFirstComment,
  voice,
  entries,
  onOpenDraft,
}: {
  accounts: IgAccount[];
  defaultAccountId: string;
  suggestedFirstComment?: string;
  voice?: string;
  entries: DraftEntry[];
  onOpenDraft: (entry: DraftEntry) => void;
}) {
  const [accountId, setAccountId] = useState(defaultAccountId || accounts[0]?.id || '');
  const [media, setMedia] = useState<LiveMediaItem[]>([]);
  const [isLive, setIsLive] = useState(false);
  const [note, setNote] = useState('');
  const [loadingMedia, setLoadingMedia] = useState(false);

  const [activeMedia, setActiveMedia] = useState<LiveMediaItem | null>(null);
  const [comments, setComments] = useState<MediaComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);

  const [newComment, setNewComment] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [aiSuggestions, setAiSuggestions] = useState<Record<string, string[]>>({});
  const [replyingId, setReplyingId] = useState<string | null>(null);

  const [scheduledJobs, setScheduledJobs] = useState<ScheduledJob[]>([]);

  useEffect(() => {
    if (!accountId && (defaultAccountId || accounts[0]?.id)) {
      setAccountId(defaultAccountId || accounts[0]?.id || '');
    }
  }, [defaultAccountId, accounts, accountId]);

  const loadMedia = useCallback(async () => {
    setLoadingMedia(true);
    setNote('');
    try {
      const qs = accountId ? `?accountId=${encodeURIComponent(accountId)}` : '';
      const res = await apiFetch<{
        ok: boolean;
        isLive: boolean;
        note?: string;
        media: LiveMediaItem[];
      }>('/instagram/media' + qs);
      setMedia(res.media || []);
      setIsLive(Boolean(res.isLive));
      setNote(res.note || '');
      if (res.media?.length && !activeMedia) {
        setActiveMedia(res.media[0]);
      }
    } catch (err) {
      setNote((err as Error).message);
    } finally {
      setLoadingMedia(false);
    }
  }, [accountId, activeMedia]);

  const loadScheduled = useCallback(async () => {
    try {
      const res = await apiFetch<{ jobs: ScheduledJob[] }>('/instagram/scheduled-reels');
      setScheduledJobs(res.jobs || []);
    } catch {
      // ignore
    }
  }, []);

  const loadComments = useCallback(
    async (mediaId: string) => {
      setLoadingComments(true);
      try {
        const qs = accountId ? `?accountId=${encodeURIComponent(accountId)}` : '';
        const res = await apiFetch<{ comments: MediaComment[] }>(
          `/instagram/media/${encodeURIComponent(mediaId)}/comments${qs}`,
        );
        setComments(res.comments || []);
      } catch (err) {
        setComments([]);
        toast.error((err as Error).message);
      } finally {
        setLoadingComments(false);
      }
    },
    [accountId],
  );

  useEffect(() => {
    void loadMedia();
    void loadScheduled();
  }, [loadMedia, loadScheduled]);

  useEffect(() => {
    if (activeMedia?.id) {
      void loadComments(activeMedia.id);
    }
  }, [activeMedia?.id, loadComments]);

  async function handlePostComment(e: React.FormEvent) {
    e.preventDefault();
    if (!activeMedia || !newComment.trim()) return;
    setPostingComment(true);
    try {
      await apiFetch(`/instagram/media/${encodeURIComponent(activeMedia.id)}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          message: newComment.trim(),
          accountId: accountId || undefined,
        }),
      });
      toast.success('Comment posted to Instagram!');
      setNewComment('');
      await loadComments(activeMedia.id);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setPostingComment(false);
    }
  }

  async function handleReply(commentId: string) {
    const text = replyDrafts[commentId]?.trim();
    if (!text || !activeMedia) return;
    setReplyingId(commentId);
    try {
      await apiFetch(`/instagram/comments/${encodeURIComponent(commentId)}/replies`, {
        method: 'POST',
        body: JSON.stringify({
          message: text,
          accountId: accountId || undefined,
        }),
      });
      toast.success('Reply sent!');
      setReplyDrafts((prev) => ({ ...prev, [commentId]: '' }));
      await loadComments(activeMedia.id);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setReplyingId(null);
    }
  }

  async function handleSuggestReply(c: MediaComment) {
    if (!activeMedia) return;
    try {
      const res = await apiFetch<{ replies: string[] }>('/instagram/creative', {
        method: 'POST',
        body: JSON.stringify({
          action: 'suggest_reply',
          brief: {
            reelCaption: activeMedia.caption,
            viewerComment: c.text,
            viewerName: c.username,
            voice: voice || 'Friendly & Engaging',
          },
        }),
      });
      setAiSuggestions((prev) => ({ ...prev, [c.id]: res.replies || [] }));
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function cancelJob(id: string) {
    try {
      await apiFetch(`/instagram/scheduled-reels/${id}`, { method: 'DELETE' });
      toast.success('Scheduled Reel cancelled');
      await loadScheduled();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  return (
    <div className="stack">
      {/* Live Reels, Views, Likes & Comments */}
      <section>
        <div className="row">
          <div>
            <h2>Published Reels &amp; Videos · Live Stats &amp; Comments</h2>
            <p>
              View likes, comments, views/plays on your uploaded Reels &amp;
              posts and publish comments or replies right here.
            </p>
          </div>
          <select
            aria-label="Instagram account"
            value={accountId}
            onChange={(e) => {
              setAccountId(e.target.value);
              setActiveMedia(null);
            }}
          >
            <option value="">Default / Workspace account</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} {a.handle ? `(${a.handle})` : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={loadingMedia}
            onClick={() => void loadMedia()}
          >
            <RefreshCw className={loadingMedia ? 'animate-spin' : ''} />
            Refresh stats
          </button>
        </div>

        {note && <p>{note}</p>}

        {!media.length ? (
          <p>
            {loadingMedia
              ? 'Loading Instagram Reels & posts…'
              : 'No published Instagram Reels/posts found yet. Connect an Instagram Business account or upload a Reel in Step 5.'}
          </p>
        ) : (
          <div className="split">
            {/* Left: Reels/Posts list with Views, Likes, Comments */}
            <div className="stack">
              {media.map((m) => {
                const selected = activeMedia?.id === m.id;
                return (
                  <section
                    key={m.id}
                    className={'video ' + (selected ? 'picked' : '')}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setActiveMedia(m)}
                  >
                    <div className="row" style={{ alignItems: 'flex-start' }}>
                      {m.thumbnailUrl ? (
                        <img
                          src={m.thumbnailUrl}
                          alt=""
                          style={{
                            width: 72,
                            height: 96,
                            objectFit: 'cover',
                            borderRadius: 10,
                            flexShrink: 0,
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: 72,
                            height: 96,
                            borderRadius: 10,
                            background: 'linear-gradient(135deg,#f58529,#dd2a7b)',
                            flexShrink: 0,
                          }}
                        />
                      )}
                      <div className="stack" style={{ flex: 1, gap: 6 }}>
                        <div className="row">
                          <span className="pill">
                            {m.mediaProductType || m.mediaType}
                          </span>
                          <small>
                            {new Date(m.timestamp).toLocaleDateString()}
                          </small>
                          <a
                            href={m.permalink}
                            target="_blank"
                            rel="noreferrer"
                            className="ml-auto"
                            onClick={(e) => e.stopPropagation()}
                          >
                            View <ExternalLink />
                          </a>
                        </div>
                        <p className="line-clamp-2">
                          {m.caption || 'No caption'}
                        </p>
                        <div className="row">
                          <span className="inline-flex items-center gap-1">
                            <Eye /> {n(m.viewCount)} views
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Heart /> {n(m.likeCount)} likes
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MessageSquare /> {n(m.commentsCount)} comments
                          </span>
                          {m.saved !== undefined && (
                            <span className="inline-flex items-center gap-1">
                              <Bookmark /> {n(m.saved)}
                            </span>
                          )}
                          {m.shares !== undefined && (
                            <span className="inline-flex items-center gap-1">
                              <Share2 /> {n(m.shares)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>

            {/* Right: Active Reel + Post Comment + Reply to Comments */}
            {activeMedia && (
              <section>
                <div className="row">
                  <h3>Comments &amp; Engagement</h3>
                  <span className="pill">
                    {isLive ? 'Live Instagram API' : 'Cached'}
                  </span>
                  <a
                    href={activeMedia.permalink}
                    target="_blank"
                    rel="noreferrer"
                    className="ml-auto"
                  >
                    Open on Instagram <ExternalLink />
                  </a>
                </div>

                {activeMedia.mediaUrl && activeMedia.mediaType === 'VIDEO' ? (
                  <video
                    controls
                    src={activeMedia.mediaUrl}
                    poster={activeMedia.thumbnailUrl}
                    className="w-full max-h-72 rounded-lg"
                  />
                ) : activeMedia.thumbnailUrl ? (
                  <img
                    src={activeMedia.thumbnailUrl}
                    alt=""
                    className="w-full max-h-72 object-cover rounded-lg"
                  />
                ) : null}

                <div className="row">
                  <span className="pill">
                    <Eye /> {activeMedia.viewCount.toLocaleString()} views
                  </span>
                  <span className="pill">
                    <Heart /> {activeMedia.likeCount.toLocaleString()} likes
                  </span>
                  <span className="pill">
                    <MessageSquare /> {activeMedia.commentsCount.toLocaleString()} comments
                  </span>
                </div>

                <form onSubmit={handlePostComment} className="stack">
                  <div className="row">
                    <b>Give a comment on this Reel/Video</b>
                    {suggestedFirstComment && (
                      <button
                        type="button"
                        className="ml-auto"
                        onClick={() => setNewComment(suggestedFirstComment)}
                      >
                        <Sparkles /> Use AI first comment
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={2}
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder="Write a comment or pinned CTA to post on this Reel…"
                  />
                  <button
                    type="submit"
                    className="primary"
                    disabled={postingComment || !newComment.trim()}
                  >
                    <Send />
                    {postingComment ? 'Posting…' : 'Post Comment'}
                  </button>
                </form>

                <div className="stack">
                  <div className="row">
                    <b>Viewer Comments ({comments.length})</b>
                    <button
                      type="button"
                      className="ml-auto"
                      disabled={loadingComments}
                      onClick={() => void loadComments(activeMedia.id)}
                    >
                      <RefreshCw className={loadingComments ? 'animate-spin' : ''} />
                      Reload
                    </button>
                  </div>

                  {!comments.length && (
                    <p>
                      {loadingComments
                        ? 'Loading comments…'
                        : 'No comments yet on this post.'}
                    </p>
                  )}

                  {comments.map((c) => (
                    <section key={c.id} style={{ padding: 12 }}>
                      <div className="row">
                        <b>@{c.username}</b>
                        <small>
                          {new Date(c.timestamp).toLocaleString()} · ❤️{' '}
                          {c.likeCount}
                        </small>
                        <button
                          type="button"
                          className="ml-auto"
                          onClick={() => void handleSuggestReply(c)}
                        >
                          <Sparkles /> AI Suggest Reply
                        </button>
                      </div>
                      <p style={{ color: 'var(--ink)', fontSize: 13 }}>{c.text}</p>

                      {c.replies.length > 0 && (
                        <div
                          className="stack"
                          style={{
                            paddingLeft: 12,
                            borderLeft: '2px solid var(--line)',
                          }}
                        >
                          {c.replies.map((r) => (
                            <div key={r.id}>
                              <small>
                                <b>@{r.username}</b> ·{' '}
                                {new Date(r.timestamp).toLocaleString()}
                              </small>
                              <div style={{ fontSize: 12 }}>{r.text}</div>
                            </div>
                          ))}
                        </div>
                      )}

                      {aiSuggestions[c.id]?.length ? (
                        <div className="row">
                          {aiSuggestions[c.id].map((sug, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() =>
                                setReplyDrafts((prev) => ({
                                  ...prev,
                                  [c.id]: sug,
                                }))
                              }
                            >
                              {sug}
                            </button>
                          ))}
                        </div>
                      ) : null}

                      <div className="row">
                        <input
                          style={{ flex: 1 }}
                          value={replyDrafts[c.id] || ''}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({
                              ...prev,
                              [c.id]: e.target.value,
                            }))
                          }
                          placeholder={`Reply to @${c.username}…`}
                        />
                        <button
                          type="button"
                          className="primary"
                          disabled={
                            replyingId === c.id || !replyDrafts[c.id]?.trim()
                          }
                          onClick={() => void handleReply(c.id)}
                        >
                          <Send /> Reply
                        </button>
                      </div>
                    </section>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </section>

      {/* Scheduled Queue & Drafts History */}
      <div className="split">
        <section>
          <div className="row">
            <h3>
              <CalendarClock /> Scheduled Reels Queue
            </h3>
            <button type="button" onClick={() => void loadScheduled()}>
              <RefreshCw /> Refresh
            </button>
          </div>
          {!scheduledJobs.length ? (
            <p>No scheduled Reels yet.</p>
          ) : (
            scheduledJobs.map((job) => (
              <div key={job.id} className="row" style={{ justifyContent: 'space-between' }}>
                <div className="stack" style={{ gap: 2, flex: 1 }}>
                  <div className="row">
                    <span className="pill">{job.status}</span>
                    <small>{new Date(job.scheduledAt).toLocaleString()}</small>
                  </div>
                  <small>{job.caption || job.cloudinaryUrl}</small>
                  {job.error && <small role="alert">{job.error}</small>}
                  <div className="row">
                    {job.permalink && (
                      <a href={job.permalink} target="_blank" rel="noreferrer">
                        Instagram <ExternalLink />
                      </a>
                    )}
                    {job.facebookUrl && (
                      <a href={job.facebookUrl} target="_blank" rel="noreferrer">
                        Facebook <ExternalLink />
                      </a>
                    )}
                  </div>
                </div>
                {job.status === 'SCHEDULED' && (
                  <button
                    type="button"
                    onClick={() => void cancelJob(job.id)}
                  >
                    <Trash2 /> Cancel
                  </button>
                )}
              </div>
            ))
          )}
        </section>

        <section>
          <h2>Content History</h2>
          {!entries.length && <p>Saved Instagram projects will appear here.</p>}
          {entries.map((v) => (
            <div className="row" key={v.id}>
              <h3>{v.title}</h3>
              <small>
                {new Date(v.updatedAt).toLocaleString()} · {v.status}
              </small>
              {v.result?.url && (
                <a href={v.result.url} target="_blank" rel="noreferrer">
                  Instagram
                </a>
              )}
              {(v.result?.facebook?.url || v.result?.facebookUrl) && (
                <a
                  href={v.result?.facebook?.url || v.result?.facebookUrl || '#'}
                  target="_blank"
                  rel="noreferrer"
                >
                  Facebook
                </a>
              )}
              <button type="button" onClick={() => onOpenDraft(v)}>
                Open draft
              </button>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
