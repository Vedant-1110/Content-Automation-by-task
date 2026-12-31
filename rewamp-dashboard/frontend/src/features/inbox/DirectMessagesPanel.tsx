import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  Globe,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  User,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';

interface DmAccount {
  id: string;
  platform: 'INSTAGRAM' | 'FACEBOOK';
  externalId: string;
  name: string;
  handle: string | null;
  avatarUrl: string | null;
  status: string;
}

interface DmMessage {
  id: string;
  text: string;
  senderId: string;
  senderName: string;
  isFromOwner: boolean;
  createdAt: string;
}

interface DmThread {
  id: string;
  threadExternalId: string;
  accountId: string;
  accountName: string;
  accountHandle: string | null;
  platform: 'INSTAGRAM' | 'FACEBOOK';
  participantId: string;
  participantName: string;
  lastMessage: string;
  updatedAt: string;
  messages: DmMessage[];
}

interface DmExecutionFallback {
  id: string;
  ruleName: string;
  platform: string;
  accountId?: string;
  accountName: string;
  commenterName: string;
  commentText: string;
  dmMessage: string;
  resourceLink: string;
  status: string;
  lastError?: string;
  at: string;
}

export function DirectMessagesPanel({
  executions = [],
}: {
  executions?: DmExecutionFallback[];
}) {
  const [accounts, setAccounts] = useState<DmAccount[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('ALL');
  const [threads, setThreads] = useState<DmThread[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [suggestions, setSuggestions] = useState<Array<{ id: string; text: string }>>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [mobileView, setMobileView] = useState<'list' | 'chat'>('list');

  const loadThreads = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (selectedAccountId !== 'ALL') params.set('accountId', selectedAccountId);
      if (search.trim()) params.set('search', search.trim());

      const data = await apiFetch<{
        accounts: DmAccount[];
        threads: DmThread[];
        warnings: string[];
      }>(`/inbox/dm/threads?${params.toString()}`);

      setAccounts(data.accounts || []);
      setThreads(data.threads || []);
      setWarnings(data.warnings || []);

      setSelectedThreadId((prev) => {
        if (prev && (data.threads || []).some((t) => t.id === prev)) return prev;
        return data.threads?.[0]?.id || null;
      });
    } catch (err) {
      setError((err as Error).message || 'Failed to load direct messages');
    } finally {
      setLoading(false);
    }
  }, [search, selectedAccountId]);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === selectedThreadId) || null,
    [threads, selectedThreadId]
  );

  const threadCountByAccount = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of threads) {
      map.set(t.accountId, (map.get(t.accountId) || 0) + 1);
    }
    return map;
  }, [threads]);

  const handleSuggestReplies = async () => {
    if (!activeThread) return;
    setLoadingSuggestions(true);
    try {
      const data = await apiFetch<{ suggestions: Array<{ id: string; text: string }> }>(
        '/inbox/dm/smart-reply',
        {
          method: 'POST',
          body: JSON.stringify({
            platform: activeThread.platform,
            participantName: activeThread.participantName,
            lastMessage: activeThread.lastMessage,
          }),
        }
      );
      setSuggestions(data.suggestions || []);
    } catch (err) {
      setError((err as Error).message || 'Failed to generate AI reply suggestions');
    } finally {
      setLoadingSuggestions(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyText.trim()) return;
    if (!activeThread.participantId) {
      setError('Cannot send reply: recipient ID is missing for this conversation.');
      return;
    }

    setSending(true);
    setError('');
    try {
      const text = replyText.trim();
      const res = await apiFetch<{ messageId: string; sentAt: string }>('/inbox/dm/send', {
        method: 'POST',
        body: JSON.stringify({
          accountId: activeThread.accountId,
          recipientId: activeThread.participantId,
          text,
        }),
      });

      const newMsg: DmMessage = {
        id: res.messageId,
        text,
        senderId: activeThread.accountId,
        senderName: activeThread.accountName,
        isFromOwner: true,
        createdAt: res.sentAt,
      };

      setThreads((prev) =>
        prev.map((t) =>
          t.id === activeThread.id
            ? {
                ...t,
                lastMessage: text,
                updatedAt: res.sentAt,
                messages: [...t.messages, newMsg],
              }
            : t
        )
      );
      setReplyText('');
      setSuggestions([]);
    } catch (err) {
      setError((err as Error).message || 'Failed to send direct message');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
      {/* Top Account Bar + Search */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Send className="h-4 w-4 text-indigo-600" />
              Direct Messages Inbox
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              View and reply to live Instagram &amp; Facebook Page conversations across all connected accounts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 min-w-[160px] sm:flex-initial">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Search direct messages"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void loadThreads()}
                placeholder="Search DMs or user..."
                className="w-full sm:w-48 pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadThreads()}
              disabled={loading}
              aria-label="Refresh direct messages"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Account Tabs so every connected user account is accessible */}
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Connected messaging accounts">
          <button
            type="button"
            role="tab"
            aria-selected={selectedAccountId === 'ALL'}
            onClick={() => setSelectedAccountId('ALL')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
              selectedAccountId === 'ALL'
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            All Accounts ({accounts.length})
          </button>

          {accounts.map((acc) => {
            const active = selectedAccountId === acc.id;
            const count = threadCountByAccount.get(acc.id);
            return (
              <button
                key={acc.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedAccountId(acc.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {acc.platform === 'INSTAGRAM' ? (
                  <Camera className={`h-3.5 w-3.5 ${active ? 'text-white' : 'text-pink-600'}`} />
                ) : (
                  <Globe className={`h-3.5 w-3.5 ${active ? 'text-white' : 'text-blue-600'}`} />
                )}
                <span>{acc.handle || acc.name}</span>
                {count !== undefined && (
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${active ? 'bg-indigo-500 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'}`}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {(error || warnings.length > 0) && (
          <div className="space-y-1.5">
            {error && (
              <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {warnings.length > 0 && (
              <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 space-y-0.5">
                {warnings.map((w, idx) => (
                  <div key={idx} className="flex items-start gap-1.5">
                    <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2-Column Chatbox Body */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-[420px] lg:h-[580px] overflow-hidden rounded-b-[var(--qs-radius-panel)] border border-t-0 border-slate-200 dark:border-slate-800">
        {/* Left: Thread List */}
        <div
          className={`w-full lg:w-80 lg:shrink-0 lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-y-auto ${
            mobileView === 'chat' && activeThread ? 'hidden lg:block' : 'block'
          }`}
        >
          {loading ? (
            <div className="p-6 text-center text-xs text-slate-400">Loading conversations...</div>
          ) : threads.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <MessageSquare className="h-7 w-7 text-slate-300 mx-auto" />
              <p className="text-xs text-slate-500">
                No live DM conversations found for this account filter.
              </p>
              {executions.length > 0 && (
                <p className="text-[11px] text-slate-400">
                  {executions.length} automated Comment-to-DM logs are shown in the History tab.
                </p>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {threads.map((thread) => {
                const selected = thread.id === selectedThreadId;
                return (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => {
                      setSelectedThreadId(thread.id);
                      setSuggestions([]);
                      setMobileView('chat');
                    }}
                    className={`w-full text-left p-3.5 transition-colors space-y-1 ${
                      selected
                        ? 'bg-indigo-50/70 dark:bg-indigo-950/30 border-l-2 border-indigo-600'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {thread.participantName}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded uppercase ${
                          thread.platform === 'INSTAGRAM'
                            ? 'bg-pink-50 text-pink-700 dark:bg-pink-950/40 dark:text-pink-300'
                            : 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                        }`}
                      >
                        {thread.platform}
                      </span>
                    </div>
                    <div className="text-[11px] text-indigo-600 dark:text-indigo-400 truncate">
                      Account: {thread.accountHandle || thread.accountName}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                      {thread.lastMessage}
                    </p>
                    <div className="text-[10px] text-slate-400">
                      {new Date(thread.updatedAt).toLocaleString()}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Active Chatbox */}
        <div
          className={`flex-1 flex flex-col bg-slate-50/60 dark:bg-slate-950 min-w-0 ${
            mobileView === 'list' && activeThread ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {!activeThread ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 space-y-2">
              <User className="h-9 w-9 text-slate-300" />
              <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
                Select a conversation to open the chatbox
              </div>
              <div className="text-xs max-w-sm">
                Choose any connected Instagram or Facebook account above to inspect threads and send replies.
              </div>
            </div>
          ) : (
            <>
              {/* Chat Header */}
              <div className="px-4 py-3 sm:px-5 sm:py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileView('list')}
                    aria-label="Back to conversations"
                    className="lg:hidden inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="truncate">{activeThread.participantName}</span>
                    <span className="text-[11px] font-normal text-slate-400 truncate">
                      via {activeThread.accountHandle || activeThread.accountName} ({activeThread.platform})
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSuggestReplies}
                  disabled={loadingSuggestions}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 disabled:opacity-50 shrink-0"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {loadingSuggestions ? 'Thinking...' : 'AI Suggest Reply'}
                </button>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 max-h-[420px] lg:max-h-none">
                {activeThread.messages.length === 0 ? (
                  <div className="text-xs text-slate-400 text-center py-8">
                    No text messages in this thread yet.
                  </div>
                ) : (
                  activeThread.messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${msg.isFromOwner ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[85%] sm:max-w-lg px-3.5 py-2.5 rounded-2xl text-sm shadow-sm ${
                          msg.isFromOwner
                            ? 'bg-indigo-600 text-white rounded-br-sm'
                            : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-800 rounded-bl-sm'
                        }`}
                      >
                        <div className="whitespace-pre-wrap break-words">{msg.text}</div>
                      </div>
                      <span className="text-[10px] text-slate-400 mt-1 px-1">
                        {msg.senderName} · {new Date(msg.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                  ))
                )}
              </div>

              {/* Smart Reply Suggestions */}
              {suggestions.length > 0 && (
                <div className="px-4 sm:px-5 py-2 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-2">
                  {suggestions.map((sug) => (
                    <button
                      key={sug.id}
                      type="button"
                      onClick={() => setReplyText(sug.text)}
                      className="text-xs px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 text-left"
                    >
                      {sug.text}
                    </button>
                  ))}
                </div>
              )}

              {/* Composer */}
              <form
                onSubmit={handleSendReply}
                className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2"
              >
                <input
                  type="text"
                  aria-label="Reply to direct message"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`Message ${activeThread.participantName}...`}
                  className="min-w-0 flex-1 px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  disabled={sending || !replyText.trim()}
                  className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 text-sm font-medium rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 shrink-0"
                >
                  <Send className="h-4 w-4" />
                  {sending ? 'Sending...' : 'Send'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
