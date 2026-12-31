import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Link2,
  MessageSquare,
  Play,
  Plus,
  Power,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';

interface DmAccount {
  id: string;
  platform: 'INSTAGRAM' | 'FACEBOOK';
  externalId: string;
  name: string;
  handle: string | null;
}

interface PostOption {
  id: string;
  externalId: string;
  title: string | null;
  platform: string;
  publishedAt: string;
}

interface CommentAutomationRule {
  id: string;
  name: string;
  platform: 'INSTAGRAM' | 'FACEBOOK';
  socialAccountId: string;
  postId?: string;
  keywords: string[];
  matchType: 'exact' | 'contains';
  enablePrivateDm: boolean;
  dmMessage: string;
  resourceName?: string;
  resourceLink?: string;
  enablePublicReply: boolean;
  publicReply?: string;
  enabled: boolean;
  stats?: {
    totalMatches: number;
    dmsSent: number;
    dmFailed: number;
    duplicatesPrevented: number;
    publicRepliesSent: number;
    lastExecutedAt?: string;
    lastError?: string;
  };
}

interface GenericRule {
  id: string;
  name: string;
  platform: string;
  conditions: { keywords?: string[]; matchType?: string };
  actionConfig: { replyText?: string };
  isActive: boolean;
}

export function DmAutomationPage({ onRuleChange }: { onRuleChange?: () => void }) {
  const [platform, setPlatform] = useState<'INSTAGRAM' | 'FACEBOOK' | 'YOUTUBE'>('INSTAGRAM');
  const [accounts, setAccounts] = useState<DmAccount[]>([]);
  const [posts, setPosts] = useState<PostOption[]>([]);
  const [rules, setRules] = useState<CommentAutomationRule[]>([]);
  const [ytRules, setYtRules] = useState<GenericRule[]>([]);
  const [webhookConnected, setWebhookConnected] = useState(false);

  // Form state for IG/FB Comment-to-DM & Public Reply
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [accountId, setAccountId] = useState('');
  const [postScope, setPostScope] = useState<'all' | 'specific'>('all');
  const [postId, setPostId] = useState('');
  const [keywords, setKeywords] = useState('');
  const [matchType, setMatchType] = useState<'contains' | 'exact'>('contains');

  const [enablePrivateDm, setEnablePrivateDm] = useState(true);
  const [dmMessage, setDmMessage] = useState(
    'Hey! Thank you for your interest. Here is your requested resource:'
  );
  const [resourceName, setResourceName] = useState('');
  const [resourceLink, setResourceLink] = useState('');
  const [resourceMode, setResourceMode] = useState<'link' | 'upload'>('link');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [uploading, setUploading] = useState(false);

  const [enablePublicReply, setEnablePublicReply] = useState(true);
  const [publicReply, setPublicReply] = useState(
    'Thanks for commenting! Check your DM for the resource.'
  );
  const [enabled, setEnabled] = useState(true);

  // YouTube public reply form state
  const [ytReplyText, setYtReplyText] = useState('');

  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const loadAll = useCallback(async () => {
    const [accRes, rulesRes, ytRes, whRes] = await Promise.allSettled([
      apiFetch<{ accounts: DmAccount[] }>('/inbox/dm/accounts'),
      apiFetch<{ rules: CommentAutomationRule[] }>('/inbox/automations'),
      apiFetch<{ rules: GenericRule[] }>('/inbox/rules'),
      apiFetch<{ webhookConnected: boolean }>('/inbox/webhook-status'),
    ]);

    if (accRes.status === 'fulfilled') {
      const list = accRes.value.accounts || [];
      setAccounts(list);
      setAccountId((prev) => {
        if (prev && list.some((a) => a.id === prev)) return prev;
        const match = list.find((a) => a.platform === platform) || list[0];
        return match?.id || '';
      });
    }
    if (rulesRes.status === 'fulfilled') {
      setRules(rulesRes.value.rules || []);
    }
    if (ytRes.status === 'fulfilled') {
      setYtRules((ytRes.value.rules || []).filter((r) => r.platform === 'YOUTUBE'));
    }
    if (whRes.status === 'fulfilled') {
      setWebhookConnected(Boolean(whRes.value.webhookConnected));
    }
  }, [platform]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredAccounts = useMemo(
    () => accounts.filter((a) => a.platform === platform),
    [accounts, platform]
  );

  useEffect(() => {
    if (platform === 'YOUTUBE') return;
    const match = filteredAccounts.find((a) => a.id === accountId) || filteredAccounts[0];
    if (match && match.id !== accountId) {
      setAccountId(match.id);
    } else if (!match) {
      setAccountId('');
    }
  }, [platform, filteredAccounts, accountId]);

  useEffect(() => {
    if (!accountId || platform === 'YOUTUBE') {
      setPosts([]);
      return;
    }
    apiFetch<{ posts: PostOption[] }>(
      `/inbox/automations/posts?socialAccountId=${encodeURIComponent(accountId)}`
    )
      .then((res) => setPosts(res.posts || []))
      .catch(() => setPosts([]));
  }, [accountId, platform]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setPostScope('all');
    setPostId('');
    setKeywords('');
    setMatchType('contains');
    setEnablePrivateDm(true);
    setDmMessage('Hey! Thank you for your interest. Here is your requested resource:');
    setResourceName('');
    setResourceLink('');
    setUploadedFileName('');
    setEnablePublicReply(true);
    setPublicReply('Thanks for commenting! Check your DM for the resource.');
    setEnabled(true);
    setYtReplyText('');
  };

  const startEdit = (rule: CommentAutomationRule) => {
    setEditingId(rule.id);
    setPlatform(rule.platform);
    setName(rule.name);
    setAccountId(rule.socialAccountId);
    if (rule.postId) {
      setPostScope('specific');
      setPostId(rule.postId);
    } else {
      setPostScope('all');
      setPostId('');
    }
    setKeywords(rule.keywords.join(', '));
    setMatchType(rule.matchType);
    setEnablePrivateDm(rule.enablePrivateDm);
    setDmMessage(rule.dmMessage || '');
    setResourceName(rule.resourceName || '');
    setResourceLink(rule.resourceLink || '');
    setResourceMode('link');
    setUploadedFileName('');
    setEnablePublicReply(rule.enablePublicReply);
    setPublicReply(rule.publicReply || '');
    setEnabled(rule.enabled);
    setFeedback(null);
  };

  const handleUploadResource = async (file: File) => {
    setUploading(true);
    setFeedback(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await apiFetch<{ url: string; filename: string }>(
        '/inbox/automations/upload-resource',
        {
          method: 'POST',
          body: form,
        }
      );
      setResourceLink(res.url);
      setUploadedFileName(res.filename);
      if (!resourceName.trim()) {
        setResourceName(res.filename.replace(/\.[^.]+$/, ''));
      }
    } catch (err) {
      setFeedback({ type: 'error', text: (err as Error).message || 'Resource upload failed.' });
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (platform === 'YOUTUBE') {
      if (!name.trim() || !keywords.trim() || !ytReplyText.trim()) return;
      setSaving(true);
      try {
        await apiFetch('/inbox/rules', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            keyword: keywords.trim(),
            replyText: ytReplyText.trim(),
            platform: 'YOUTUBE',
            matchType: matchType === 'exact' ? 'contains' : 'contains',
          }),
        });
        resetForm();
        setFeedback({ type: 'success', text: 'YouTube public comment rule saved.' });
        await loadAll();
      } catch (err) {
        setFeedback({ type: 'error', text: (err as Error).message || 'Failed to save rule.' });
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!accountId) {
      setFeedback({ type: 'error', text: `Connect a ${platform} account first.` });
      return;
    }
    const kwList = keywords
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    if (kwList.length === 0) {
      setFeedback({ type: 'error', text: 'Enter at least one trigger keyword.' });
      return;
    }
    if (!enablePrivateDm && !enablePublicReply) {
      setFeedback({
        type: 'error',
        text: 'Enable at least one action: Private DM or Public Comment Reply.',
      });
      return;
    }

    setSaving(true);
    try {
      await apiFetch('/inbox/automations', {
        method: 'POST',
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          name: name.trim() || `Keyword: ${kwList[0]}`,
          platform,
          socialAccountId: accountId,
          postId: postScope === 'specific' && postId.trim() ? postId.trim() : undefined,
          keywords: kwList,
          matchType,
          enablePrivateDm,
          dmMessage: enablePrivateDm ? dmMessage.trim() : '',
          resourceName: enablePrivateDm ? resourceName.trim() : '',
          resourceLink: enablePrivateDm ? resourceLink.trim() : '',
          enablePublicReply,
          publicReply: enablePublicReply ? publicReply.trim() : '',
          enabled,
        }),
      });
      resetForm();
      setFeedback({
        type: 'success',
        text: editingId ? 'Automation rule updated.' : 'Automation rule created.',
      });
      await loadAll();
      onRuleChange?.();
    } catch (err) {
      setFeedback({ type: 'error', text: (err as Error).message || 'Failed to save rule.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRule = async (rule: CommentAutomationRule) => {
    setFeedback(null);
    try {
      await apiFetch(`/inbox/automations/${rule.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !rule.enabled }),
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: (err as Error).message || 'Failed to update rule.' });
    }
  };

  const handleTestRule = async (rule: CommentAutomationRule) => {
    setTestingId(rule.id);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        commentText: string;
        result: { dmSent: boolean; publicReplySent?: boolean; duplicate: boolean; reason?: string };
      }>(`/inbox/automations/${rule.id}/test`, { method: 'POST' });
      const parts = [
        `Matched "${res.commentText}"`,
        res.result.dmSent ? 'DM sent' : null,
        res.result.publicReplySent ? 'Public reply sent' : null,
        res.result.duplicate ? 'Already processed (duplicate prevented)' : null,
        res.result.reason ? res.result.reason : null,
      ].filter(Boolean);
      setFeedback({
        type: res.result.dmSent || res.result.publicReplySent ? 'success' : 'error',
        text: parts.join(' · '),
      });
      await loadAll();
      onRuleChange?.();
    } catch (err) {
      setFeedback({ type: 'error', text: (err as Error).message || 'Test failed.' });
    } finally {
      setTestingId(null);
    }
  };

  const handleDeleteRule = async (id: string) => {
    setFeedback(null);
    try {
      await apiFetch(`/inbox/automations/${id}`, { method: 'DELETE' });
      if (editingId === id) resetForm();
      await loadAll();
      onRuleChange?.();
    } catch (err) {
      setFeedback({ type: 'error', text: (err as Error).message || 'Failed to delete rule.' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--qs-text)] flex items-center gap-2">
              <Bot className="h-5 w-5 text-[var(--qs-accent)]" />
              Comment-to-DM &amp; Public Reply Automation
            </h2>
            <p className="mt-1 text-xs text-[var(--qs-text-secondary)]">
              Automatically send a private DM with a resource link and/or reply publicly when
              someone comments your trigger keyword on Instagram or Facebook.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--qs-divider)] px-2.5 py-1 text-[11px] font-medium text-[var(--qs-text-secondary)]">
            <span
              className={`h-2 w-2 rounded-full ${
                webhookConnected ? 'bg-emerald-500' : 'bg-amber-400'
              }`}
            />
            {webhookConnected ? 'Real-time Webhook Active' : 'Webhook Listening (/api/webhooks/meta)'}
          </div>
        </div>

        {feedback && (
          <div
            className={`rounded-lg border px-3 py-2 text-xs ${
              feedback.type === 'success'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-rose-300 bg-rose-50 text-rose-800'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">
                Rule Name *
              </label>
              <input
                required
                className="w-full rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-bg)] px-3 py-2 text-sm text-[var(--qs-text)]"
                placeholder="e.g. Send PPT Link"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">
                Platform *
              </label>
              <select
                className="w-full rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-bg)] px-3 py-2 text-sm text-[var(--qs-text)]"
                value={platform}
                onChange={(e) =>
                  setPlatform(e.target.value as 'INSTAGRAM' | 'FACEBOOK' | 'YOUTUBE')
                }
              >
                <option value="INSTAGRAM">Instagram (DM + Public Reply)</option>
                <option value="FACEBOOK">Facebook (DM + Public Reply)</option>
                <option value="YOUTUBE">YouTube (Public Comment Reply)</option>
              </select>
            </div>

            {platform !== 'YOUTUBE' && (
              <div>
                <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">
                  Connected Account *
                </label>
                <select
                  required
                  className="w-full rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-bg)] px-3 py-2 text-sm text-[var(--qs-text)]"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                >
                  {filteredAccounts.length === 0 && (
                    <option value="">No {platform} accounts connected</option>
                  )}
                  {filteredAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} {a.handle ? `(@${a.handle})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">
                Trigger Keywords (comma separated) *
              </label>
              <input
                required
                className="w-full rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-bg)] px-3 py-2 text-sm text-[var(--qs-text)]"
                placeholder="PPT, slides, link"
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
              />
            </div>

            {platform !== 'YOUTUBE' && (
              <div>
                <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">
                  Keyword Matching
                </label>
                <select
                  className="w-full rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-bg)] px-3 py-2 text-sm text-[var(--qs-text)]"
                  value={matchType}
                  onChange={(e) => setMatchType(e.target.value as 'contains' | 'exact')}
                >
                  <option value="contains">Contains keyword</option>
                  <option value="exact">Exact keyword match</option>
                </select>
              </div>
            )}
          </div>

          {platform !== 'YOUTUBE' ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">
                    Target Posts / Reels
                  </label>
                  <select
                    className="w-full rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-bg)] px-3 py-2 text-sm text-[var(--qs-text)]"
                    value={postScope}
                    onChange={(e) => setPostScope(e.target.value as 'all' | 'specific')}
                  >
                    <option value="all">All eligible posts &amp; reels</option>
                    <option value="specific">Specific post or reel</option>
                  </select>
                </div>

                {postScope === 'specific' && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">
                      Post / Reel ID
                    </label>
                    {posts.length > 0 ? (
                      <select
                        className="w-full rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-bg)] px-3 py-2 text-sm text-[var(--qs-text)]"
                        value={postId}
                        onChange={(e) => setPostId(e.target.value)}
                      >
                        <option value="">Select a recent post or enter ID below…</option>
                        {posts.map((p) => (
                          <option key={p.id} value={p.externalId}>
                            {(p.title || p.externalId).slice(0, 50)} ({p.externalId})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        className="w-full rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-bg)] px-3 py-2 text-sm text-[var(--qs-text)]"
                        placeholder="Paste Instagram Media ID or Facebook Post ID"
                        value={postId}
                        onChange={(e) => setPostId(e.target.value)}
                      />
                    )}
                  </div>
                )}
              </div>

              {/* Private DM Action */}
              <div className="rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-bg)] p-4 space-y-3">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="flex items-center gap-2 text-sm font-medium text-[var(--qs-text)]">
                    <Send className="h-4 w-4 text-[var(--qs-accent)]" />
                    Enable Private DM (Comment-to-DM)
                  </span>
                  <input
                    type="checkbox"
                    checked={enablePrivateDm}
                    onChange={(e) => setEnablePrivateDm(e.target.checked)}
                    className="h-4 w-4 accent-[var(--qs-accent)]"
                  />
                </label>

                {enablePrivateDm && (
                  <div className="space-y-3 pt-1">
                    <div>
                      <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">
                        Private DM Message *
                      </label>
                      <textarea
                        rows={2}
                        required={enablePrivateDm}
                        className="w-full rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-surface)] px-3 py-2 text-sm text-[var(--qs-text)]"
                        value={dmMessage}
                        onChange={(e) => setDmMessage(e.target.value)}
                      />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">
                          Resource Name (optional)
                        </label>
                        <input
                          className="w-full rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-surface)] px-3 py-2 text-sm text-[var(--qs-text)]"
                          placeholder="e.g. Q1 Strategy PPT, PDF Guide"
                          value={resourceName}
                          onChange={(e) => setResourceName(e.target.value)}
                        />
                      </div>

                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                          <label className="text-xs font-medium text-[var(--qs-text)]">
                            Resource URL / File (optional)
                          </label>
                          <div className="inline-flex rounded border border-[var(--qs-divider)] text-[11px]">
                            <button
                              type="button"
                              onClick={() => setResourceMode('link')}
                              className={`px-2 py-0.5 rounded-l ${
                                resourceMode === 'link'
                                  ? 'bg-[var(--qs-accent)] text-white'
                                  : 'text-[var(--qs-text-secondary)]'
                              }`}
                            >
                              <Link2 className="inline h-3 w-3 mr-1" />
                              Link
                            </button>
                            <button
                              type="button"
                              onClick={() => setResourceMode('upload')}
                              className={`px-2 py-0.5 rounded-r ${
                                resourceMode === 'upload'
                                  ? 'bg-[var(--qs-accent)] text-white'
                                  : 'text-[var(--qs-text-secondary)]'
                              }`}
                            >
                              <Upload className="inline h-3 w-3 mr-1" />
                              Upload
                            </button>
                          </div>
                        </div>

                        {resourceMode === 'link' ? (
                          <input
                            type="url"
                            className="w-full rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-surface)] px-3 py-2 text-sm text-[var(--qs-text)]"
                            placeholder="https://drive.google.com/... or https://..."
                            value={resourceLink}
                            onChange={(e) => setResourceLink(e.target.value)}
                          />
                        ) : (
                          <label className="flex items-center justify-between rounded-lg border border-dashed border-[var(--qs-divider)] bg-[var(--qs-surface)] px-3 py-2 text-xs cursor-pointer">
                            <span className="truncate text-[var(--qs-text-secondary)]">
                              {uploading
                                ? 'Uploading…'
                                : uploadedFileName || 'Choose PDF, PPT, DOC, ZIP…'}
                            </span>
                            <span className="text-[var(--qs-accent)] font-medium shrink-0 ml-2">
                              Browse
                            </span>
                            <input
                              type="file"
                              accept=".pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.zip"
                              className="hidden"
                              disabled={uploading}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = '';
                                if (f) void handleUploadResource(f);
                              }}
                            />
                          </label>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Public Comment Reply Action */}
              <div className="rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-bg)] p-4 space-y-3">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="flex items-center gap-2 text-sm font-medium text-[var(--qs-text)]">
                    <MessageSquare className="h-4 w-4 text-[var(--qs-accent)]" />
                    Enable Public Comment Reply
                  </span>
                  <input
                    type="checkbox"
                    checked={enablePublicReply}
                    onChange={(e) => setEnablePublicReply(e.target.checked)}
                    className="h-4 w-4 accent-[var(--qs-accent)]"
                  />
                </label>

                {enablePublicReply && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">
                      Public Reply Message *
                    </label>
                    <input
                      required={enablePublicReply}
                      className="w-full rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-surface)] px-3 py-2 text-sm text-[var(--qs-text)]"
                      placeholder="Thanks for commenting! Check your DM for the PPT."
                      value={publicReply}
                      onChange={(e) => setPublicReply(e.target.value)}
                    />
                    {enablePrivateDm && (
                      <p className="mt-1 text-[11px] text-[var(--qs-text-secondary)]">
                        Published automatically only after the private DM is accepted by Meta.
                      </p>
                    )}
                  </div>
                )}
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--qs-text)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[var(--qs-accent)]"
                />
                Enable this automation immediately
              </label>
            </>
          ) : (
            <div>
              <label className="block text-xs font-medium text-[var(--qs-text)] mb-1">
                Public Comment Reply *
              </label>
              <input
                required
                className="w-full rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-bg)] px-3 py-2 text-sm text-[var(--qs-text)]"
                placeholder="Thanks for commenting on YouTube!"
                value={ytReplyText}
                onChange={(e) => setYtReplyText(e.target.value)}
              />
              <p className="mt-1 text-[11px] text-[var(--qs-text-secondary)]">
                YouTube supports public comment replies only (private DMs are not available via YouTube API).
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--qs-accent)] px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              {editingId ? <CheckCircle2 className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {saving
                ? 'Saving…'
                : editingId
                  ? 'Save Changes'
                  : 'Create Automation Rule'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--qs-divider)] px-3 py-2 text-xs font-medium text-[var(--qs-text)]"
              >
                <X className="h-3.5 w-3.5" />
                Cancel Edit
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Saved Comment-to-DM Rules */}
      <div className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4 sm:p-5 space-y-3">
        <h3 className="text-sm font-semibold text-[var(--qs-text)]">
          Comment-to-DM &amp; Reply Rules ({rules.length})
        </h3>
        {rules.length === 0 ? (
          <p className="text-xs text-[var(--qs-text-secondary)]">
            No Instagram or Facebook Comment-to-DM rules created yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {rules.map((r) => (
              <div
                key={r.id}
                className="rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-bg)] p-3.5 flex flex-wrap items-start justify-between gap-3"
              >
                <div className="space-y-1 text-xs min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[var(--qs-text)]">{r.name}</span>
                    <span className="rounded px-1.5 py-0.5 text-[10px] font-medium bg-[var(--qs-accent-soft)] text-[var(--qs-accent)]">
                      {r.platform}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        r.enabled
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {r.enabled ? 'Active' : 'Paused'}
                    </span>
                    <span className="text-[11px] text-[var(--qs-text-secondary)]">
                      {r.postId ? `Post: ${r.postId}` : 'All eligible posts'}
                    </span>
                  </div>
                  <p className="text-[var(--qs-text-secondary)]">
                    Keywords: <strong className="text-[var(--qs-text)]">{r.keywords.join(', ')}</strong> ({r.matchType})
                  </p>
                  {r.enablePrivateDm && (
                    <p className="text-[var(--qs-text-secondary)]">
                      DM: {r.dmMessage}
                      {r.resourceLink && (
                        <>
                          {' '}
                          ·{' '}
                          <a
                            href={r.resourceLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[var(--qs-accent)] hover:underline inline-flex items-center gap-0.5"
                          >
                            {r.resourceName || 'Resource Link'}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </>
                      )}
                    </p>
                  )}
                  {r.enablePublicReply && r.publicReply && (
                    <p className="text-[var(--qs-text-secondary)]">Public Reply: {r.publicReply}</p>
                  )}
                  <p className="text-[11px] text-[var(--qs-text-secondary)]">
                    Matches: {r.stats?.totalMatches || 0} · DMs Sent: {r.stats?.dmsSent || 0} ·
                    Public Replies: {r.stats?.publicRepliesSent || 0} · Failed:{' '}
                    {r.stats?.dmFailed || 0}
                  </p>
                  {r.stats?.lastError && (
                    <p className="text-rose-600 font-medium">Last Error: {r.stats.lastError}</p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    title={r.enabled ? 'Disable rule' : 'Enable rule'}
                    onClick={() => void handleToggleRule(r)}
                    className="rounded-md border border-[var(--qs-divider)] p-1.5 text-[var(--qs-text-secondary)] hover:text-[var(--qs-text)]"
                  >
                    <Power className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Edit rule"
                    onClick={() => startEdit(r)}
                    className="rounded-md border border-[var(--qs-divider)] p-1.5 text-[var(--qs-text-secondary)] hover:text-[var(--qs-text)]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Test against recent inbox comment"
                    disabled={testingId === r.id}
                    onClick={() => void handleTestRule(r)}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--qs-divider)] px-2 py-1 text-[11px] font-medium text-[var(--qs-text)] hover:bg-[var(--qs-raised)] disabled:opacity-50"
                  >
                    <Play className="h-3 w-3" />
                    {testingId === r.id ? 'Testing…' : 'Test'}
                  </button>
                  <button
                    type="button"
                    title="Delete rule"
                    onClick={() => void handleDeleteRule(r.id)}
                    className="rounded-md border border-[var(--qs-divider)] p-1.5 text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {ytRules.length > 0 && (
          <div className="pt-3 border-t border-[var(--qs-divider)] space-y-2">
            <h4 className="text-xs font-semibold text-[var(--qs-text-secondary)] uppercase tracking-wide">
              YouTube Public Reply Rules ({ytRules.length})
            </h4>
            {ytRules.map((rule) => (
              <div
                key={rule.id}
                className="rounded-lg border border-[var(--qs-divider)] bg-[var(--qs-bg)] p-3 flex items-center justify-between gap-3 text-xs"
              >
                <div>
                  <span className="font-semibold text-[var(--qs-text)]">{rule.name}</span>
                  <p className="text-[var(--qs-text-secondary)]">
                    Keywords: {rule.conditions.keywords?.join(', ')} · Reply: {rule.actionConfig.replyText}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/inbox/rules/${rule.id}`, { method: 'DELETE' });
                    await loadAll();
                  }}
                  className="text-rose-600 p-1"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
