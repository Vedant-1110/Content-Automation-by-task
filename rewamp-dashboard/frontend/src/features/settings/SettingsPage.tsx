import { useSearchParams } from 'react-router-dom';
import { useDashboard } from '../../providers/dashboard';
import { Button, PageHeader, Tabs } from '../../components/ui';
import { AccountSettingsPage } from './AccountSettingsPage';
import { NichesPage } from '../niches/NichesPage';
import { ConnectedAccountsPage } from '../accounts/ConnectedAccountsPage';

export function SettingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { theme, toggleTheme } = useDashboard();
  const activeTab = searchParams.get('tab') || 'profile';

  return (
    <div className="space-y-6">
      <PageHeader
        title={activeTab === 'accounts' ? 'Connected Accounts' : 'Settings'}
        subtitle={
          activeTab === 'accounts'
            ? 'Connect YouTube, Instagram, Facebook, and LinkedIn, inspect sync health, and reconnect expired tokens.'
            : 'Configure your creator profile, niches, notification alerts, and theme preferences.'
        }
      />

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
      {activeTab === 'niches' && <NichesPage embedded />}
      {activeTab === 'accounts' && <ConnectedAccountsPage />}
      {activeTab === 'appearance' && (
        <div className="rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] p-6 space-y-4 max-w-lg">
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
        </div>
      )}
    </div>
  );
}
