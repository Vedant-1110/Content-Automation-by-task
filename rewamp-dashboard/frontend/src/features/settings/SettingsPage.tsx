import { useSearchParams } from 'react-router-dom';
import { useDashboard } from '../../providers/dashboard';
import { setUiMode } from '../../lib/uiFlag';
import { Button, PageHeader, Tabs } from '../../components/ui';
import { AccountSettingsPage } from './AccountSettingsPage';
import { NicheBriefPage } from '../niche-brief/NicheBriefPage';
import { ConnectedAccountsPage } from '../accounts/ConnectedAccountsPage';

export function SettingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { theme, toggleTheme } = useDashboard();
  const activeTab = searchParams.get('tab') || 'profile';

  return (
    <div className="space-y-4">
      <PageHeader title="Settings" />

      <Tabs
        activeId={activeTab}
        onChange={(id) => setSearchParams({ tab: id })}
        items={[
          { id: 'profile', label: 'Profile & preferences' },
          { id: 'niches', label: 'Niches' },
          { id: 'accounts', label: 'Connected accounts' },
          { id: 'appearance', label: 'Appearance' },
        ]}
      />

      {activeTab === 'profile' && <AccountSettingsPage />}
      {activeTab === 'niches' && <NicheBriefPage />}
      {activeTab === 'accounts' && <ConnectedAccountsPage />}
      {activeTab === 'appearance' && (
        <div className="rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-5 space-y-4 max-w-lg">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-[var(--qs-text)]">Theme</p>
              <p className="text-xs text-[var(--qs-text-secondary)]">
                Current: {theme === 'dark' ? 'Dark' : 'Light'}
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={toggleTheme}>
              Switch to {theme === 'dark' ? 'Light' : 'Dark'}
            </Button>
          </div>
          <div className="flex items-center justify-between border-t border-[var(--qs-divider)] pt-4">
            <div>
              <p className="text-sm font-medium text-[var(--qs-text)]">Interface mode</p>
              <p className="text-xs text-[var(--qs-text-secondary)]">
                Switch back to the Classic UI at any time.
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setUiMode('classic')}>
              Use Classic UI
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
