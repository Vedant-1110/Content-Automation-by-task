import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../components/ui';
import { PerformanceDashboard } from './PerformanceDashboard';

export function InsightsPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    if (searchParams.get('tab')) {
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        subtitle="Track your social media performance and monitor content engagement across connected platforms."
      />
      <PerformanceDashboard />
    </div>
  );
}
