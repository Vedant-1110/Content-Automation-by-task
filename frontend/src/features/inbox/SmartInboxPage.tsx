import React, { useEffect, useState } from 'react';
import {
  Search,
  MessageSquare,
  PlaySquare,
  CheckCircle2,
  Clock,
  Send,
  AlertCircle,
  ExternalLink,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useDashboard } from '../../providers/dashboard';

interface Conversation {
  id: string;
  platform: string;
  authorName: string;
  authorAvatarUrl: string | null;
  lastMessageText: string;
  lastMessageAt: string;
  status: 'UNREAD' | 'READ' | 'PENDING' | 'REPLIED' | 'RESOLVED';
  unreadCount: number;
  socialAccount: {
    id: string;
    name: string;
    handle: string | null;
    platform: string;
    connectionType: 'PUBLIC_TRACKED' | 'OAUTH_AUTHORIZED';
  };
  video: {
    id: string;
    title: string;
    thumbnailUrl: string | null;
    url: string | null;
  } | null;
}

interface InboxMessage {
  id: string;
  authorName: string;
  authorAvatarUrl: string | null;
  isFromOwner: boolean;
  text: string;
  likeCount: number;
  publishedAt: string;
}

export function SmartInboxPage() {
  const { selectedAccountId } = useDashboard();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeConv, setActiveConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [replyText, setReplyText] = useState('');
  const [loading, setLoading] = useState(true);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [automationMode, setAutomationMode] = useState<'MANUAL' | 'SMART_REPLY' | 'RULE_BASED' | 'AI_AUTO'>('SMART_REPLY');
  const [tone, setTone] = useState('friendly');
  const [suggestions, setSuggestions] = useState<Array<{ id: string; text: string }>>([]);
  const [generatingAi, setGeneratingAi] = useState(false);

  const loadConversations = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedAccountId && selectedAccountId !== 'all') params.set('accountId', selectedAccountId);
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());

      const data = await apiFetch<{ conversations: Conversation[] }>(
        `/inbox/conversations?${params.toString()}`
      );
      setConversations(data.conversations);
      if (!selectedId && data.conversations.length > 0) {
        setSelectedId(data.conversations[0].id);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadConversations();
  }, [selectedAccountId, statusFilter]);

  useEffect(() => {
    if (!selectedId) {
      setActiveConv(null);
      setMessages([]);
      return;
    }
    setReplyError(null);
    void apiFetch<{ conversation: Conversation; messages: InboxMessage[] }>(
      `/inbox/conversations/${selectedId}/messages`
    ).then((data) => {
      setActiveConv(data.conversation);
      setMessages(data.messages);
      setConversations((prev) =>
        prev.map((c) => (c.id === selectedId && c.status === 'UNREAD' ? { ...c, status: 'READ', unreadCount: 0 } : c))
      );
    });
  }, [selectedId]);

  const handleStatusChange = async (status: Conversation['status']) => {
    if (!activeConv) return;
    await apiFetch(`/inbox/conversations/${activeConv.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadConversations();
    setActiveConv({ ...activeConv, status });
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || !replyText.trim()) return;
    setReplyError(null);
    try {
      await apiFetch(`/inbox/conversations/${activeConv.id}/reply`, {
        method: 'POST',
        body: JSON.stringify({ text: replyText }),
      });
      setReplyText('');
      const data = await apiFetch<{ conversation: Conversation; messages: InboxMessage[] }>(
        `/inbox/conversations/${activeConv.id}/messages`
      );
      setMessages(data.messages);
      await loadConversations();
    } catch (err) {
      setReplyError((err as Error).message);
    }
  };

  return (
    <div className="h-[calc(100vh-4rem)] flex flex-col lg:flex-row bg-white dark:bg-slate-950">
      {/* Left Panel: Filters & Categories */}
      <div className="w-full lg:w-64 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 p-4 space-y-5 shrink-0">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-2">Smart Inbox</h2>
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void loadConversations()}
              placeholder="Search comments..."
              className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div>
          <div className="text-xs font-medium text-slate-500 uppercase mb-2">Status</div>
          <div className="space-y-1">
            {(['ALL', 'UNREAD', 'PENDING', 'REPLIED', 'RESOLVED'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`w-full text-left px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  statusFilter === st
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-900'
                }`}
              >
                {st === 'ALL' ? 'All Comments' : st.charAt(0) + st.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Middle Panel: Conversation List */}
      <div className="w-full lg:w-96 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 overflow-y-auto shrink-0">
        {loading ? (
          <div className="p-4 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-20 rounded-lg bg-slate-100 dark:bg-slate-900 animate-pulse" />
            ))}
          </div>
        ) : conversations.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            <MessageSquare className="h-8 w-8 mx-auto mb-2 text-slate-400" />
            No comments found. Connect and sync a YouTube channel to populate your Smart Inbox.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {conversations.map((c) => (
              <button
                key={c.id}
                onClick={() => setSelectedId(c.id)}
                className={`w-full text-left p-4 hover:bg-slate-50 dark:hover:bg-slate-900/60 transition-colors ${
                  selectedId === c.id ? 'bg-indigo-50/60 dark:bg-indigo-950/30' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <PlaySquare className="h-4 w-4 text-rose-600 shrink-0" />
                    <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {c.authorName}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {new Date(c.lastMessageAt).toLocaleDateString()}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 mb-1.5">
                  {c.lastMessageText}
                </p>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 truncate max-w-[180px]">
                    {c.video?.title || c.socialAccount.name}
                  </span>
                  <span className={`px-1.5 py-0.5 rounded font-medium ${c.status === 'UNREAD' ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'}`}>
                    {c.status}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Right Panel: Selected Comment Thread & Reply */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {!activeConv ? (
          <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
            Select a comment thread to view details
          </div>
        ) : (
          <>
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {activeConv.authorName}
                </h3>
                <p className="text-xs text-slate-500">
                  Channel: {activeConv.socialAccount.name} ·{' '}
                  {activeConv.socialAccount.connectionType === 'PUBLIC_TRACKED'
                    ? 'Public Channel (Read-only)'
                    : 'OAuth Authorized'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={automationMode}
                  onChange={(e) => setAutomationMode(e.target.value as typeof automationMode)}
                  className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  title="Reply Automation Mode"
                >
                  <option value="MANUAL">Manual Reply</option>
                  <option value="SMART_REPLY">AI Smart Reply</option>
                  <option value="RULE_BASED">Rule-Based</option>
                  <option value="AI_AUTO">AI Auto (Simulated)</option>
                </select>
                <button
                  onClick={() => void handleStatusChange('PENDING')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Clock className="h-3.5 w-3.5" />
                  Pending
                </button>
                <button
                  onClick={() => void handleStatusChange('RESOLVED')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Resolve
                </button>
              </div>
            </div>

            {activeConv.video && (
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                  Video: {activeConv.video.title}
                </span>
                {activeConv.video.url && (
                  <a
                    href={activeConv.video.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-indigo-600 hover:underline shrink-0"
                  >
                    Watch <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col max-w-xl ${m.isFromOwner ? 'ml-auto items-end' : 'items-start'}`}
                >
                  <div className="text-[11px] text-slate-500 mb-1">
                    {m.authorName} · {new Date(m.publishedAt).toLocaleString()}
                  </div>
                  <div
                    className={`p-3 rounded-xl text-sm ${
                      m.isFromOwner
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handleSendReply} className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              {suggestions.length > 0 && (
                <div className="p-2.5 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                    <span className="inline-flex items-center gap-1">
                      <Sparkles className="h-3 w-3" /> AI Suggestions (Simulated — click to edit)
                    </span>
                    <button type="button" onClick={() => setSuggestions([])} className="underline">
                      Clear
                    </button>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {suggestions.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setReplyText(s.text)}
                        className="text-left text-xs p-2 rounded bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900 hover:border-indigo-400"
                      >
                        {s.text}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeConv.socialAccount.connectionType === 'PUBLIC_TRACKED' && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 rounded-lg">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>
                      This channel is in Public Channel Tracking (read-only) mode. Authorize with Google OAuth 2.0 to reply to YouTube comments.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await apiFetch<{ url: string }>('/accounts/oauth/google/url');
                        window.location.href = res.url;
                      } catch (err) {
                        setReplyError((err as Error).message);
                      }
                    }}
                    className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-medium shrink-0"
                  >
                    Connect with Google OAuth
                  </button>
                </div>
              )}
              {replyError && (
                <div className="text-xs text-rose-600">{replyError}</div>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  disabled={activeConv.socialAccount.connectionType === 'PUBLIC_TRACKED'}
                  placeholder={
                    activeConv.socialAccount.connectionType === 'PUBLIC_TRACKED'
                      ? 'OAuth required to post external YouTube replies...'
                      : 'Write a reply...'
                  }
                  className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-50"
                />
                <select
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                  className="px-2 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="friendly">Friendly</option>
                  <option value="professional">Professional</option>
                  <option value="formal">Formal</option>
                  <option value="conversational">Conversational</option>
                </select>
                <button
                  type="button"
                  disabled={generatingAi}
                  onClick={async () => {
                    if (!activeConv) return;
                    setGeneratingAi(true);
                    try {
                      const res = await apiFetch<{ suggestions: Array<{ id: string; text: string }> }>(
                        `/inbox/conversations/${activeConv.id}/smart-replies`,
                        { method: 'POST', body: JSON.stringify({ tone }) }
                      );
                      setSuggestions(res.suggestions);
                    } finally {
                      setGeneratingAi(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {generatingAi ? 'Drafting...' : 'AI Reply'}
                </button>
                <button
                  type="submit"
                  disabled={activeConv.socialAccount.connectionType === 'PUBLIC_TRACKED' || !replyText.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  Reply
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
