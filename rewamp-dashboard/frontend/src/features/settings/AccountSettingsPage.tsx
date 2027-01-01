import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Briefcase,
  Calendar,
  ChevronRight,
  ExternalLink,
  FileText,
  Mail,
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
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);

  const [confirmation, setConfirmation] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
  const confirmed = confirmation === 'DELETE MY ACCOUNT';

  const loadProfile = useCallback(async () => {
    setLoadingProfile(true);
    setProfileError(null);
    try {
      const data = await apiFetch<ProfileResponse>('/auth/profile');
      setProfile(data);
      setEditName(data.user.name || '');
    } catch (err) {
      setProfileError((err as Error).message || 'Could not load profile');
    } finally {
      setLoadingProfile(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
    void apiFetch<{ preferences?: typeof notifPrefs }>('/notifications/preferences')
      .then((res) => {
        if (res.preferences) setNotifPrefs(res.preferences);
      })
      .catch(() => {});
  }, [loadProfile]);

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
  const initials = (profile?.user.name || (session.status === 'authenticated' ? session.user.name : 'U'))
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <UserIcon className="h-6 w-6 text-indigo-600" />
            Creator Profile &amp; Settings
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            View your creator profile, preferences, notification settings, and account settings.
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
            'Loading creator preferences...',
            'Loading notification settings...',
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
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3 sm:gap-4 min-w-0">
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
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" /> Joined {new Date(profile.user.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <form onSubmit={handleSaveProfile} className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-slate-100 dark:border-slate-800 items-end">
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
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Briefcase className="h-4 w-4 text-indigo-600" />
                  Creator Profile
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
                <ProfileField label="Country" value={formatLabel(prefs.country)} />
                <ProfileField label="Content Language" value={formatLabel(prefs.contentLanguages)} />
                <ProfileField label="Active Niche" value={formatLabel(prefs.mainNiche)} />
                <ProfileField
                  label="Notification Preferences"
                  value={prefs.emailAlerts || prefs.inAppAlerts ? 'Enabled' : 'Disabled'}
                />
              </div>
            )}
          </section>
        </>
      )}

      {/* Fallback minimal account box if profile failed to load */}
      {!profile && !loadingProfile && session.status === 'authenticated' && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Account</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">Signed in as {session.user.email}</p>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-4">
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
          <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2.5 text-xs">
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

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Legal &amp; Privacy</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Review Crevo&apos;s privacy policy, terms of service, and data deletion instructions.
          </p>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800 border-2 border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <Link
            to="/privacy-policy"
            className="flex items-center justify-between gap-4 p-4 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
          >
            <div className="flex items-start gap-3 min-w-0">
              <Shield className="h-5 w-5 text-indigo-600 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 dark:text-white">Privacy Policy</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Learn how Crevo collects, uses, stores, and protects your personal information.
                </p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
          </Link>

          <Link
            to="/terms"
            className="flex items-center justify-between gap-4 p-4 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
          >
            <div className="flex items-start gap-3 min-w-0">
              <FileText className="h-5 w-5 text-indigo-600 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 dark:text-white">Terms of Service</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Review the terms and conditions for using Crevo.
                </p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
          </Link>

          <Link
            to="/data-deletion"
            className="flex items-center justify-between gap-4 p-4 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
          >
            <div className="flex items-start gap-3 min-w-0">
              <Trash2 className="h-5 w-5 text-indigo-600 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 dark:text-white">Data Deletion</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Learn how to request deletion of your account and personal data.
                </p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
          </Link>
        </div>
      </section>

      <section className="rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/60 dark:bg-rose-950/20 p-4 sm:p-6">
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
