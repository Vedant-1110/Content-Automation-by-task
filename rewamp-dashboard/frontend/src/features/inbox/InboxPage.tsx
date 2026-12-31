import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Send, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  Button,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  StatusChip,
  Tabs,
} from '../../components/ui';
import { DmAutomationPage } from './DmAutomationPage';
import { DirectMessagesPanel } from './DirectMessagesPanel';

interface ConversationMessage {
  id: string;
  body?: string;
  text?: string;
  authorName?: string;
  direction?: string;
  publishedAt?: string;
}

interface Conversation {
  id: string;
  platform: string;
  authorName?: string;
  authorHandle?: string;
  participantName?: string;
  senderName?: string;
  senderHandle?: string;
  title?: string;
  snippet?: string;
  lastMessage?: string;
  latestMessage?: { body?: string; text?: string; publishedAt?: string };
  messages?: ConversationMessage[];
  status: string;
  updatedAt: string;
}

export function InboxPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab = !rawTab || rawTab === 'needs_you' ? 'all' : rawTab;

  useEffect(() => {
    if (rawTab === 'needs_you') {
      setSearchParams({ tab: 'all' }, { replace: true });
    }
  }, [rawTab, setSearchParams]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [threadMessages, setThreadMessages] = useState<ConversationMessage[]>([]);
  const [automationHistory, setAutomationHistory] = useState<
    Array<{
      id: string;
      ruleName?: string;
      matchedKeyword?: string;
      keyword?: string;
      platform?: string;
      accountId?: string;
      accountName?: string;
      commenterName?: string;
      commentText?: string;
      dmMessage?: string;
      resourceName?: string;
      resourceLink?: string;
      dmStatus?: string;
      dmError?: string;
      publicReplyStatus?: string;
      publicReplyError?: string;
      recipient?: string;
      status?: string;
      lastError?: string;
      reason?: string;
      at?: string;
      createdAt?: string;
    }>
  >([]);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadConversations = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ conversations?: Conversation[] }>('/inbox/conversations');
      const list = res.conversations || [];
      setConversations(list);
      if (list.length > 0 && !selectedId) {
        setSelectedId(list[0].id);
      }
    } catch (err) {
      setError((err as Error).message || 'Could not load inbox.');
    } finally {
      setLoading(false);
    }
  };

  const loadAutomationHistory = () => {
    apiFetch<{
      executions?: typeof automationHistory;
      history?: typeof automationHistory;
      logs?: typeof automationHistory;
    }>('/inbox/automations/history')
      .then((res) => setAutomationHistory(res.executions || res.history || res.logs || []))
      .catch(() => setAutomationHistory([]));
  };

  useEffect(() => {
    if (activeTab === 'automations' || activeTab === 'dms') {
      loadAutomationHistory();
    }
    if (activeTab !== 'automations') {
      loadConversations();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const filtered = conversations;

  const selected = filtered.find((c) => c.id === selectedId) || filtered[0] || null;

  useEffect(() => {
    if (!selected?.id) {
      setThreadMessages([]);
      return;
    }
    let cancelled = false;
    setThreadMessages([]);
    apiFetch<{ messages?: ConversationMessage[] }>(`/inbox/conversations/${selected.id}/messages`)
      .then((res) => {
        if (!cancelled) setThreadMessages(res.messages || []);
      })
      .catch(() => {
        if (!cancelled) setThreadMessages(selected.messages || []);
      });
    return () => {
      cancelled = true;
    };
  }, [selected?.id, selected?.messages]);

  const sendReply = async () => {
    if (!selected || !replyText.trim()) return;
    setSending(true);
    try {
      await apiFetch(`/inbox/conversations/${selected.id}/reply`, {
        method: 'POST',
        body: JSON.stringify({ message: replyText.trim() }),
      });
      setReplyText('');
      loadConversations();
    } catch (err) {
      setError((err as Error).message || 'Could not send reply.');
    } finally {
      setSending(false);
    }
  };

  const markDone = async (id: string) => {
    try {
      await apiFetch(`/inbox/conversations/${id}/resolve`, { method: 'POST' });
      loadConversations();
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inbox & Automations"
        subtitle="Reply manually to viewer comments and DMs, or configure automated Comment-to-DM workflows."
      />

      <Tabs
        activeId={activeTab}
        onChange={(id) => setSearchParams({ tab: id })}
        items={[
          { id: 'all', label: 'All Conversations' },
          { id: 'dms', label: 'Direct Messages' },
          { id: 'automations', label: 'Automations & History' },
        ]}
      />

      {activeTab === 'dms' ? (
        <DirectMessagesPanel
          executions={automationHistory.map((item) => ({
            id: item.id,
            ruleName: item.ruleName || 'Automation',
            platform: item.platform || 'INSTAGRAM',
            accountId: item.accountId,
            accountName: item.accountName || '',
            commenterName: item.commenterName || 'User',
            commentText: item.commentText || '',
            dmMessage: item.dmMessage || '',
            resourceLink: item.resourceLink || '',
            status: item.dmStatus || item.status || 'SENT',
            lastError: item.dmError || item.lastError,
            at: item.at || item.createdAt || new Date().toISOString(),
          }))}
        />
      ) : activeTab === 'automations' ? (
        <div className="space-y-6">
          <DmAutomationPage onRuleChange={loadAutomationHistory} />
          <section className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4 space-y-3">
            <h2 className="text-sm font-semibold text-[var(--qs-text)]">Automation History</h2>
            {automationHistory.length === 0 ? (
              <p className="text-xs text-[var(--qs-text-secondary)]">
                No automation executions recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-[var(--qs-divider)]">
                {automationHistory.map((item) => {
                  const who = item.commenterName || item.recipient || 'User';
                  const rule = item.ruleName || item.matchedKeyword || item.keyword || 'Automation';
                  const kw = item.matchedKeyword || item.keyword;
                  const errText = [item.dmError, item.publicReplyError].filter(Boolean).join(' · ') || item.lastError || item.reason;
                  const time = item.at || item.createdAt;
                  const dmSt = (item.dmStatus || item.status || 'SENT').toUpperCase();
                  const replySt = (item.publicReplyStatus || 'SKIPPED').toUpperCase();
                  const canRetry = dmSt === 'FAILED' || replySt === 'FAILED';
                  const chipTone = (s: string) =>
                    s === 'FAILED' ? 'danger' : s === 'PENDING' ? 'warning' : s === 'SKIPPED' ? 'neutral' : 'success';

                  return (
                    <div key={item.id} className="py-3 flex flex-wrap items-start justify-between gap-3 text-xs">
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="font-medium text-[var(--qs-text)]">
                          {rule} · @{who}
                          {item.platform ? ` (${item.platform}${item.accountName ? ` · ${item.accountName}` : ''})` : ''}
                        </p>
                        {item.commentText && (
                          <p className="text-[var(--qs-text-secondary)]">
                            Comment: &ldquo;{item.commentText}&rdquo;
                            {kw ? ` · Matched: ${kw}` : ''}
                            {item.resourceName ? ` · Resource: ${item.resourceName}` : ''}
                          </p>
                        )}
                        {errText && (
                          <p className="text-rose-600 font-medium">{errText}</p>
                        )}
                        {time && (
                          <p className="text-[11px] text-[var(--qs-text-secondary)]">
                            {new Date(time).toLocaleString()}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <StatusChip label={`DM: ${dmSt}`} tone={chipTone(dmSt)} />
                        <StatusChip label={`Reply: ${replySt}`} tone={chipTone(replySt)} />
                        {canRetry && (
                          <button
                            type="button"
                            disabled={retryingId === item.id}
                            onClick={async () => {
                              setRetryingId(item.id);
                              try {
                                await apiFetch(`/inbox/automations/history/${item.id}/retry`, { method: 'POST' });
                                loadAutomationHistory();
                              } finally {
                                setRetryingId(null);
                              }
                            }}
                            className="rounded-md border border-[var(--qs-divider)] px-2 py-1 text-[11px] font-medium text-[var(--qs-text)] hover:bg-[var(--qs-raised)] disabled:opacity-50"
                          >
                            {retryingId === item.id ? 'Retrying…' : 'Retry failed'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        <>
          {error && <ErrorState message={error} onRetry={loadConversations} />}
          {loading ? (
            <div className="space-y-2">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState message="No conversations yet." />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] gap-4">
              <div className="divide-y divide-[var(--qs-divider)] rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] max-h-[300px] lg:max-h-[540px] overflow-y-auto">
                {filtered.map((conv) => (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => setSelectedId(conv.id)}
                    className={`w-full text-left px-4 py-3 transition-colors ${
                      selected?.id === conv.id
                        ? 'bg-[var(--qs-accent-soft)]'
                        : 'hover:bg-[var(--qs-raised)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-[var(--qs-text)] truncate">
                        {conv.authorName || conv.authorHandle || conv.participantName || conv.senderName || conv.senderHandle || 'User'}
                      </span>
                      <StatusChip label={conv.platform} tone="neutral" />
                    </div>
                    <p className="mt-1 text-xs text-[var(--qs-text-secondary)] line-clamp-1">
                      {conv.snippet ||
                        conv.latestMessage?.body ||
                        conv.latestMessage?.text ||
                        conv.messages?.[conv.messages.length - 1]?.body ||
                        conv.messages?.[0]?.body ||
                        conv.lastMessage ||
                        conv.title ||
                        'Comment / Message'}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--qs-text-secondary)] opacity-80">
                      {new Date(conv.updatedAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </button>
                ))}
              </div>

              {selected && (
                <div className="flex flex-col justify-between rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4 min-h-[360px]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--qs-divider)] pb-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--qs-text)]">
                        {selected.authorName || selected.authorHandle || selected.participantName || selected.senderName || selected.senderHandle || 'Conversation'}
                      </p>
                      <p className="text-xs text-[var(--qs-text-secondary)]">
                        {selected.platform} · {selected.status}
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<CheckCircle2 className="h-3.5 w-3.5" />}
                      onClick={() => markDone(selected.id)}
                    >
                      Mark done
                    </Button>
                  </div>

                  <div className="flex-1 py-4 space-y-2 text-sm text-[var(--qs-text)] max-h-[360px] overflow-y-auto">
                    {threadMessages.length > 0 ? (
                      threadMessages.map((msg) => (
                        <div
                          key={msg.id}
                          className="rounded-[var(--qs-radius-control)] bg-[var(--qs-raised)] p-3 max-w-full sm:max-w-md break-words"
                        >
                          {msg.authorName && (
                            <div className="flex items-center justify-between gap-3 mb-1">
                              <p className="text-xs font-semibold text-[var(--qs-text-secondary)]">
                                {msg.authorName}
                              </p>
                              {msg.publishedAt && (
                                <span className="text-[11px] text-[var(--qs-text-secondary)]">
                                  {new Date(msg.publishedAt).toLocaleString([], {
                                    month: 'short',
                                    day: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                              )}
                            </div>
                          )}
                          <p>{msg.body || msg.text || ''}</p>
                        </div>
                      ))
                    ) : (
                      <div className="rounded-[var(--qs-radius-control)] bg-[var(--qs-raised)] p-3 max-w-full sm:max-w-md break-words">
                        {selected.lastMessage || selected.title || 'No message content'}
                      </div>
                    )}
                  </div>

                  <div className="flex gap-2 border-t border-[var(--qs-divider)] pt-3">
                    <input
                      type="text"
                      aria-label="Reply message"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write a reply..."
                      className="h-10 min-w-0 flex-1 rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-sm"
                    />
                    <Button
                      variant="primary"
                      loading={sending}
                      icon={<Send className="h-4 w-4" />}
                      onClick={sendReply}
                    >
                      Send
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
