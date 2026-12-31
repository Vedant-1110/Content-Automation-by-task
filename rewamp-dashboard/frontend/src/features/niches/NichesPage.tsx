import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Compass,
  Copy,
  Edit3,
  History,
  Layers,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { APP_NAME } from '../../lib/brand';
import {
  Button,
  Dialog,
  ErrorState,
  Menu,
  PageHeader,
  Skeleton,
  StatusChip,
  Tabs,
} from '../../components/ui';
import { CreateNicheModal } from './CreateNicheModal';

interface Pillar {
  id?: string;
  name: string;
  description?: string | null;
  targetSharePercent: number;
}

interface NicheMetadata {
  description?: string;
  language?: string;
  tone?: string;
  keywords?: string[];
  topics?: string[];
  audienceInterests?: string;
  knowledgeLevel?: string;
  expectations?: string;
  pillarTopics?: Record<string, string[]>;
  [key: string]: unknown;
}

interface NicheProfile {
  id: string;
  profileId: string;
  profileName: string;
  category: string;
  painPoint: string;
  persona: string;
  positioningStatement: string;
  metadata?: NicheMetadata | null;
  isActiveProfile: boolean;
  isCurrent?: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  pillars: Pillar[];
}

type DetailTab = 'overview' | 'audience' | 'pillars' | 'topics' | 'preferences';

const DEFAULT_PILLARS: Pillar[] = [
  { name: '', description: '', targetSharePercent: 40 },
  { name: '', description: '', targetSharePercent: 30 },
  { name: '', description: '', targetSharePercent: 30 },
];

const LANGUAGE_OPTIONS = ['English', 'Hindi', 'Gujarati', 'Roman Gujarati', 'Hinglish'];
const TONE_OPTIONS = [
  'Conversational',
  'Educational',
  'Emotional',
  'Storytelling',
  'Authoritative',
  'Entertaining',
  'News Anchor',
];
const KNOWLEDGE_LEVELS = ['Beginner', 'Intermediate', 'Advanced', 'Mixed / General'];

export function NichesPage({ embedded = false }: { embedded?: boolean }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [profiles, setProfiles] = useState<NicheProfile[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // Workspace mode: 'list' | 'create' | 'edit' | 'view'
  const [mode, setMode] = useState<'list' | 'create' | 'edit' | 'view'>('list');
  const [modalMode, setModalMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [modalProfile, setModalProfile] = useState<NicheProfile | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [selectedProfile, setSelectedProfile] = useState<NicheProfile | null>(null);

  // Form fields
  const [profileName, setProfileName] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [positioningStatement, setPositioningStatement] = useState('');
  const [persona, setPersona] = useState('');
  const [painPoint, setPainPoint] = useState('');
  const [audienceInterests, setAudienceInterests] = useState('');
  const [knowledgeLevel, setKnowledgeLevel] = useState('Mixed / General');
  const [expectations, setExpectations] = useState('');
  const [pillars, setPillars] = useState<Pillar[]>(DEFAULT_PILLARS);
  const [pillarTopics, setPillarTopics] = useState<Record<string, string[]>>({});
  const [pillarTopicDraft, setPillarTopicDraft] = useState<Record<number, string>>({});
  const [topics, setTopics] = useState<string[]>([]);
  const [topicInput, setTopicInput] = useState('');
  const [keywords, setKeywords] = useState<string[]>([]);
  const [keywordInput, setKeywordInput] = useState('');
  const [language, setLanguage] = useState('English');
  const [tone, setTone] = useState('Conversational');

  // Dialogs
  const [deleteTarget, setDeleteTarget] = useState<NicheProfile | null>(null);
  const [renameTarget, setRenameTarget] = useState<NicheProfile | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [historyTarget, setHistoryTarget] = useState<NicheProfile | null>(null);
  const [versions, setVersions] = useState<NicheProfile[]>([]);

  const loadProfiles = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ profiles: NicheProfile[] }>('/niche-brief/profiles', {
        skipCache: true,
      });
      setProfiles(res.profiles || []);
    } catch (err) {
      setError((err as Error).message || 'Could not load your niches.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  const populateForm = (p: NicheProfile) => {
    const meta = (p.metadata || {}) as NicheMetadata;
    setProfileName(p.profileName || p.category);
    setCategory(p.category || '');
    setDescription(meta.description || p.positioningStatement || '');
    setPositioningStatement(p.positioningStatement || '');
    setPersona(p.persona || '');
    setPainPoint(p.painPoint || '');
    setAudienceInterests(meta.audienceInterests || '');
    setKnowledgeLevel(meta.knowledgeLevel || 'Mixed / General');
    setExpectations(meta.expectations || '');
    setPillars(
      p.pillars?.length >= 3
        ? p.pillars.map((pl) => ({
            name: pl.name,
            description: pl.description || '',
            targetSharePercent: pl.targetSharePercent,
          }))
        : DEFAULT_PILLARS
    );
    setPillarTopics(meta.pillarTopics || {});
    setTopics(Array.isArray(meta.topics) ? meta.topics : []);
    setKeywords(Array.isArray(meta.keywords) ? meta.keywords : []);
    setLanguage(meta.language || 'English');
    setTone(meta.tone || 'Conversational');
  };

  const openCreate = useCallback(() => {
    setModalProfile(null);
    setModalMode('create');
    setError('');
  }, []);

  const openEditModal = useCallback((p: NicheProfile) => {
    setModalProfile(p);
    setModalMode('edit');
    setError('');
  }, []);

  const openWorkspace = (p: NicheProfile, nextMode: 'view' | 'edit') => {
    setSelectedProfile(p);
    populateForm(p);
    setActiveTab('overview');
    setMode(nextMode);
    setError('');
  };

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      openCreate();
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, openCreate]);

  const totalWeight = useMemo(
    () => pillars.reduce((sum, p) => sum + (Number(p.targetSharePercent) || 0), 0),
    [pillars]
  );

  const balancePillars = () => {
    if (!pillars.length) return;
    const base = Math.floor(100 / pillars.length);
    const remainder = 100 - base * pillars.length;
    setPillars((prev) =>
      prev.map((p, i) => ({ ...p, targetSharePercent: base + (i === 0 ? remainder : 0) }))
    );
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter((p) => {
      const meta = (p.metadata || {}) as NicheMetadata;
      return (
        (p.profileName || p.category).toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.pillars.some((pl) => pl.name.toLowerCase().includes(q)) ||
        (meta.topics || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [profiles, search]);

  const handleSave = async (e?: FormEvent) => {
    e?.preventDefault();
    setError('');
    setMessage('');

    const cleanName = profileName.trim();
    const cleanCat = category.trim() || cleanName;
    if (cleanName.length < 2) {
      setError('Enter a niche name (at least 2 characters).');
      setActiveTab('overview');
      return;
    }
    const validPillars = pillars.filter((p) => p.name.trim());
    if (validPillars.length < 3 || validPillars.length > 5) {
      setError('Add between 3 and 5 content pillars under the Content Pillars tab.');
      setActiveTab('pillars');
      return;
    }
    const sum = validPillars.reduce((acc, p) => acc + (Number(p.targetSharePercent) || 0), 0);
    if (sum !== 100) {
      setError(`Content pillar shares must total 100% (currently ${sum}%). Click Balance 100% to auto-adjust.`);
      setActiveTab('pillars');
      return;
    }

    setBusy(true);
    try {
      const payload = {
        profileName: cleanName,
        category: cleanCat,
        persona: persona.trim() || `${cleanName} audience looking for practical insights`,
        painPoint: painPoint.trim() || `Overcoming common challenges in ${cleanName}`,
        positioningStatement:
          positioningStatement.trim() ||
          description.trim() ||
          `Focused ${cleanCat} content tailored for ${cleanName}.`,
        pillars: validPillars.map((p) => ({
          name: p.name.trim(),
          description: (p.description || '').trim(),
          targetSharePercent: Number(p.targetSharePercent) || 0,
        })),
        metadata: {
          description: description.trim(),
          language,
          tone,
          topics,
          keywords,
          audienceInterests: audienceInterests.trim(),
          knowledgeLevel,
          expectations: expectations.trim(),
          pillarTopics,
        },
        ...(mode === 'create' && profiles.length === 0 ? { activate: true } : {}),
      };

      if (mode === 'create') {
        const res = await apiFetch<{ profile: NicheProfile }>('/niche-brief/profiles', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setMessage(`Created niche "${res.profile.profileName}".`);
      } else if (selectedProfile) {
        const id = selectedProfile.profileId || selectedProfile.id;
        const res = await apiFetch<{ profile: NicheProfile }>(
          `/niche-brief/profiles/${encodeURIComponent(id)}`,
          { method: 'PUT', body: JSON.stringify(payload) }
        );
        setMessage(`Saved niche "${res.profile.profileName}" (v${res.profile.version}).`);
      }

      await loadProfiles();
      setMode('list');
    } catch (err) {
      setError((err as Error).message || 'Could not save niche.');
    } finally {
      setBusy(false);
    }
  };

  const setDefaultNiche = async (p: NicheProfile) => {
    setBusy(true);
    setError('');
    try {
      const id = p.profileId || p.id;
      await apiFetch(`/niche-brief/profiles/${encodeURIComponent(id)}/activate`, {
        method: 'POST',
      });
      setMessage(`"${p.profileName}" is now your default niche across Discover and Composer.`);
      window.dispatchEvent(new CustomEvent('rewamp:niche-changed', { detail: p }));
      await loadProfiles();
      if (selectedProfile?.id === p.id) {
        setSelectedProfile({ ...p, isActiveProfile: true });
      }
    } catch (err) {
      setError((err as Error).message || 'Could not set default niche.');
    } finally {
      setBusy(false);
    }
  };

  const duplicateNiche = async (p: NicheProfile) => {
    setBusy(true);
    try {
      const id = p.profileId || p.id;
      await apiFetch(`/niche-brief/profiles/${encodeURIComponent(id)}/duplicate`, {
        method: 'POST',
      });
      setMessage(`Duplicated "${p.profileName}".`);
      await loadProfiles();
    } catch (err) {
      setError((err as Error).message || 'Could not duplicate niche.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      const id = deleteTarget.profileId || deleteTarget.id;
      await apiFetch(`/niche-brief/profiles/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setMessage(`Deleted "${deleteTarget.profileName}".`);
      setDeleteTarget(null);
      if (selectedProfile?.id === id || selectedProfile?.profileId === id) {
        setMode('list');
      }
      await loadProfiles();
    } catch (err) {
      setError((err as Error).message || 'Could not delete niche.');
    } finally {
      setBusy(false);
    }
  };

  const confirmRename = async (e: FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    setBusy(true);
    try {
      const id = renameTarget.profileId || renameTarget.id;
      await apiFetch(`/niche-brief/profiles/${encodeURIComponent(id)}/rename`, {
        method: 'PATCH',
        body: JSON.stringify({ profileName: renameValue.trim() }),
      });
      setRenameTarget(null);
      setMessage('Niche renamed.');
      await loadProfiles();
    } catch (err) {
      setError((err as Error).message || 'Could not rename niche.');
    } finally {
      setBusy(false);
    }
  };

  const openVersions = async (p: NicheProfile) => {
    setHistoryTarget(p);
    setVersions([]);
    try {
      const id = p.profileId || p.id;
      const res = await apiFetch<{ versions: NicheProfile[] }>(
        `/niche-brief/profiles/${encodeURIComponent(id)}/versions`
      );
      setVersions(res.versions || []);
    } catch (err) {
      setError((err as Error).message || 'Could not load niche versions.');
    }
  };

  const restoreVersion = async (v: NicheProfile) => {
    if (!historyTarget) return;
    setBusy(true);
    try {
      const id = historyTarget.profileId || historyTarget.id;
      await apiFetch(
        `/niche-brief/profiles/${encodeURIComponent(id)}/restore/${encodeURIComponent(v.id)}`,
        { method: 'POST' }
      );
      setHistoryTarget(null);
      setMessage(`Restored v${v.version}.`);
      await loadProfiles();
    } catch (err) {
      setError((err as Error).message || 'Could not restore version.');
    } finally {
      setBusy(false);
    }
  };

  const addChip = (
    raw: string,
    list: string[],
    setList: (next: string[]) => void,
    clearInput: (v: string) => void
  ) => {
    const clean = raw.trim();
    if (!clean) return;
    if (!list.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      setList([...list, clean]);
    }
    clearInput('');
  };

  const addPillarTopic = (pillarIdx: number, pillarName: string) => {
    const key = pillarName.trim() || `pillar_${pillarIdx}`;
    const val = (pillarTopicDraft[pillarIdx] || '').trim();
    if (!val) return;
    const prev = pillarTopics[key] || [];
    if (!prev.includes(val)) {
      setPillarTopics({ ...pillarTopics, [key]: [...prev, val] });
    }
    setPillarTopicDraft({ ...pillarTopicDraft, [pillarIdx]: '' });
  };

  const goToComposerWithNiche = (p: NicheProfile) => {
    const meta = (p.metadata || {}) as NicheMetadata;
    navigate('/dashboard/composer', {
      state: {
        section: 'idea',
        initialTopic: meta.topics?.[0] || '',
        nicheId: p.profileId || p.id,
        nicheName: p.profileName || p.category,
      },
    });
  };

  const isEditing = mode === 'create' || mode === 'edit';

  return (
    <div className="space-y-8">
      {!embedded && mode === 'list' && (
        <PageHeader
          title="My Niches"
          subtitle="Manage your content niches, audience and content strategy."
          action={
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={openCreate}>
              Add New Niche
            </Button>
          }
        />
      )}

      {embedded && mode === 'list' && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[var(--qs-text-secondary)]">
            Manage niches here or open the full workspace in <strong className="text-[var(--qs-text)]">START → Niches</strong>.
          </p>
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={openCreate}>
            Add New Niche
          </Button>
        </div>
      )}

      {error && <ErrorState message={error} onRetry={() => void loadProfiles()} />}
      {message && (
        <div className="flex items-center justify-between gap-3 rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-pastel-green)] px-4 py-3 text-sm text-[var(--qs-success)]">
          <span className="font-medium">{message}</span>
          <button type="button" onClick={() => setMessage('')} className="p-1">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {mode === 'list' ? (
        <div className="space-y-6">
          {profiles.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="relative w-full sm:w-80">
                <Search className="h-4 w-4 text-[var(--qs-text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search niches, pillars, or topics..."
                  className="h-10 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] pl-9 pr-3 text-sm text-[var(--qs-text)]"
                />
              </div>
              <p className="text-xs font-medium text-[var(--qs-text-secondary)]">
                {profiles.length} niche{profiles.length === 1 ? '' : 's'} configured
              </p>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Skeleton className="h-52 w-full" />
              <Skeleton className="h-52 w-full" />
            </div>
          ) : profiles.length === 0 ? (
            <div className="rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-pastel-lavender)]/45 p-6 sm:p-10 text-center space-y-4">
              <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)]">
                <Layers className="h-5 w-5 text-[var(--qs-accent)]" />
              </div>
              <div className="space-y-2 max-w-md mx-auto">
                <h2 className="text-lg font-bold text-[var(--qs-text)]">No niches created yet</h2>
                <p className="text-sm text-[var(--qs-text-secondary)]">
                  Start by creating your first niche. This helps {APP_NAME} understand your content direction and recommend more relevant ideas.
                </p>
              </div>
              <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={openCreate}>
                Create Your First Niche
              </Button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] p-8 text-center">
              <p className="text-sm text-[var(--qs-text-secondary)]">No niches match "{search}".</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {filtered.map((niche) => {
                const meta = (niche.metadata || {}) as NicheMetadata;
                const topicCount = (meta.topics?.length || 0) + (meta.keywords?.length || 0);
                const summary =
                  meta.description ||
                  niche.positioningStatement ||
                  `${niche.category} strategy & audience profile.`;
                return (
                  <article
                    key={niche.id}
                    className={`rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] p-4 sm:p-6 flex flex-col justify-between gap-5 transition-colors ${
                      niche.isActiveProfile
                        ? 'bg-[var(--qs-pastel-lavender)]/40 shadow-[var(--qs-shadow-sm)]'
                        : 'bg-[var(--qs-surface)]'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-lg font-bold text-[var(--qs-text)] truncate">
                              {niche.profileName || niche.category}
                            </h2>
                            {niche.isActiveProfile && (
                              <StatusChip label="Default Niche" tone="accent" />
                            )}
                          </div>
                          <p className="mt-1 text-xs font-medium text-[var(--qs-text-secondary)]">
                            {niche.category} · v{niche.version}
                          </p>
                        </div>

                        <Menu
                          items={[
                            {
                              id: 'view',
                              label: 'Open Workspace',
                              icon: <Layers className="h-3.5 w-3.5" />,
                              onClick: () => openWorkspace(niche, 'view'),
                            },
                            {
                              id: 'edit',
                              label: 'Edit Niche',
                              icon: <Edit3 className="h-3.5 w-3.5" />,
                              onClick: () => openEditModal(niche),
                            },
                            ...(!niche.isActiveProfile
                              ? [
                                  {
                                    id: 'default',
                                    label: 'Set as Default',
                                    icon: <CheckCircle2 className="h-3.5 w-3.5" />,
                                    onClick: () => void setDefaultNiche(niche),
                                  },
                                ]
                              : []),
                            {
                              id: 'duplicate',
                              label: 'Duplicate',
                              icon: <Copy className="h-3.5 w-3.5" />,
                              onClick: () => void duplicateNiche(niche),
                            },
                            {
                              id: 'rename',
                              label: 'Rename',
                              icon: <Edit3 className="h-3.5 w-3.5" />,
                              onClick: () => {
                                setRenameTarget(niche);
                                setRenameValue(niche.profileName || niche.category);
                              },
                            },
                            {
                              id: 'history',
                              label: 'Version History',
                              icon: <History className="h-3.5 w-3.5" />,
                              onClick: () => void openVersions(niche),
                            },
                            {
                              id: 'delete',
                              label: 'Delete Niche',
                              destructive: true,
                              icon: <Trash2 className="h-3.5 w-3.5" />,
                              onClick: () => setDeleteTarget(niche),
                            },
                          ]}
                        />
                      </div>

                      <p className="text-sm text-[var(--qs-text-secondary)] line-clamp-2 leading-relaxed">
                        {summary}
                      </p>

                      <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                        <span className="rounded-[var(--qs-radius-chip)] border border-[var(--qs-divider)]/40 bg-[var(--qs-surface)] px-2.5 py-1 font-medium">
                          {niche.pillars?.length || 0} Content Pillars
                        </span>
                        <span className="rounded-[var(--qs-radius-chip)] border border-[var(--qs-divider)]/40 bg-[var(--qs-surface)] px-2.5 py-1 font-medium">
                          {topicCount} Topics &amp; Keywords
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[var(--qs-divider)]/20">
                      <div className="flex items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => openWorkspace(niche, 'view')}
                        >
                          Open Details
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={<Edit3 className="h-3.5 w-3.5" />}
                          onClick={() => openEditModal(niche)}
                        >
                          Edit
                        </Button>
                      </div>
                      <button
                        type="button"
                        onClick={() => goToComposerWithNiche(niche)}
                        className="text-xs font-semibold text-[var(--qs-accent)] hover:underline"
                      >
                        Create Post →
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Detailed Niche Workspace (View / Create / Edit) */
        <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b-2 border-[var(--qs-divider)]">
            <div className="flex items-center gap-3">
              <Button
                variant="secondary"
                size="sm"
                icon={<ArrowLeft className="h-4 w-4" />}
                onClick={() => setMode('list')}
              >
                Back to Niches
              </Button>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-bold text-[var(--qs-text)]">
                    {mode === 'create'
                      ? 'Create New Niche'
                      : profileName || selectedProfile?.profileName || 'Niche Details'}
                  </h1>
                  {selectedProfile?.isActiveProfile && mode !== 'create' && (
                    <StatusChip label="Default" tone="accent" />
                  )}
                </div>
                <p className="text-xs text-[var(--qs-text-secondary)]">
                  {mode === 'view'
                    ? 'Inspect strategy, pillars, audience, and topics — or switch to Edit.'
                    : 'Define this niche once to power Discover, Composer, and Script Generation.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {mode === 'view' && selectedProfile && (
                <>
                  {!selectedProfile.isActiveProfile && (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={busy}
                      onClick={() => void setDefaultNiche(selectedProfile)}
                    >
                      Set as Default
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<Compass className="h-3.5 w-3.5" />}
                    onClick={() => navigate('/dashboard/trends')}
                  >
                    Discover Ideas
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    icon={<Edit3 className="h-3.5 w-3.5" />}
                    onClick={() => setMode('edit')}
                  >
                    Edit Niche
                  </Button>
                </>
              )}
              {isEditing && (
                <>
                  <Button variant="secondary" size="sm" onClick={() => setMode('list')}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm" loading={busy}>
                    {mode === 'create' ? 'Save Niche' : 'Save Changes'}
                  </Button>
                </>
              )}
            </div>
          </div>

          <Tabs
            activeId={activeTab}
            onChange={(id) => setActiveTab(id as DetailTab)}
            items={[
              { id: 'overview', label: '1. Overview' },
              { id: 'audience', label: '2. Target Audience' },
              { id: 'pillars', label: '3. Content Pillars', count: pillars.filter((p) => p.name.trim()).length },
              { id: 'topics', label: '4. Topics & Keywords', count: topics.length + keywords.length },
              { id: 'preferences', label: '5. Content Preferences' },
            ]}
          />

          <div className="rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4 sm:p-6 space-y-6">
            {activeTab === 'overview' && (
              <div className="space-y-5 max-w-2xl">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="space-y-1.5 text-sm font-medium block">
                    <span>Niche Name</span>
                    <input
                      disabled={!isEditing}
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      placeholder="e.g. Personal Finance India"
                      className="h-10 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-sm disabled:opacity-75"
                    />
                  </label>
                  <label className="space-y-1.5 text-sm font-medium block">
                    <span>Main Content Category</span>
                    <input
                      disabled={!isEditing}
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      placeholder="e.g. Finance, Tech, Psychology"
                      className="h-10 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-sm disabled:opacity-75"
                    />
                  </label>
                </div>

                <label className="space-y-1.5 text-sm font-medium block">
                  <span>Short Description</span>
                  <textarea
                    disabled={!isEditing}
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="What is this niche about, and what transformation does your content deliver?"
                    className="w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] p-3 text-sm disabled:opacity-75"
                  />
                </label>

                <label className="space-y-1.5 text-sm font-medium block">
                  <span>Positioning Statement</span>
                  <textarea
                    disabled={!isEditing}
                    rows={2}
                    value={positioningStatement}
                    onChange={(e) => setPositioningStatement(e.target.value)}
                    placeholder="We help [audience] achieve [outcome] through [unique approach]."
                    className="w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] p-3 text-sm disabled:opacity-75"
                  />
                </label>

                {selectedProfile && mode === 'view' && (
                  <div className="pt-4 border-t border-[var(--qs-divider)]/20 flex flex-wrap gap-3">
                    <Button
                      variant="primary"
                      size="sm"
                      icon={<Sparkles className="h-4 w-4" />}
                      onClick={() => goToComposerWithNiche(selectedProfile)}
                    >
                      Create Post in This Niche
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<Compass className="h-4 w-4" />}
                      onClick={() => navigate('/dashboard/trends')}
                    >
                      Explore Trending Ideas
                    </Button>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'audience' && (
              <div className="space-y-5 max-w-2xl">
                <label className="space-y-1.5 text-sm font-medium block">
                  <span>Audience Description (Persona)</span>
                  <textarea
                    disabled={!isEditing}
                    rows={3}
                    value={persona}
                    onChange={(e) => setPersona(e.target.value)}
                    placeholder="Who are you creating for? Age, role, goals, lifestyle..."
                    className="w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] p-3 text-sm disabled:opacity-75"
                  />
                </label>

                <label className="space-y-1.5 text-sm font-medium block">
                  <span>Problems &amp; Challenges (Pain Point)</span>
                  <textarea
                    disabled={!isEditing}
                    rows={3}
                    value={painPoint}
                    onChange={(e) => setPainPoint(e.target.value)}
                    placeholder="What specific frustrations, mistakes, or questions do they struggle with?"
                    className="w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] p-3 text-sm disabled:opacity-75"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="space-y-1.5 text-sm font-medium block">
                    <span>Audience Interests</span>
                    <input
                      disabled={!isEditing}
                      value={audienceInterests}
                      onChange={(e) => setAudienceInterests(e.target.value)}
                      placeholder="e.g. Mutual funds, productivity, tools"
                      className="h-10 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-sm disabled:opacity-75"
                    />
                  </label>
                  <label className="space-y-1.5 text-sm font-medium block">
                    <span>Knowledge Level</span>
                    <select
                      disabled={!isEditing}
                      value={knowledgeLevel}
                      onChange={(e) => setKnowledgeLevel(e.target.value)}
                      className="h-10 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-sm disabled:opacity-75"
                    >
                      {KNOWLEDGE_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="space-y-1.5 text-sm font-medium block">
                  <span>Content Expectations</span>
                  <textarea
                    disabled={!isEditing}
                    rows={2}
                    value={expectations}
                    onChange={(e) => setExpectations(e.target.value)}
                    placeholder="What format and depth do viewers expect (examples, case studies, actionable steps)?"
                    className="w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] p-3 text-sm disabled:opacity-75"
                  />
                </label>
              </div>
            )}

            {activeTab === 'pillars' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--qs-text)]">
                      Content Pillars (3–5 pillars, total 100%)
                    </h3>
                    <p className="text-xs text-[var(--qs-text-secondary)]">
                      Current allocation:{' '}
                      <strong className={totalWeight === 100 ? 'text-[var(--qs-success)]' : 'text-[var(--qs-danger)]'}>
                        {totalWeight}%
                      </strong>
                    </p>
                  </div>
                  {isEditing && (
                    <div className="flex items-center gap-2">
                      <Button variant="secondary" size="sm" onClick={balancePillars}>
                        Balance 100%
                      </Button>
                      {pillars.length < 5 && (
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={<Plus className="h-3.5 w-3.5" />}
                          onClick={() =>
                            setPillars([...pillars, { name: '', description: '', targetSharePercent: 0 }])
                          }
                        >
                          Add Pillar
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-4">
                  {pillars.map((pillar, idx) => {
                    const pKey = pillar.name.trim() || `pillar_${idx}`;
                    const pTopics = pillarTopics[pKey] || [];
                    return (
                      <div
                        key={idx}
                        className="rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-divider)] bg-[var(--qs-raised)]/30 p-4 space-y-3"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px_auto] gap-3 items-end">
                          <label className="space-y-1 text-xs font-medium block">
                            <span>Pillar {idx + 1} Name</span>
                            <input
                              disabled={!isEditing}
                              value={pillar.name}
                              onChange={(e) =>
                                setPillars((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                                )
                              }
                              placeholder="e.g. Beginner Guides"
                              className="h-9 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-sm disabled:opacity-75"
                            />
                          </label>
                          <label className="space-y-1 text-xs font-medium block">
                            <span>Share %</span>
                            <input
                              disabled={!isEditing}
                              type="text"
                              inputMode="numeric"
                              value={Number.isNaN(pillar.targetSharePercent) ? '' : String(pillar.targetSharePercent)}
                              onChange={(e) => {
                                const digits = e.target.value.replace(/\D/g, '');
                                const next = digits === '' ? Number.NaN : Math.min(100, Number(digits));
                                setPillars((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, targetSharePercent: next } : item
                                  )
                                );
                              }}
                              className="h-9 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-sm disabled:opacity-75"
                            />
                          </label>
                          {isEditing && pillars.length > 3 && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setPillars((prev) => prev.filter((_, i) => i !== idx))}
                            >
                              <Trash2 className="h-4 w-4 text-[var(--qs-danger)]" />
                            </Button>
                          )}
                        </div>

                        <input
                          disabled={!isEditing}
                          value={pillar.description || ''}
                          onChange={(e) =>
                            setPillars((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, description: e.target.value } : item
                              )
                            )
                          }
                          placeholder="Brief pillar description..."
                          className="h-9 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)]/50 bg-[var(--qs-surface)] px-3 text-xs disabled:opacity-75"
                        />

                        {/* Pillar-specific topics */}
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap gap-1.5">
                            {pTopics.map((t) => (
                              <span
                                key={t}
                                className="inline-flex items-center gap-1 rounded-[var(--qs-radius-chip)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] px-2 py-0.5 text-xs"
                              >
                                {t}
                                {isEditing && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPillarTopics({
                                        ...pillarTopics,
                                        [pKey]: pTopics.filter((x) => x !== t),
                                      })
                                    }
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                )}
                              </span>
                            ))}
                          </div>
                          {isEditing && (
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                value={pillarTopicDraft[idx] || ''}
                                onChange={(e) =>
                                  setPillarTopicDraft({ ...pillarTopicDraft, [idx]: e.target.value })
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    addPillarTopic(idx, pillar.name);
                                  }
                                }}
                                placeholder="Add a topic under this pillar and press Enter..."
                                className="h-8 min-w-0 flex-1 rounded-[var(--qs-radius-control)] border border-[var(--qs-divider)]/40 bg-[var(--qs-surface)] px-2.5 text-xs"
                              />
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => addPillarTopic(idx, pillar.name)}
                              >
                                Add
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'topics' && (
              <div className="space-y-6 max-w-2xl">
                <div className="space-y-2.5">
                  <label className="text-sm font-semibold block">Relevant Content Topics</label>
                  <p className="text-xs text-[var(--qs-text-secondary)]">
                    Used to guide Discover recommendations and Composer idea starters for this niche.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {topics.map((t) => (
                      <span
                        key={t}
                        className="inline-flex items-center gap-1.5 rounded-[var(--qs-radius-chip)] border-2 border-[var(--qs-divider)] bg-[var(--qs-pastel-blue)] px-2.5 py-1 text-xs font-medium"
                      >
                        {t}
                        {isEditing && (
                          <button
                            type="button"
                            onClick={() => setTopics(topics.filter((x) => x !== t))}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                  {isEditing && (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        value={topicInput}
                        onChange={(e) => setTopicInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addChip(topicInput, topics, setTopics, setTopicInput);
                          }
                        }}
                        placeholder="Add topic (e.g. Index Fund vs ETF) and press Enter"
                        className="h-9 min-w-0 flex-1 rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-sm"
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => addChip(topicInput, topics, setTopics, setTopicInput)}
                      >
                        Add Topic
                      </Button>
                    </div>
                  )}
                </div>

                <div className="space-y-2.5 pt-4 border-t border-[var(--qs-divider)]/20">
                  <label className="text-sm font-semibold block">Brand &amp; Search Keywords</label>
                  <p className="text-xs text-[var(--qs-text-secondary)]">
                    Priority keywords incorporated naturally across trend filtering and script metadata.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {keywords.map((kw) => (
                      <span
                        key={kw}
                        className="inline-flex items-center gap-1.5 rounded-[var(--qs-radius-chip)] border-2 border-[var(--qs-divider)] bg-[var(--qs-pastel-yellow)] px-2.5 py-1 text-xs font-medium"
                      >
                        {kw}
                        {isEditing && (
                          <button
                            type="button"
                            onClick={() => setKeywords(keywords.filter((x) => x !== kw))}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                  {isEditing && (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        value={keywordInput}
                        onChange={(e) => setKeywordInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addChip(keywordInput, keywords, setKeywords, setKeywordInput);
                          }
                        }}
                        placeholder="Add keyword and press Enter"
                        className="h-9 min-w-0 flex-1 rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-sm"
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => addChip(keywordInput, keywords, setKeywords, setKeywordInput)}
                      >
                        Add Keyword
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'preferences' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 max-w-xl">
                <label className="space-y-1.5 text-sm font-medium block">
                  <span>Preferred Language</span>
                  <select
                    disabled={!isEditing}
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="h-10 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-sm disabled:opacity-75"
                  >
                    {LANGUAGE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1.5 text-sm font-medium block">
                  <span>Default Content Tone</span>
                  <select
                    disabled={!isEditing}
                    value={tone}
                    onChange={(e) => setTone(e.target.value)}
                    className="h-10 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-sm disabled:opacity-75"
                  >
                    {TONE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </div>
        </form>
      )}

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Niche"
        description={`Archive "${deleteTarget?.profileName}"? Existing drafts referencing this niche remain intact.`}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" loading={busy} onClick={() => void confirmDelete()}>
              Delete Niche
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--qs-text-secondary)]">
          If this is currently your default niche, another niche in your library will become active automatically.
        </p>
      </Dialog>

      {/* Rename Dialog */}
      <Dialog
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title="Rename Niche"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setRenameTarget(null)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" loading={busy} onClick={() => void confirmRename({ preventDefault() {} } as FormEvent)}>
              Save Name
            </Button>
          </>
        }
      >
        <input
          value={renameValue}
          onChange={(e) => setRenameValue(e.target.value)}
          className="h-10 w-full rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-sm"
          placeholder="New niche name"
        />
      </Dialog>

      {/* Version History Dialog */}
      <Dialog
        open={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        title={`Version History · ${historyTarget?.profileName || ''}`}
      >
        <div className="space-y-3 max-h-80 overflow-y-auto">
          {versions.length === 0 ? (
            <p className="text-xs text-[var(--qs-text-secondary)]">Loading versions...</p>
          ) : (
            versions.map((v) => (
              <div
                key={v.id}
                className="flex items-center justify-between gap-3 rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-divider)]/40 p-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-[var(--qs-text)]">
                    v{v.version} {v.isCurrent ? '(Current)' : ''}
                  </p>
                  <p className="text-[var(--qs-text-secondary)]">
                    {new Date(v.createdAt).toLocaleString()} · {v.pillars?.length || 0} pillars
                  </p>
                </div>
                {!v.isCurrent && (
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<RotateCcw className="h-3.5 w-3.5" />}
                    onClick={() => void restoreVersion(v)}
                  >
                    Restore
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      </Dialog>

      <CreateNicheModal
        open={modalMode !== 'closed'}
        mode={modalMode === 'edit' ? 'edit' : 'create'}
        initialProfile={modalProfile}
        onClose={() => setModalMode('closed')}
        onSaved={({ profile, activated }) => {
          setMessage(
            activated
              ? `"${profile.profileName}" saved and set as your active niche.`
              : `Saved "${profile.profileName}" to your Niche Library.`
          );
          void loadProfiles();
        }}
      />
    </div>
  );
}
