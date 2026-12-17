import { useEffect, useState } from 'react';
import { AlertTriangle, Bot, Trash2 } from 'lucide-react';
import { apiFetch, setStoredToken } from '../../lib/api';
import { useDashboard } from '../../providers/dashboard';

export function AccountSettingsPage() {
  const { session } = useDashboard();
  const [confirmation, setConfirmation] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replyMode, setReplyMode] = useState('auto_faq_review_rest');
  const [replyTone, setReplyTone] = useState('match_brand');
  const [savingReplySettings, setSavingReplySettings] = useState(false);
  const [replySettingsMessage, setReplySettingsMessage] = useState<string | null>(null);
  const [rules, setRules] = useState<Array<{ id: string; name: string; platform: string; conditions: { keywords?: string[] }; actionConfig: { replyText?: string } }>>([]);
  const [ruleName, setRuleName] = useState('');
  const [ruleKeywords, setRuleKeywords] = useState('');
  const [ruleReply, setRuleReply] = useState('');
  const [rulePlatform, setRulePlatform] = useState('YOUTUBE');
  const confirmed = confirmation === 'DELETE MY ACCOUNT';

  useEffect(() => {
    void apiFetch<{ data?: { smartInboxReplyMode?: string; replyTone?: string } | null }>('/onboarding/preferences')
      .then((response) => {
        setReplyMode(response.data?.smartInboxReplyMode || 'auto_faq_review_rest');
        setReplyTone(response.data?.replyTone || 'match_brand');
      })
      .catch(() => undefined);
  }, []);

  const loadRules = async () => {
    try {
      const response = await apiFetch<{ rules: typeof rules }>('/inbox/rules');
      setRules(response.rules);
    } catch {
      // Rules are optional; keep the settings page usable if none exist yet.
    }
  };

  useEffect(() => { void loadRules(); }, []);

  const saveReplySettings = async () => {
    setSavingReplySettings(true);
    setReplySettingsMessage(null);
    try {
      const current = await apiFetch<{ data?: Record<string, unknown> | null }>('/onboarding/preferences');
      await apiFetch('/onboarding/preferences', {
        method: 'PUT',
        body: JSON.stringify({
          ...(current.data || {}),
          smartInboxReplyMode: replyMode,
          replyTone,
        }),
      });
      setReplySettingsMessage('Smart Inbox reply settings saved.');
    } catch (err) {
      setReplySettingsMessage((err as Error).message || 'Could not save reply settings.');
    } finally {
      setSavingReplySettings(false);
    }
  };

  const addRule = async () => {
    if (!ruleName.trim() || !ruleKeywords.trim() || !ruleReply.trim()) return;
    await apiFetch('/inbox/rules', {
      method: 'POST',
      body: JSON.stringify({ name: ruleName, keyword: ruleKeywords, replyText: ruleReply, platform: rulePlatform }),
    });
    setRuleName('');
    setRuleKeywords('');
    setRuleReply('');
    await loadRules();
  };

  const removeRule = async (id: string) => {
    await apiFetch(`/inbox/rules/${id}`, { method: 'DELETE' });
    setRules((current) => current.filter((rule) => rule.id !== id));
  };

  const deleteAccount = async () => {
    if (!confirmed || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await apiFetch('/auth/account', {
        method: 'DELETE',
        body: JSON.stringify({ confirmation }),
      });
      setStoredToken(null);
      window.location.assign('/login?deleted=1');
    } catch (err) {
      setError((err as Error).message || 'Unable to delete your account');
      setDeleting(false);
    }
  };

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Profile &amp; Settings</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Manage your account and workspace preferences.</p>
      </div>

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">Account</h2>
        {session.status === 'authenticated' && <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">Signed in as {session.user.email}</p>}
      </section>

      <section className="rounded-2xl border border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/50 dark:bg-indigo-950/20 p-6">
        <div className="flex items-start gap-3">
          <Bot className="h-5 w-5 text-indigo-600 mt-0.5" />
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Smart Inbox automatic replies</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">Rules are applied first. AI replies then follow this setting whenever a new comment is synced.</p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
          <label className="text-sm font-medium text-slate-800 dark:text-slate-200">
            Reply mode
            <select value={replyMode} onChange={(event) => setReplyMode(event.target.value)} className="mt-1.5 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm">
              <option value="review_every">Review every reply</option>
              <option value="auto_faq_review_rest">Auto-send FAQs and review the rest</option>
              <option value="send_all">Send all automatically</option>
              <option value="no_ai_replies">No AI replies (rules still work)</option>
            </select>
          </label>
          <label className="text-sm font-medium text-slate-800 dark:text-slate-200">
            Reply tone
            <select value={replyTone} onChange={(event) => setReplyTone(event.target.value)} className="mt-1.5 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm">
              <option value="match_brand">Match brand voice</option>
              <option value="warm_friendly">Warm &amp; friendly</option>
              <option value="concise_helpful">Concise &amp; helpful</option>
              <option value="professional">Professional</option>
              <option value="playful">Playful</option>
            </select>
          </label>
        </div>
        <div className="flex items-center gap-3 mt-4">
          <button type="button" onClick={() => void saveReplySettings()} disabled={savingReplySettings} className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium disabled:opacity-50">
            {savingReplySettings ? 'Saving...' : 'Save reply settings'}
          </button>
          {replySettingsMessage && <span className="text-sm text-slate-600 dark:text-slate-300">{replySettingsMessage}</span>}
        </div>
        <div className="mt-6 pt-5 border-t border-indigo-200 dark:border-indigo-900/70">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Rule-based replies</h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">Use comma-separated keywords. Matching rules send their predefined reply before AI is considered.</p>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2 mt-3">
            <input value={ruleName} onChange={(event) => setRuleName(event.target.value)} placeholder="Rule name" className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
            <input value={ruleKeywords} onChange={(event) => setRuleKeywords(event.target.value)} placeholder="Keywords: price, cost" className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
            <input value={ruleReply} onChange={(event) => setRuleReply(event.target.value)} placeholder="Automatic reply" className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
            <div className="flex gap-2">
              <select value={rulePlatform} onChange={(event) => setRulePlatform(event.target.value)} className="min-w-0 flex-1 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm">
                <option value="YOUTUBE">YouTube</option>
                <option value="FACEBOOK">Facebook</option>
                <option value="INSTAGRAM">Instagram</option>
                <option value="LINKEDIN">LinkedIn</option>
              </select>
              <button type="button" onClick={() => void addRule()} className="px-3 py-2 rounded-lg bg-slate-900 dark:bg-white dark:text-slate-900 text-white text-sm font-medium">Add</button>
            </div>
          </div>
          {rules.length > 0 && <div className="mt-3 space-y-2">
            {rules.map((rule) => <div key={rule.id} className="flex items-center justify-between gap-3 rounded-lg border border-indigo-100 dark:border-indigo-900/60 bg-white/70 dark:bg-slate-900/60 px-3 py-2 text-xs">
              <span className="min-w-0"><strong>{rule.name}</strong> · {rule.platform} · {(rule.conditions?.keywords || []).join(', ')} → {rule.actionConfig?.replyText}</span>
              <button type="button" onClick={() => void removeRule(rule.id)} className="text-rose-600 hover:underline shrink-0">Delete</button>
            </div>)}
          </div>}
        </div>
      </section>

      <section className="rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/60 dark:bg-rose-950/20 p-6">
        <div className="flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-rose-600 mt-0.5" />
          <div>
            <h2 className="text-base font-semibold text-rose-900 dark:text-rose-200">Delete account</h2>
            <p className="text-sm text-rose-800/80 dark:text-rose-300/80 mt-1">This permanently deletes your account, workspace, connected accounts, tokens, content, and analytics. This action cannot be undone.</p>
          </div>
        </div>
        <div className="mt-5 max-w-md">
          <label className="block text-xs font-medium text-rose-900 dark:text-rose-200 mb-1.5">Type DELETE MY ACCOUNT to confirm</label>
          <input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="DELETE MY ACCOUNT" className="w-full px-3 py-2 text-sm rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500" />
        </div>
        {error && <p className="mt-3 text-sm text-rose-700 dark:text-rose-300">{error}</p>}
        <button type="button" onClick={() => void deleteAccount()} disabled={!confirmed || deleting} className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed">
          <Trash2 className="h-4 w-4" />{deleting ? 'Deleting account...' : 'Delete my account'}
        </button>
      </section>
    </div>
  );
}
