import { useState } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { apiFetch, setStoredToken } from '../../lib/api';
import { useDashboard } from '../../providers/dashboard';

export function AccountSettingsPage() {
  const { session } = useDashboard();
  const [confirmation, setConfirmation] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmed = confirmation === 'DELETE MY ACCOUNT';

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
