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

  // Comment-to-DM Automations, Direct Messages & History tabs
  const [inboxSection, setInboxSection] = useState<'comments' | 'dms' | 'history' | 'automations'>('comments');
  const showAutomations = inboxSection === 'automations';
  const [executions, setExecutions] = useState<Array<{
    id: string;
    platform: string;
    accountName: string;
    ruleName: string;
    commenterName: string;
    commentText: string;
    matchedKeyword: string;
    dmMessage: string;
    resourceLink: string;
    messageId: string;
    status: string;
    lastError: string;
    at: string;
  }>>([]);
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'SENT' | 'FAILED' | 'INSTAGRAM' | 'FACEBOOK'>('ALL');
  const [rules, setRules] = useState<Array<{
    id: string;
    name: string;
    platform: 'INSTAGRAM' | 'FACEBOOK';
    socialAccountId: string;
    keywords: string[];
    matchType: 'exact' | 'contains';
    dmMessage: string;
    resourceLink?: string;
    publicReply?: string;
    enabled: boolean;
    stats: { totalMatches: number; dmsSent: number; dmFailed: number; lastError?: string };
  }>>([]);
  const [accounts, setAccounts] = useState<Array<{ id: string; name: string; platform: string }>>([]);
  const [ruleName, setRuleName] = useState('');
  const [rulePlatform, setRulePlatform] = useState<'INSTAGRAM' | 'FACEBOOK'>('INSTAGRAM');
  const [ruleAccountId, setRuleAccountId] = useState('');
  const [ruleKeyword, setRuleKeyword] = useState('PPT');
  const [ruleMatchType, setRuleMatchType] = useState<'exact' | 'contains'>('exact');
  const [ruleDm, setRuleDm] = useState('Hey! Thanks for commenting. Here is your free resource:');
  const [ruleLink, setRuleLink] = useState('');
  const [resourceMode, setResourceMode] = useState<'upload' | 'link'>('upload');
  const [uploadingResource, setUploadingResource] = useState(false);
  const [uploadedResourceName, setUploadedResourceName] = useState('');
  const [resourceUploadError, setResourceUploadError] = useState('');
  const [rulePublicReply, setRulePublicReply] = useState('Check your DM!');

  const handleResourceFileUpload = async (file: File) => {
    setResourceUploadError('');
    if (file.size > 25 * 1024 * 1024) {
      setResourceUploadError('Resource file must be 25 MB or smaller.');
      return;
    }
    setUploadingResource(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiFetch<{ url: string; filename: string; size: number }>('/inbox/automations/upload-resource', {
        method: 'POST',
        body: formData,
      });
      setRuleLink(res.url);
      setUploadedResourceName(`${res.filename} (${(res.size / (1024 * 1024)).toFixed(2)} MB)`);
    } catch (err) {
      setResourceUploadError((err as Error).message || 'Upload failed');
    } finally {
      setUploadingResource(false);
    }
  };
  const [savingRule, setSavingRule] = useState(false);
  const [ruleMsg, setRuleMsg] = useState('');

  const loadAutomations = async () => {
    try {
      const [rRes, aRes] = await Promise.all([
        apiFetch<{ rules: typeof rules }>('/inbox/automations'),
        apiFetch<{ accounts: typeof accounts }>('/accounts'),
      ]);
      setRules(rRes.rules || []);
      const social = (aRes.accounts || []).filter((a) => a.platform === 'INSTAGRAM' || a.platform === 'FACEBOOK');
      setAccounts(social);
      if (!ruleAccountId && social.length > 0) {
        setRuleAccountId(social[0].id);
        setRulePlatform(social[0].platform as 'INSTAGRAM' | 'FACEBOOK');
      }
    } catch {
      // ignore
    }
  };

  const loadExecutions = async () => {
    try {
      const res = await apiFetch<{ executions: typeof executions }>('/inbox/automations/history');
      setExecutions(res.executions || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (inboxSection === 'automations') void loadAutomations();
    if (inboxSection === 'dms' || inboxSection === 'history') void loadExecutions();
  }, [inboxSection]);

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
                onClick={() => {
                  setInboxSection('comments');
                  setStatusFilter(st);
                }}
                className={`w-full text-left px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  inboxSection === 'comments' && statusFilter === st
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-900'
                }`}
              >
                {st === 'ALL' ? 'All Comments' : st.charAt(0) + st.slice(1).toLowerCase()}
              </button>
            ))}
            <div className="pt-3 mt-3 border-t border-slate-200 dark:border-slate-800 space-y-1">
              <button
                type="button"
                onClick={() => setInboxSection('dms')}
                className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors ${
                  inboxSection === 'dms'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900'
                }`}
              >
                <Send className="h-4 w-4" />
                Direct Messages
              </button>
              <button
                type="button"
                onClick={() => setInboxSection('history')}
                className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors ${
                  inboxSection === 'history'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900'
                }`}
              >
                <Clock className="h-4 w-4" />
                Automation History
              </button>
              <button
                type="button"
                onClick={() => setInboxSection('automations')}
                className={`w-full text-left px-3 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors ${
                  inboxSection === 'automations'
                    ? 'bg-indigo-600 text-white'
                    : 'text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
                }`}
              >
                <Sparkles className="h-4 w-4" />
                Comment-to-DM Rules
              </button>
            </div>
          </div>
        </div>
      </div>

      {inboxSection === 'dms' ? (
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Direct Messages</h2>
            <p className="text-xs text-slate-500">Automatically sent DMs, resource links, and delivery statuses.</p>
          </div>
          {executions.length === 0 ? (
            <div className="p-8 rounded-xl border border-dashed text-center text-sm text-slate-500">
              No direct messages sent yet.
            </div>
          ) : (
            <div className="space-y-3 max-w-3xl">
              {executions.map((ex) => (
                <div key={ex.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {ex.commenterName} <span className="text-slate-400 font-normal">· {ex.platform} ({ex.accountName})</span>
                    </span>
                    <span className={`px-2 py-0.5 rounded-full font-medium ${ex.status === 'SENT' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                      {ex.status} · Auto-sent
                    </span>
                  </div>
                  <div className="flex flex-col gap-2 text-xs">
                    <div className="self-start max-w-md px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                      <span className="text-[10px] text-slate-400 block">Commented:</span>
                      {ex.commentText}
                    </div>
                    <div className="self-end max-w-md px-3 py-2 rounded-lg bg-indigo-600 text-white">
                      <span className="text-[10px] text-indigo-200 block">Rule: {ex.ruleName}</span>
                      {ex.dmMessage} {ex.resourceLink}
                    </div>
                  </div>
                  {ex.lastError && <p className="text-xs text-rose-600">{ex.lastError}</p>}
                  <div className="text-[11px] text-slate-400 flex justify-between">
                    <span>{new Date(ex.at).toLocaleString()}</span>
                    {ex.messageId && <span className="truncate max-w-xs">ID: {ex.messageId}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : inboxSection === 'history' ? (
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Automation History</h2>
              <p className="text-xs text-slate-500">All Comment-to-DM execution attempts and Meta delivery statuses.</p>
            </div>
            <div className="flex gap-1.5 text-xs">
              {(['ALL', 'SENT', 'FAILED', 'INSTAGRAM', 'FACEBOOK'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setHistoryFilter(f)}
                  className={`px-2.5 py-1 rounded-lg border ${historyFilter === f ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200 dark:border-slate-700'}`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2 max-w-4xl">
            {executions
              .filter((ex) =>
                historyFilter === 'ALL'
                  ? true
                  : historyFilter === 'SENT' || historyFilter === 'FAILED'
                    ? ex.status === historyFilter
                    : ex.platform === historyFilter
              )
              .map((ex) => (
                <div key={ex.id} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {ex.commenterName} · &ldquo;{ex.commentText}&rdquo; → <span className="text-indigo-600">{ex.ruleName}</span>
                    </div>
                    <div className="text-slate-500">
                      {ex.platform} · {new Date(ex.at).toLocaleString()} {ex.resourceLink ? `· ${ex.resourceLink}` : ''}
                    </div>
                    {ex.lastError && <div className="text-rose-600">{ex.lastError}</div>}
                  </div>
                  <span className={`px-2.5 py-1 rounded-full font-semibold ${ex.status === 'SENT' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                    {ex.status}
                  </span>
                </div>
              ))}
          </div>
        </div>
      ) : showAutomations ? (
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Comment-to-DM Automations</h2>
            <p className="text-xs text-slate-500">
              Automatically send a private DM + resource link when someone comments a keyword on your Instagram Reel or Facebook Post.
            </p>
          </div>

          {ruleMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300">
              {ruleMsg}
            </div>
          )}

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!ruleAccountId || !ruleKeyword.trim() || !ruleDm.trim()) return;
              setSavingRule(true);
              setRuleMsg('');
              try {
                await apiFetch('/inbox/automations', {
                  method: 'POST',
                  body: JSON.stringify({
                    name: ruleName.trim() || `Keyword: ${ruleKeyword.trim()}`,
                    platform: rulePlatform,
                    socialAccountId: ruleAccountId,
                    keywords: ruleKeyword.split(',').map((k) => k.trim()).filter(Boolean),
                    matchType: ruleMatchType,
                    dmMessage: ruleDm.trim(),
                    resourceLink: ruleLink.trim() || '',
                    publicReply: rulePublicReply.trim() || '',
                    enabled: true,
                  }),
                });
                setRuleName('');
                setRuleMsg('Automation rule saved!');
                await loadAutomations();
              } catch (err) {
                setRuleMsg((err as Error).message || 'Failed to save rule');
              } finally {
                setSavingRule(false);
              }
            }}
            className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 max-w-2xl"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Rule Name</label>
                <input
                  className="input w-full text-sm"
                  placeholder="e.g. Send PPT Link"
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Connected Account *</label>
                <select
                  required
                  className="input w-full text-sm"
                  value={ruleAccountId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setRuleAccountId(id);
                    const acc = accounts.find((a) => a.id === id);
                    if (acc) setRulePlatform(acc.platform as 'INSTAGRAM' | 'FACEBOOK');
                  }}
                >
                  {accounts.length === 0 && <option value="">No Instagram/Facebook accounts connected</option>}
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.platform})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Trigger Keywords (comma separated) *</label>
                <input
                  required
                  className="input w-full text-sm"
                  placeholder="PPT, slides, link"
                  value={ruleKeyword}
                  onChange={(e) => setRuleKeyword(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Match Type</label>
                <select
                  className="input w-full text-sm"
                  value={ruleMatchType}
                  onChange={(e) => setRuleMatchType(e.target.value as 'exact' | 'contains')}
                >
                  <option value="exact">Exact Word</option>
                  <option value="contains">Contains</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">DM Message *</label>
              <textarea
                required
                rows={2}
                className="input w-full text-sm"
                value={ruleDm}
                onChange={(e) => setRuleDm(e.target.value)}
              />
            </div>
            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium">Resource / File (optional)</label>
                  <div className="inline-flex rounded border border-slate-200 dark:border-slate-700 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setResourceMode('upload')}
                      className={`px-2 py-0.5 rounded ${resourceMode === 'upload' ? 'bg-indigo-600 text-white' : 'text-slate-500'}`}
                    >
                      Upload from Device
                    </button>
                    <button
                      type="button"
                      onClick={() => setResourceMode('link')}
                      className={`px-2 py-0.5 rounded ${resourceMode === 'link' ? 'bg-indigo-600 text-white' : 'text-slate-500'}`}
                    >
                      External Link
                    </button>
                  </div>
                </div>

                {resourceMode === 'upload' ? (
                  <div className="space-y-2">
                    {!uploadedResourceName ? (
                      <label
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          const f = e.dataTransfer.files?.[0];
                          if (f) void handleResourceFileUpload(f);
                        }}
                        className="flex flex-col items-center justify-center gap-1 p-4 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-500 cursor-pointer text-center"
                      >
                        <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                          {uploadingResource ? 'Uploading to cloud storage...' : 'Drag & drop or Browse Files (up to 25 MB)'}
                        </span>
                        <span className="text-[11px] text-slate-400">PDF, PPT/PPTX, DOC/DOCX, XLS/XLSX, Images, ZIP</span>
                        <input
                          type="file"
                          accept=".pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.zip"
                          className="hidden"
                          disabled={uploadingResource}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) void handleResourceFileUpload(f);
                          }}
                        />
                      </label>
                    ) : (
                      <div className="p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 flex items-center justify-between gap-2 text-xs">
                        <span className="truncate text-emerald-700 dark:text-emerald-300 font-medium">
                          ✓ {uploadedResourceName}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setUploadedResourceName('');
                            setRuleLink('');
                          }}
                          className="text-rose-600 hover:underline shrink-0"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                    {resourceUploadError && <p className="text-xs text-rose-600">{resourceUploadError}</p>}
                  </div>
                ) : (
                  <input
                    type="url"
                    className="input w-full text-sm"
                    placeholder="https://..."
                    value={ruleLink}
                    onChange={(e) => setRuleLink(e.target.value)}
                  />
                )}
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Public Comment Reply (optional)</label>
                <input
                  className="input w-full text-sm"
                  placeholder="Check your DM!"
                  value={rulePublicReply}
                  onChange={(e) => setRulePublicReply(e.target.value)}
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingRule || !ruleAccountId}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium disabled:opacity-50"
            >
              {savingRule ? 'Saving...' : 'Create Automation Rule'}
            </button>
          </form>

          <div className="space-y-3 max-w-2xl">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Active Rules ({rules.length})</h3>
            {rules.map((r) => (
              <div key={r.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-start justify-between gap-3">
                <div className="space-y-1 text-xs">
                  <div className="font-semibold text-sm text-slate-900 dark:text-white">
                    {r.name} <span className="text-xs font-normal text-indigo-600">({r.platform})</span>
                  </div>
                  <div className="text-slate-500">
                    Keywords: <strong>{r.keywords.join(', ')}</strong> ({r.matchType})
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">DM: {r.dmMessage} {r.resourceLink}</div>
                  <div className="text-slate-400">
                    Matches: {r.stats?.totalMatches || 0} · DMs Sent: {r.stats?.dmsSent || 0} · Failed: {r.stats?.dmFailed || 0}
                  </div>
                  {r.stats?.lastError && (
                    <div className="text-rose-600 dark:text-rose-400 font-medium">
                      Last Error: {r.stats.lastError}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      setRuleMsg('');
                      try {
                        const res = await apiFetch<{ commentText: string; result: { dmSent: boolean; duplicate: boolean; reason?: string } }>(
                          `/inbox/automations/${r.id}/test`,
                          { method: 'POST' }
                        );
                        setRuleMsg(
                          res.result.dmSent
                            ? `Sent DM for comment "${res.commentText}"!`
                            : res.result.duplicate
                              ? `Already sent DM for "${res.commentText}" (duplicate prevented).`
                              : `Failed for "${res.commentText}": ${res.result.reason || 'Meta API error'}`
                        );
                        await loadAutomations();
                      } catch (err) {
                        setRuleMsg((err as Error).message || 'Test failed');
                      }
                    }}
                    className="text-xs text-indigo-600 hover:underline font-medium"
                  >
                    Test Latest Match
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/inbox/automations/${r.id}`, { method: 'DELETE' });
                      await loadAutomations();
                    }}
                    className="text-xs text-rose-600 hover:underline"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
      <>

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
      </>
      )}
    </div>
  );
}
