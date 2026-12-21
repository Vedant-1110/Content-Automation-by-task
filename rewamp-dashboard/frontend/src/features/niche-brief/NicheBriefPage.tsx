import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  History,
  Layers,
  MoreVertical,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';

interface Pillar {
  id?: string;
  name: string;
  description?: string | null;
  targetSharePercent: number;
}

interface NicheProfile {
  id: string;
  profileId: string;
  profileName: string;
  category: string;
  painPoint: string;
  persona: string;
  positioningStatement: string;
  isActiveProfile: boolean;
  isCurrent?: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  pillars: Pillar[];
}

const DEFAULT_PILLARS: Pillar[] = [
  { name: '', description: '', targetSharePercent: 0 },
  { name: '', description: '', targetSharePercent: 0 },
  { name: '', description: '', targetSharePercent: 0 },
];

export function NicheBriefPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [profiles, setProfiles] = useState<NicheProfile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Modal / Drawer states
  const [formMode, setFormMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [editingProfileId, setEditingProfileId] = useState<string>('');
  const [profileName, setProfileName] = useState('');
  const [category, setCategory] = useState('');
  const [painPoint, setPainPoint] = useState('');
  const [persona, setPersona] = useState('');
  const [positioningStatement, setPositioningStatement] = useState('');
  const [pillars, setPillars] = useState<Pillar[]>(DEFAULT_PILLARS);

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [viewProfile, setViewProfile] = useState<NicheProfile | null>(null);
  const [historyProfile, setHistoryProfile] = useState<NicheProfile | null>(null);
  const [versions, setVersions] = useState<NicheProfile[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<NicheProfile | null>(null);
  const [renameTarget, setRenameTarget] = useState<NicheProfile | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const loadProfiles = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ profiles: NicheProfile[]; activeProfileId: string | null }>(
        '/niche-brief/profiles'
      );
      setProfiles(res.profiles || []);
      setActiveProfileId(res.activeProfileId || '');
    } catch (err) {
      setError((err as Error).message || 'Failed to load Niche Library');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProfiles();
  }, []);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      openCreateForm();
      setSearchParams({}, { replace: true });
    }
  }, [searchParams]);

  const totalWeight = useMemo(
    () => pillars.reduce((sum, p) => sum + (Number(p.targetSharePercent) || 0), 0),
    [pillars]
  );

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter(
      (p) =>
        (p.profileName || p.category).toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.pillars.some((pl) => pl.name.toLowerCase().includes(q))
    );
  }, [profiles, search]);

  const openCreateForm = () => {
    setFormMode('create');
    setEditingProfileId('');
    setProfileName('');
    setCategory('');
    setPainPoint('');
    setPersona('');
    setPositioningStatement('');
    setPillars(DEFAULT_PILLARS.map((p) => ({ ...p })));
    setError('');
  };

  const openEditForm = (p: NicheProfile) => {
    setFormMode('edit');
    setEditingProfileId(p.profileId);
    setProfileName(p.profileName || p.category);
    setCategory(p.category);
    setPainPoint(p.painPoint);
    setPersona(p.persona);
    setPositioningStatement(p.positioningStatement);
    setPillars(p.pillars.length ? p.pillars.map((pl) => ({ ...pl })) : DEFAULT_PILLARS.map((x) => ({ ...x })));
    setOpenMenuId(null);
    setError('');
  };

  const handleSaveForm = async (e: FormEvent, activateAfterSave = false) => {
    e.preventDefault();
    setError('');
    setMessage('');
    if (pillars.length < 3 || pillars.length > 5) {
      setError('Please include between 3 and 5 content pillars.');
      return;
    }
    if (totalWeight !== 100) {
      setError(`Total content pillar weight must equal 100% (currently ${totalWeight}%).`);
      return;
    }
    setBusy(true);
    try {
      const payload = {
        profileName: profileName.trim() || category.trim(),
        category: category.trim(),
        painPoint: painPoint.trim(),
        persona: persona.trim(),
        positioningStatement: positioningStatement.trim(),
        pillars: pillars.map((p) => ({
          name: p.name.trim(),
          description: (p.description || '').trim(),
          targetSharePercent: Number(p.targetSharePercent) || 0,
        })),
        activate: activateAfterSave,
      };
      if (formMode === 'create') {
        await apiFetch('/niche-brief/profiles', { method: 'POST', body: JSON.stringify(payload) });
        setMessage(activateAfterSave ? 'New niche created and activated!' : 'New niche saved to Niche Library.');
      } else {
        await apiFetch(`/niche-brief/profiles/${encodeURIComponent(editingProfileId)}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setMessage('Niche profile updated (new version saved).');
      }
      setFormMode('closed');
      await loadProfiles();
    } catch (err) {
      setError((err as Error).message || 'Failed to save niche profile');
    } finally {
      setBusy(false);
    }
  };

  const handleActivate = async (profileId: string) => {
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/niche-brief/profiles/${encodeURIComponent(profileId)}/activate`, { method: 'POST' });
      setMessage('Active niche updated. Trend Discovery & Script Studio will now use this niche.');
      await loadProfiles();
    } catch (err) {
      setError((err as Error).message || 'Failed to activate niche');
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicate = async (p: NicheProfile) => {
    setOpenMenuId(null);
    setBusy(true);
    try {
      await apiFetch(`/niche-brief/profiles/${encodeURIComponent(p.profileId)}/duplicate`, { method: 'POST' });
      setMessage(`Duplicated "${p.profileName || p.category}".`);
      await loadProfiles();
    } catch (err) {
      setError((err as Error).message || 'Failed to duplicate niche');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenHistory = async (p: NicheProfile) => {
    setOpenMenuId(null);
    setHistoryProfile(p);
    try {
      const res = await apiFetch<{ versions: NicheProfile[] }>(
        `/niche-brief/profiles/${encodeURIComponent(p.profileId)}/versions`
      );
      setVersions(res.versions || []);
    } catch (err) {
      setError((err as Error).message || 'Failed to load version history');
    }
  };

  const handleRestoreVersion = async (versionId: string) => {
    if (!historyProfile) return;
    setBusy(true);
    try {
      await apiFetch(
        `/niche-brief/profiles/${encodeURIComponent(historyProfile.profileId)}/restore/${encodeURIComponent(versionId)}`,
        { method: 'POST' }
      );
      setMessage('Restored previous version as a new current version.');
      setHistoryProfile(null);
      await loadProfiles();
    } catch (err) {
      setError((err as Error).message || 'Failed to restore version');
    } finally {
      setBusy(false);
    }
  };

  const handleRenameSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    setBusy(true);
    try {
      await apiFetch(`/niche-brief/profiles/${encodeURIComponent(renameTarget.profileId)}/rename`, {
        method: 'PATCH',
        body: JSON.stringify({ profileName: renameValue.trim() }),
      });
      setMessage('Niche renamed.');
      setRenameTarget(null);
      await loadProfiles();
    } catch (err) {
      setError((err as Error).message || 'Failed to rename niche');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/niche-brief/profiles/${encodeURIComponent(deleteTarget.profileId)}`, {
        method: 'DELETE',
      });
      setMessage(`Archived "${deleteTarget.profileName || deleteTarget.category}". Existing generated content is preserved.`);
      setDeleteTarget(null);
      await loadProfiles();
    } catch (err) {
      setError((err as Error).message || 'Failed to delete niche');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Layers className="h-6 w-6 text-indigo-600" />
            Niche Library
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Create, manage, and reuse your content strategies across different niches.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium"
        >
          <Plus className="h-4 w-4" />
          New Niche
        </button>
      </div>

      {message && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-sm">
          {message}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-sm">
          {error}
        </div>
      )}

      {/* Active Niche Selector & Search */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Active Niche:</span>
          <select
            disabled={busy || profiles.length === 0}
            value={activeProfileId}
            onChange={(e) => void handleActivate(e.target.value)}
            className="input w-64 text-sm"
          >
            {profiles.length === 0 && <option value="">No niches saved</option>}
            {profiles.map((p) => (
              <option key={p.profileId} value={p.profileId}>
                {p.profileName || p.category}
              </option>
            ))}
          </select>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            className="input pl-9 text-sm w-full"
            placeholder="Search Niches..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Saved Niches Grid */}
      {loading ? (
        <div className="text-sm text-slate-500 py-8 text-center">Loading Niche Library...</div>
      ) : filteredProfiles.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {profiles.length === 0
              ? 'No niche profiles yet. Create your first niche to power Trend Discovery & Script Studio.'
              : 'No niches match your search.'}
          </p>
          {profiles.length === 0 && (
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium"
            >
              <Plus className="h-4 w-4" />
              Create New Niche
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProfiles.map((p) => (
            <div
              key={p.profileId}
              className={`p-4 rounded-xl border bg-white dark:bg-slate-900 flex flex-col justify-between gap-4 transition-shadow ${
                p.isActiveProfile
                  ? 'border-indigo-500 ring-1 ring-indigo-500/30 shadow-sm'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-slate-900 dark:text-white line-clamp-1">
                      {p.profileName || p.category}
                    </h3>
                    <p className="text-xs text-slate-500">{p.category}</p>
                  </div>
                  {p.isActiveProfile && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                      <CheckCircle2 className="h-3 w-3" />
                      Active
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {p.pillars.slice(0, 4).map((pl, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs"
                    >
                      {pl.name} ({pl.targetSharePercent}%)
                    </span>
                  ))}
                </div>

                <p className="text-xs text-slate-400 pt-1">
                  {p.pillars.length} Content Pillars · v{p.version} · Updated{' '}
                  {new Date(p.updatedAt || p.createdAt).toLocaleDateString()}
                </p>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  {!p.isActiveProfile ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleActivate(p.profileId)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
                    >
                      Use Niche
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openEditForm(p)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium"
                    >
                      Edit
                    </button>
                  )}
                </div>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenMenuId(openMenuId === p.profileId ? null : p.profileId)}
                    className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                    aria-label="More actions"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>
                  {openMenuId === p.profileId && (
                    <div className="absolute right-0 bottom-9 z-20 w-44 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setViewProfile(p);
                          setOpenMenuId(null);
                        }}
                        className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Eye className="h-3.5 w-3.5" /> View Details
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditForm(p)}
                        className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="h-3.5 w-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRenameTarget(p);
                          setRenameValue(p.profileName || p.category);
                          setOpenMenuId(null);
                        }}
                        className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="h-3.5 w-3.5" /> Rename
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDuplicate(p)}
                        className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Copy className="h-3.5 w-3.5" /> Duplicate
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleOpenHistory(p)}
                        className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <History className="h-3.5 w-3.5" /> Version History
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteTarget(p);
                          setOpenMenuId(null);
                        }}
                        className="w-full px-3 py-2 text-left flex items-center gap-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {formMode !== 'closed' && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                {formMode === 'create' ? 'Create New Niche' : 'Edit Niche Profile'}
              </h2>
              <button type="button" onClick={() => setFormMode('closed')} className="p-1 text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-sm">
                {error}
              </div>
            )}

            <form onSubmit={(e) => void handleSaveForm(e, false)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Niche Profile Name *</label>
                  <input
                    required
                    className="input w-full text-sm"
                    placeholder="e.g. Finance & Indian Economy"
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Category *</label>
                  <input
                    required
                    className="input w-full text-sm"
                    placeholder="e.g. Personal Finance"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Audience Pain Point *</label>
                <textarea
                  required
                  rows={2}
                  className="input w-full text-sm"
                  value={painPoint}
                  onChange={(e) => setPainPoint(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Audience Persona *</label>
                <textarea
                  required
                  rows={2}
                  className="input w-full text-sm"
                  value={persona}
                  onChange={(e) => setPersona(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Positioning Statement *</label>
                <textarea
                  required
                  rows={2}
                  className="input w-full text-sm"
                  value={positioningStatement}
                  onChange={(e) => setPositioningStatement(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium">
                    Content Pillars ({pillars.length}/5) · Total Weight:{' '}
                    <span className={totalWeight === 100 ? 'text-emerald-600' : 'text-rose-600'}>
                      {totalWeight}%
                    </span>
                  </label>
                  {pillars.length < 5 && (
                    <button
                      type="button"
                      onClick={() => setPillars([...pillars, { name: '', description: '', targetSharePercent: 0 }])}
                      className="text-xs text-indigo-600 hover:underline"
                    >
                      + Add Pillar
                    </button>
                  )}
                </div>
                {pillars.map((pl, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      required
                      className="input col-span-4 text-xs"
                      placeholder="Pillar name"
                      value={pl.name}
                      onChange={(e) => {
                        const next = [...pillars];
                        next[idx].name = e.target.value;
                        setPillars(next);
                      }}
                    />
                    <input
                      className="input col-span-5 text-xs"
                      placeholder="Description"
                      value={pl.description || ''}
                      onChange={(e) => {
                        const next = [...pillars];
                        next[idx].description = e.target.value;
                        setPillars(next);
                      }}
                    />
                    <input
                      required
                      type="number"
                      min={0}
                      max={100}
                      className="input col-span-2 text-xs"
                      value={pl.targetSharePercent}
                      onChange={(e) => {
                        const next = [...pillars];
                        next[idx].targetSharePercent = Number(e.target.value);
                        setPillars(next);
                      }}
                    />
                    {pillars.length > 3 && (
                      <button
                        type="button"
                        onClick={() => setPillars(pillars.filter((_, i) => i !== idx))}
                        className="col-span-1 text-rose-500 text-xs"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setFormMode('closed')}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm"
                >
                  Cancel
                </button>
                {formMode === 'create' ? (
                  <>
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-2 rounded-lg border border-indigo-600 text-indigo-600 text-sm font-medium"
                    >
                      Save Niche
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={(e) => void handleSaveForm(e, true)}
                      className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium"
                    >
                      Save &amp; Use Niche
                    </button>
                  </>
                ) : (
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium"
                  >
                    Save Changes
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Details Modal */}
      {viewProfile && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 max-w-lg w-full p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">{viewProfile.profileName || viewProfile.category}</h3>
              <button type="button" onClick={() => setViewProfile(null)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500">Category: {viewProfile.category} · Version {viewProfile.version}</p>
            <div className="space-y-2 text-sm">
              <div><strong>Pain Point:</strong> {viewProfile.painPoint}</div>
              <div><strong>Persona:</strong> {viewProfile.persona}</div>
              <div><strong>Positioning:</strong> {viewProfile.positioningStatement}</div>
              <div>
                <strong>Content Pillars:</strong>
                <ul className="list-disc pl-5 mt-1 space-y-1 text-xs">
                  {viewProfile.pillars.map((pl, i) => (
                    <li key={i}>{pl.name} ({pl.targetSharePercent}%) — {pl.description}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Version History Modal */}
      {historyProfile && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 max-w-lg w-full p-6 space-y-4 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Version History — {historyProfile.profileName}</h3>
              <button type="button" onClick={() => setHistoryProfile(null)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-2">
              {versions.map((v) => (
                <div key={v.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium">
                      Version {v.version} {v.isCurrent && <span className="text-xs text-indigo-600">(Current)</span>}
                    </div>
                    <div className="text-xs text-slate-500">
                      {new Date(v.createdAt).toLocaleString()} · {v.pillars.length} pillars
                    </div>
                  </div>
                  {!v.isCurrent && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRestoreVersion(v.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <RotateCcw className="h-3 w-3" /> Restore
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Rename Modal */}
      {renameTarget && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleRenameSubmit(e)} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 max-w-sm w-full p-5 space-y-3">
            <h3 className="text-base font-semibold">Rename Niche</h3>
            <input
              required
              className="input w-full text-sm"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRenameTarget(null)} className="px-3 py-1.5 rounded border text-xs">Cancel</button>
              <button type="submit" disabled={busy} className="px-3 py-1.5 rounded bg-indigo-600 text-white text-xs">Save</button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteTarget && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 max-w-sm w-full p-5 space-y-3">
            <h3 className="text-base font-semibold">Delete "{deleteTarget.profileName || deleteTarget.category}"?</h3>
            <p className="text-xs text-slate-500">
              This niche will be archived from your Niche Library. Previously generated scripts and scheduled posts will be preserved.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className="px-3 py-1.5 rounded border text-xs">Cancel</button>
              <button type="button" disabled={busy} onClick={() => void handleDeleteConfirm()} className="px-3 py-1.5 rounded bg-rose-600 text-white text-xs">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
