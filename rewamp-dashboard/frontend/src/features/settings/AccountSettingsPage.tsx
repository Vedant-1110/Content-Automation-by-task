import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Bot,
  Briefcase,
  Building2,
  Calendar,
  Compass,
  ExternalLink,
  Layers,
  Link2,
  Mail,
  Palette,
  RefreshCw,
  Save,
  Shield,
  Sparkles,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { apiFetch, setStoredToken } from '../../lib/api';
import { useDashboard } from '../../providers/dashboard';
import { ScoutingLoader } from '../../components/ui/ScoutingLoader';

interface ProfileResponse {
  user: {
    id: string;
    email: string;
    name: string;
    role: string;
    isActive: boolean;
    hasGoogleLogin: boolean;
    createdAt: string;
    updatedAt: string;
  };
  workspace: {
    id: string;
    name: string;
    createdAt: string;
  } | null;
  preferences: Record<string, unknown> | null;
  topics: Record<string, unknown> | null;
  brandKit: {
    brandName: string;
    primaryColor: string;
    secondaryColor: string;
    fontFamily: string;
    voice: string;
  } | null;
  nicheBrief: {
    version: number;
    category: string;
    painPoint: string;
    persona: string;
    positioningStatement: string;
    pillars: Array<{
      id: string;
      name: string;
      description?: string | null;
      targetSharePercent: number;
    }>;
  } | null;
  accounts: Array<{
    id: string;
    platform: string;
    connectionType: string;
    name: string;
    handle: string | null;
    avatarUrl: string | null;
    status: string;
    followerCount: number;
    lastSyncedAt: string | null;
  }>;
}

const formatLabel = (val: unknown): string => {
  if (val === null || val === undefined || val === '') return 'Not set';
  if (typeof val === 'boolean') return val ? 'Enabled' : 'Disabled';
  if (Array.isArray(val)) return val.length ? val.map((v) => String(v).replace(/_/g, ' ')).join(', ') : 'Not set';
  return String(val).replace(/_/g, ' ');
};

export function AccountSettingsPage() {
  const { session, refreshSession } = useDashboard();
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editWorkspaceName, setEditWorkspaceName] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);

  const [confirmation, setConfirmation] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replyMode, setReplyMode] = useState('auto_faq_review_rest');
  const [replyTone, setReplyTone] = useState('match_brand');
  const [savingReplySettings, setSavingReplySettings] = useState(false);
  const [replySettingsMessage, setReplySettingsMessage] = useState<string | null>(null);
  const [notifPrefs, setNotifPrefs] = useState({
    inAppAlerts: true,
    emailAlerts: true,
    weeklyDigest: true,
    frequency: 'instant' as 'instant' | 'daily' | 'weekly',
    categories: {
      content: true,
      publishing: true,
      inbox: true,
      accounts: true,
      trends: true,
    },
  });
  const [savingNotifPrefs, setSavingNotifPrefs] = useState(false);
  const [notifPrefsMsg, setNotifPrefsMsg] = useState<string | null>(null);
  const [rules, setRules] = useState<Array<{ id: string; name: string; platform: string; conditions: { keywords?: string[] }; actionConfig: { replyText?: string } }>>([]);
  const [ruleName, setRuleName] = useState('');
  const [ruleKeywords, setRuleKeywords] = useState('');
  const [ruleReply, setRuleReply] = useState('');
  const [rulePlatform, setRulePlatform] = useState('YOUTUBE');
  const confirmed = confirmation === 'DELETE MY ACCOUNT';

  const loadProfile = useCallback(async () => {
    setLoadingProfile(true);
    setProfileError(null);
    try {
      const data = await apiFetch<ProfileResponse>('/auth/profile');
      setProfile(data);
      setEditName(data.user.name || '');
      setEditWorkspaceName(data.workspace?.name || '');
      const prefs = data.preferences || {};
      if (typeof prefs.smartInboxReplyMode === 'string') {
        setReplyMode(prefs.smartInboxReplyMode);
      }
      if (typeof prefs.replyTone === 'string') {
        setReplyTone(prefs.replyTone);
      }
    } catch (err) {
      setProfileError((err as Error).message || 'Could not load profile');
    } finally {
      setLoadingProfile(false);
    }
  }, []);

  const loadRules = useCallback(async () => {
    try {
      const response = await apiFetch<{ rules: typeof rules }>('/inbox/rules');
      setRules(response.rules);
    } catch {
      // Rules are optional; keep the settings page usable if none exist yet.
    }
  }, []);

  useEffect(() => {
    void loadProfile();
    void loadRules();
    void apiFetch<{ preferences?: typeof notifPrefs }>('/notifications/preferences')
      .then((res) => {
        if (res.preferences) setNotifPrefs(res.preferences);
      })
      .catch(() => {});
  }, [loadProfile, loadRules]);

  const saveNotifPreferences = async () => {
    setSavingNotifPrefs(true);
    setNotifPrefsMsg(null);
    try {
      const res = await apiFetch<{ preferences?: typeof notifPrefs }>('/notifications/preferences', {
        method: 'PUT',
        body: JSON.stringify(notifPrefs),
      });
      if (res.preferences) setNotifPrefs(res.preferences);
      setNotifPrefsMsg('Notification preferences saved.');
    } catch (err) {
      setNotifPrefsMsg((err as Error).message || 'Could not save notification preferences.');
    } finally {
      setSavingNotifPrefs(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg(null);
    setProfileError(null);
    try {
      await apiFetch('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          workspaceName: editWorkspaceName.trim(),
        }),
      });
      await Promise.all([loadProfile(), refreshSession()]);
      setProfileMsg('Profile updated.');
    } catch (err) {
      setProfileError((err as Error).message || 'Failed to update profile');
    } finally {
      setSavingProfile(false);
    }
  };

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

  const prefs = profile?.preferences || null;
  const topics = profile?.topics || null;
  const initials = (profile?.user.name || (session.status === 'authenticated' ? session.user.name : 'U'))
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const topicPlans = Array.isArray(topics?.topicPlans)
    ? (topics.topicPlans as Array<{ title?: string; platform?: string; format?: string; priority?: string; notes?: string }>)
    : [];

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <UserIcon className="h-6 w-6 text-indigo-600" />
            Creator Profile &amp; Settings
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            View your full creator profile, preferences, topics, brand kit, niche brief, connected channels, and workspace settings.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loadingProfile}
            onClick={() => void loadProfile()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loadingProfile ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <Link
            to="/onboarding"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium"
          >
            <Sparkles className="h-4 w-4" />
            Edit Onboarding Profile
          </Link>
        </div>
      </div>

      {loadingProfile && (
        <ScoutingLoader
          active={loadingProfile}
          accent="indigo"
          title="Loading your full creator profile"
          stages={[
            'Fetching account & workspace details...',
            'Loading creator preferences, topics & niche brief...',
            'Syncing brand kit & connected social profiles...',
          ]}
        />
      )}

      {profileError && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300">
          {profileError}
        </div>
      )}

      {profile && (
        <>
          {/* 1. Identity & Workspace Overview */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="h-14 w-14 rounded-2xl bg-indigo-600 text-white flex items-center justify-center text-lg font-bold shrink-0">
                  {initials || 'CR'}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                      {profile.user.name}
                    </h2>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                      <Shield className="h-3 w-3" />
                      {profile.user.role}
                    </span>
                    {profile.user.hasGoogleLogin && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                        Google Linked
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Mail className="h-3.5 w-3.5" /> {profile.user.email}
                    </span>
                    {profile.workspace && (
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="h-3.5 w-3.5" /> {profile.workspace.name}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" /> Joined {new Date(profile.user.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <form onSubmit={handleSaveProfile} className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-slate-100 dark:border-slate-800 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Display Name
                </label>
                <input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  minLength={2}
                  required
                  className="input"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Workspace Name
                </label>
                <input
                  value={editWorkspaceName}
                  onChange={(e) => setEditWorkspaceName(e.target.value)}
                  minLength={2}
                  required
                  className="input"
                />
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  {savingProfile ? 'Saving...' : 'Save Profile'}
                </button>
                {profileMsg && (
                  <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">{profileMsg}</span>
                )}
              </div>
            </form>
          </section>

          {/* 2. Creator & Brand Profile (Onboarding Preferences) */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Briefcase className="h-4 w-4 text-indigo-600" />
                  Creator &amp; Brand Profile
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Saved onboarding preferences used across AI Script Studio, Trend Discovery, and Thumbnails.
                </p>
              </div>
              <Link to="/onboarding" className="text-xs font-medium text-indigo-600 hover:underline inline-flex items-center gap-1">
                Update Preferences <ExternalLink className="h-3 w-3" />
              </Link>
            </div>

            {!prefs ? (
              <div className="p-5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  You haven&apos;t completed your Creator Onboarding preferences yet.
                </p>
                <Link
                  to="/onboarding"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium"
                >
                  Complete Onboarding Form
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-sm">
                <ProfileField label="Full Name" value={formatLabel(prefs.fullName)} />
                <ProfileField label="Account Type" value={formatLabel(prefs.accountType)} />
                <ProfileField label="Country / Timezone" value={`${formatLabel(prefs.country)} · ${formatLabel(prefs.timezone)}`} />
                <ProfileField label="Brand Name" value={formatLabel(prefs.brandName)} />
                <ProfileField label="Main Niche" value={formatLabel(prefs.mainNiche)} />
                <ProfileField label="Industry" value={formatLabel(prefs.industry)} />
                <ProfileField label="Languages" value={formatLabel(prefs.contentLanguages)} />
                <ProfileField label="Brand Voice" value={formatLabel(prefs.brandVoice)} />
                <ProfileField label="Target Audience" value={formatLabel(prefs.audienceDescription)} />
                <ProfileField label="Audience Age & Location" value={`${formatLabel(prefs.audienceAgeRanges)} (${formatLabel(prefs.audienceLocation)})`} />
                <ProfileField label="Primary Goals" value={formatLabel(prefs.goals)} />
                <ProfileField label="Target Platforms" value={formatLabel(prefs.platforms)} />
                <ProfileField label="Posting Frequency" value={formatLabel(prefs.postingFrequency)} />
                <ProfileField label="Best Posting Times" value={formatLabel(prefs.bestPostingTimes)} />
                <ProfileField label="Preferred Formats & Length" value={`${formatLabel(prefs.preferredFormats)} · ${formatLabel(prefs.preferredVideoLength)}`} />
                <ProfileField label="Alerts" value={`Email: ${formatLabel(prefs.emailAlerts)} · Digest: ${formatLabel(prefs.weeklyDigest)}`} />
                {Boolean(prefs.shortBio) && (
                  <div className="sm:col-span-2 lg:col-span-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                    <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400 block">Short Bio</span>
                    <p className="text-sm text-slate-800 dark:text-slate-200 mt-0.5">{String(prefs.shortBio)}</p>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 3. Interests, Tracked Keywords & Topic Strategy */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Compass className="h-4 w-4 text-indigo-600" />
                  Content Interests &amp; Topic Strategy
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Interests, tracked keywords, and planned content ideas from onboarding.
                </p>
              </div>
              <Link to="/onboarding" className="text-xs font-medium text-indigo-600 hover:underline inline-flex items-center gap-1">
                Edit Topics <ExternalLink className="h-3 w-3" />
              </Link>
            </div>

            {!topics ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">No topic preferences saved yet.</p>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-sm">
                  <ProfileField label="Interests" value={formatLabel(topics.interests)} />
                  <ProfileField label="Custom Topics" value={formatLabel(topics.customTopics)} />
                  <ProfileField label="Tracked Keywords" value={formatLabel(topics.keywordsToTrack)} />
                  <ProfileField label="Trend Sources" value={formatLabel(topics.trendSources)} />
                  <ProfileField label="Trend Window" value={formatLabel(topics.trendWindow)} />
                  <ProfileField label="Topics to Avoid" value={formatLabel(topics.topicsToAvoid)} />
                </div>

                {topicPlans.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Planned Content Topics ({topicPlans.length})</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {topicPlans.map((tp, idx) => (
                        <div key={idx} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-slate-900 dark:text-white truncate">{tp.title || 'Untitled topic'}</span>
                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 capitalize">
                              {tp.priority || 'medium'}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 mt-1 capitalize">
                            {tp.platform} · {tp.format}
                            {tp.notes ? ` — ${tp.notes}` : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 4. Niche Brief & Brand Kit Snapshot */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Layers className="h-4 w-4 text-indigo-600" />
                  Active Niche Brief {profile.nicheBrief ? `(v${profile.nicheBrief.version})` : ''}
                </h2>
                <Link to="/dashboard/niches" className="text-xs font-medium text-indigo-600 hover:underline">
                  Manage Brief →
                </Link>
              </div>
              {!profile.nicheBrief ? (
                <p className="text-sm text-slate-500">No Niche Brief saved yet. Create one in Niche Brief or Automation Center.</p>
              ) : (
                <div className="space-y-3 text-sm">
                  <ProfileField label="Category" value={profile.nicheBrief.category} />
                  <ProfileField label="Positioning Statement" value={profile.nicheBrief.positioningStatement} />
                  <ProfileField label="Audience Persona" value={profile.nicheBrief.persona} />
                  <ProfileField label="Pain Point" value={profile.nicheBrief.painPoint} />
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-slate-500">Content Pillars</span>
                    <div className="flex flex-wrap gap-2">
                      {profile.nicheBrief.pillars.map((p) => (
                        <span
                          key={p.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-xs font-medium"
                        >
                          {p.name} ({p.targetSharePercent}%)
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Palette className="h-4 w-4 text-indigo-600" />
                  Brand Kit &amp; Connected Channels
                </h2>
                <Link to="/dashboard/accounts" className="text-xs font-medium text-indigo-600 hover:underline inline-flex items-center gap-1">
                  <Link2 className="h-3.5 w-3.5" /> Manage Accounts
                </Link>
              </div>

              {profile.brandKit && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">{profile.brandKit.brandName}</span>
                    <span className="text-slate-500">{profile.brandKit.fontFamily}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-3.5 w-3.5 rounded-full border" style={{ backgroundColor: profile.brandKit.primaryColor }} />
                      Primary: {profile.brandKit.primaryColor}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-3.5 w-3.5 rounded-full border" style={{ backgroundColor: profile.brandKit.secondaryColor }} />
                      Secondary: {profile.brandKit.secondaryColor}
                    </span>
                  </div>
                  <div className="text-slate-500">Voice: {profile.brandKit.voice}</div>
                </div>
              )}

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                  Connected Social Accounts ({profile.accounts.length})
                </div>
                {profile.accounts.length === 0 ? (
                  <p className="text-sm text-slate-500">No social accounts connected yet.</p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {profile.accounts.map((acc) => (
                      <div
                        key={acc.id}
                        className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 dark:text-white truncate">{acc.name}</div>
                          <div className="text-xs text-slate-500 truncate">
                            {acc.platform} {acc.handle ? `· ${acc.handle}` : ''} · {acc.followerCount.toLocaleString()} followers
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${acc.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-amber-100 text-amber-700'}`}>
                          {acc.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        </>
      )}

      {/* Fallback minimal account box if profile failed to load */}
      {!profile && !loadingProfile && session.status === 'authenticated' && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Account</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">Signed in as {session.user.email}</p>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Bell className="h-5 w-5 text-indigo-600 mt-0.5" />
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Notification preferences</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Choose which real-time alerts appear in your bell feed and which are sent by email.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
          <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2.5 cursor-pointer">
            <span>In-app notifications</span>
            <input
              type="checkbox"
              checked={notifPrefs.inAppAlerts}
              onChange={(e) => setNotifPrefs((p) => ({ ...p, inAppAlerts: e.target.checked }))}
              className="accent-indigo-600"
            />
          </label>
          <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2.5 cursor-pointer">
            <span>Email alerts</span>
            <input
              type="checkbox"
              checked={notifPrefs.emailAlerts}
              onChange={(e) => setNotifPrefs((p) => ({ ...p, emailAlerts: e.target.checked }))}
              className="accent-indigo-600"
            />
          </label>
          <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2.5 cursor-pointer">
            <span>Weekly digest</span>
            <input
              type="checkbox"
              checked={notifPrefs.weeklyDigest}
              onChange={(e) => setNotifPrefs((p) => ({ ...p, weeklyDigest: e.target.checked }))}
              className="accent-indigo-600"
            />
          </label>
          <label className="block rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs">
            <span className="text-slate-500 block mb-1">Email frequency</span>
            <select
              value={notifPrefs.frequency}
              onChange={(e) =>
                setNotifPrefs((p) => ({
                  ...p,
                  frequency: e.target.value as 'instant' | 'daily' | 'weekly',
                }))
              }
              className="w-full bg-transparent text-sm font-medium focus:outline-none"
            >
              <option value="instant">Instant alerts</option>
              <option value="daily">Daily summary</option>
              <option value="weekly">Weekly digest only</option>
            </select>
          </label>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Categories</p>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
            {(
              [
                ['content', 'Scripts & thumbnails'],
                ['publishing', 'Publishing & schedule'],
                ['inbox', 'Smart Inbox & DM rules'],
                ['accounts', 'Account sync & auth'],
                ['trends', 'Trend updates'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-2 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={notifPrefs.categories[key]}
                  onChange={(e) =>
                    setNotifPrefs((p) => ({
                      ...p,
                      categories: { ...p.categories, [key]: e.target.checked },
                    }))
                  }
                  className="accent-indigo-600"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void saveNotifPreferences()}
            disabled={savingNotifPrefs}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium disabled:opacity-50"
          >
            {savingNotifPrefs ? 'Saving...' : 'Save notification preferences'}
          </button>
          {notifPrefsMsg && (
            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">{notifPrefsMsg}</span>
          )}
        </div>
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

function ProfileField({ label, value }: { label: string; value: string }) {
  return (
    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70">
      <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400 block">{label}</span>
      <span className="text-sm text-slate-900 dark:text-slate-100 mt-0.5 block break-words">{value}</span>
    </div>
  );
}
