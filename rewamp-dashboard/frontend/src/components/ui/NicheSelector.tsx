import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Layers, Plus } from 'lucide-react';
import { apiFetch } from '../../lib/api';

export interface NicheProfileSummary {
  id: string;
  profileId: string;
  profileName: string;
  category: string;
  isActiveProfile: boolean;
  version: number;
  updatedAt: string;
  pillars: Array<{
    id?: string;
    name: string;
    description?: string | null;
    targetSharePercent: number;
  }>;
}

interface NicheSelectorProps {
  onNicheChange?: (profile: NicheProfileSummary | null) => void;
  className?: string;
}

export function NicheSelector({ onNicheChange, className = '' }: NicheSelectorProps) {
  const navigate = useNavigate();
  const [profiles, setProfiles] = useState<NicheProfileSummary[]>([]);
  const [activeId, setActiveId] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const loadProfiles = async () => {
    try {
      const res = await apiFetch<{ profiles: NicheProfileSummary[]; activeProfileId: string | null }>(
        '/niche-brief/profiles'
      );
      setProfiles(res.profiles || []);
      setActiveId(res.activeProfileId || '');
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadProfiles();
    const onNicheChanged = () => {
      void loadProfiles();
    };
    window.addEventListener('rewamp:niche-changed', onNicheChanged);
    return () => window.removeEventListener('rewamp:niche-changed', onNicheChanged);
  }, []);

  const handleChange = async (value: string) => {
    if (value === '__create__') {
      navigate('/dashboard/niches?new=1');
      return;
    }
    setLoading(true);
    try {
      await apiFetch(`/niche-brief/profiles/${encodeURIComponent(value)}/activate`, {
        method: 'POST',
      });
      setActiveId(value);
      const selected = profiles.find((p) => p.profileId === value || p.id === value) || null;
      window.dispatchEvent(new CustomEvent('rewamp:niche-changed', { detail: selected }));
      onNicheChange?.(selected);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`flex flex-wrap sm:inline-flex sm:flex-nowrap items-center gap-2 w-full sm:w-auto max-w-full ${className}`}>
      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0">
        <Layers className="h-3.5 w-3.5 text-indigo-500" />
        Niche:
      </span>
      <select
        disabled={loading}
        value={activeId}
        onChange={(e) => void handleChange(e.target.value)}
        className="input py-1.5 text-xs flex-1 min-w-0 sm:w-52 sm:flex-initial"
        aria-label="Select Active Niche"
      >
        {profiles.length === 0 && <option value="">No saved niches</option>}
        {profiles.map((p) => (
          <option key={p.profileId} value={p.profileId}>
            {p.profileName || p.category} {p.isActiveProfile ? '★' : ''}
          </option>
        ))}
        <option value="__create__">+ Create New Niche</option>
      </select>
      <button
        type="button"
        onClick={() => navigate('/dashboard/niches?new=1')}
        title="Create New Niche"
        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
