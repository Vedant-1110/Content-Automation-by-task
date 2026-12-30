import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Edit3, ExternalLink, Layers, Plus, Save, Sparkles, Trash2, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { NicheBriefData, NichePillar } from './types';

interface Props {
  brief: NicheBriefData | null;
  selectedPillar: string;
  onSelectPillar: (pillarName: string) => void;
  onApplyToBrief: (brief: NicheBriefData, pillarName?: string) => void;
  onSaved: (brief: NicheBriefData) => void;
}

const EMPTY_BRIEF: NicheBriefData = {
  category: '',
  painPoint: '',
  persona: '',
  positioningStatement: '',
  pillars: [
    { name: '', description: '', targetSharePercent: 40 },
    { name: '', description: '', targetSharePercent: 30 },
    { name: '', description: '', targetSharePercent: 30 },
  ],
};

export function NicheBriefStudioPanel({
  brief,
  selectedPillar,
  onSelectPillar,
  onApplyToBrief,
  onSaved,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<NicheBriefData>(brief || EMPTY_BRIEF);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const openEditor = () => {
    setDraft(
      brief
        ? {
            category: brief.category,
            painPoint: brief.painPoint,
            persona: brief.persona,
            positioningStatement: brief.positioningStatement,
            pillars:
              brief.pillars.length >= 3
                ? brief.pillars.map((p) => ({ ...p }))
                : EMPTY_BRIEF.pillars,
          }
        : EMPTY_BRIEF
    );
    setError('');
    setEditing(true);
  };

  const totalShare = draft.pillars.reduce(
    (sum, p) => sum + (Number(p.targetSharePercent) || 0),
    0
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (draft.category.trim().length < 2) {
      setError('Category must be at least 2 characters.');
      return;
    }
    if (draft.painPoint.trim().length < 5 || draft.persona.trim().length < 5 || draft.positioningStatement.trim().length < 5) {
      setError('Pain point, audience persona, and positioning statement must each be at least 5 characters.');
      return;
    }
    if (draft.pillars.some((p) => !p.name.trim())) {
      setError('Every content pillar needs a name.');
      return;
    }
    if (totalShare > 100) {
      setError('Total pillar target share cannot exceed 100%.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch<{ brief: NicheBriefData }>('/niche-brief', {
        method: 'POST',
        body: JSON.stringify({
          category: draft.category.trim(),
          painPoint: draft.painPoint.trim(),
          persona: draft.persona.trim(),
          positioningStatement: draft.positioningStatement.trim(),
          pillars: draft.pillars.map((p) => ({
            name: p.name.trim(),
            description: p.description?.trim() || '',
            targetSharePercent: Number(p.targetSharePercent) || 0,
          })),
        }),
      });
      onSaved(res.brief);
      setEditing(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const updatePillar = (idx: number, patch: Partial<NichePillar>) => {
    setDraft((prev) => ({
      ...prev,
      pillars: prev.pillars.map((p, i) => (i === idx ? { ...p, ...patch } : p)),
    }));
  };

  return (
    <div className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-indigo-600" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Niche Brief Context {brief?.version ? `(v${brief.version})` : ''}
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {brief && !editing && (
            <button
              type="button"
              onClick={() => onApplyToBrief(brief, selectedPillar || undefined)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
            >
              <Sparkles className="h-3 w-3" />
              Apply to Brief
            </button>
          )}
          {!editing ? (
            <button
              type="button"
              onClick={openEditor}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium"
            >
              <Edit3 className="h-3 w-3" />
              {brief ? 'Edit Niche Brief' : 'Create Niche Brief'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            >
              <X className="h-3 w-3" /> Cancel
            </button>
          )}
          <Link
            to="/dashboard/niches"
            className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-0.5"
          >
            Full Page <ExternalLink className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {editing ? (
        <form onSubmit={handleSave} className="space-y-3 pt-1">
          {error && (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
          <div className="grid sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Category</label>
              <input
                className="input"
                value={draft.category}
                onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                placeholder="e.g. AI & Creator Productivity"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Positioning Statement</label>
              <input
                className="input"
                value={draft.positioningStatement}
                onChange={(e) => setDraft({ ...draft, positioningStatement: e.target.value })}
                placeholder="How you stand out..."
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Audience Persona</label>
              <textarea
                rows={2}
                className="input"
                value={draft.persona}
                onChange={(e) => setDraft({ ...draft, persona: e.target.value })}
                placeholder="Ideal viewer..."
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Audience Pain Point</label>
              <textarea
                rows={2}
                className="input"
                value={draft.painPoint}
                onChange={(e) => setDraft({ ...draft, painPoint: e.target.value })}
                placeholder="Core problem they face..."
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                Content Pillars (3–5) · Total share:{' '}
                <strong className={totalShare > 100 ? 'text-rose-600' : 'text-indigo-600'}>
                  {totalShare}% / 100%
                </strong>
              </span>
              {draft.pillars.length < 5 && (
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      pillars: [...draft.pillars, { name: '', description: '', targetSharePercent: 0 }],
                    })
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <Plus className="h-3 w-3" /> Add Pillar
                </button>
              )}
            </div>
            {draft.pillars.map((p, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  className="input col-span-4"
                  placeholder={`Pillar ${idx + 1}`}
                  value={p.name}
                  onChange={(e) => updatePillar(idx, { name: e.target.value })}
                />
                <input
                  className="input col-span-5"
                  placeholder="Short description"
                  value={p.description || ''}
                  onChange={(e) => updatePillar(idx, { description: e.target.value })}
                />
                <input
                  type="text"
                  inputMode="numeric"
                  className="input col-span-2"
                  value={Number.isNaN(p.targetSharePercent) ? '' : String(p.targetSharePercent)}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '');
                    const next = digits === '' ? Number.NaN : Math.min(100, Number(digits));
                    updatePillar(idx, { targetSharePercent: next });
                  }}
                />
                <div className="col-span-1 flex justify-end">
                  {draft.pillars.length > 3 && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          pillars: draft.pillars.filter((_, i) => i !== idx),
                        })
                      }
                      className="p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving Niche Brief...' : 'Save New Version'}
          </button>
        </form>
      ) : !brief ? (
        <p className="text-xs text-slate-600 dark:text-slate-300">
          No Niche Brief saved yet. Click <strong>Create Niche Brief</strong> to define your positioning, audience persona, pain point, and content pillars so AI scripts automatically align with your niche.
        </p>
      ) : (
        <div className="space-y-2.5 text-xs">
          <div className="grid sm:grid-cols-2 gap-2">
            <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-indigo-100 dark:border-slate-800">
              <span className="text-[10px] uppercase font-semibold text-slate-400 block">Category &amp; Positioning</span>
              <div className="font-semibold text-slate-900 dark:text-white mt-0.5">{brief.category}</div>
              <div className="text-slate-600 dark:text-slate-300 mt-0.5">{brief.positioningStatement}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-indigo-100 dark:border-slate-800">
              <span className="text-[10px] uppercase font-semibold text-slate-400 block">Audience Persona &amp; Pain Point</span>
              <div className="text-slate-800 dark:text-slate-100 mt-0.5"><strong>Persona:</strong> {brief.persona}</div>
              <div className="text-slate-600 dark:text-slate-300 mt-0.5"><strong>Pain:</strong> {brief.painPoint}</div>
            </div>
          </div>

          {brief.pillars.length > 0 && (
            <div className="space-y-1">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Select a Content Pillar to focus your script (optional):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {brief.pillars.map((pillar) => {
                  const active = selectedPillar === pillar.name;
                  return (
                    <button
                      key={pillar.name}
                      type="button"
                      onClick={() => onSelectPillar(active ? '' : pillar.name)}
                      title={pillar.description || pillar.name}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border transition-colors ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-indigo-200 dark:border-slate-700 hover:border-indigo-400'
                      }`}
                    >
                      {active && <Check className="h-3 w-3" />}
                      {pillar.name} ({pillar.targetSharePercent}%)
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
