import { useSearchParams } from 'react-router-dom';
import { BarChart3, Compass } from 'lucide-react';
import { PageHeader, Tabs } from '../../components/ui';
import { StrategyCenterPage } from './StrategyCenterPage';
import { PerformanceDashboard } from './PerformanceDashboard';

export function InsightsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'strategy' ? 'strategy' : 'performance';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Insights & Strategy"
        subtitle="Track real channel performance over time and refine your content pillars and keywords."
      />

      <Tabs
        activeId={activeTab}
        onChange={(id) => setSearchParams({ tab: id })}
        items={[
          { id: 'performance', label: 'Performance', icon: <BarChart3 className="h-4 w-4" /> },
          { id: 'strategy', label: 'Strategy', icon: <Compass className="h-4 w-4" /> },
        ]}
      />

      {activeTab === 'performance' ? (
        <PerformanceDashboard />
      ) : (
        <StrategyCenterPage defaultTab="research" />
      )}
    </div>
  );
}
