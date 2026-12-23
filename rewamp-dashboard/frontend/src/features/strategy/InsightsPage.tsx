import { useSearchParams } from 'react-router-dom';
import { BarChart3, Compass } from 'lucide-react';
import { PageHeader, Tabs } from '../../components/ui';
import { StrategyCenterPage } from './StrategyCenterPage';

export function InsightsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'strategy' ? 'strategy' : 'performance';

  return (
    <div className="space-y-4">
      <PageHeader title="Insights" />

      <Tabs
        activeId={activeTab}
        onChange={(id) => setSearchParams({ tab: id })}
        items={[
          { id: 'performance', label: 'Performance', icon: <BarChart3 className="h-4 w-4" /> },
          { id: 'strategy', label: 'Strategy', icon: <Compass className="h-4 w-4" /> },
        ]}
      />

      {activeTab === 'performance' ? (
        <StrategyCenterPage defaultTab="profile" />
      ) : (
        <StrategyCenterPage defaultTab="research" />
      )}
    </div>
  );
}
