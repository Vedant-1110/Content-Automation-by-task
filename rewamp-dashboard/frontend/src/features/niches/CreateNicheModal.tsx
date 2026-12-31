import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';

export interface NicheModalPillar {
  id?: string;
  name: string;
  description?: string | null;
  targetSharePercent: number;
}

export interface NicheModalProfile {
  id: string;
  profileId: string;
  profileName: string;
  category: string;
  painPoint: string;
  persona: string;
  positioningStatement: string;
  metadata?: Record<string, unknown> | null;
  isActiveProfile: boolean;
  version: number;
}

interface CreateNicheModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialProfile?: (NicheModalProfile & { pillars: NicheModalPillar[] }) | null;
  onClose: () => void;
  onSaved: (result: { profile: NicheModalProfile; activated: boolean }) => void;
}

type FieldErrors = Partial<
  Record<
    | 'profileName'
    | 'category'
    | 'painPoint'
    | 'persona'
    | 'positioningStatement'
    | 'pillars'
    | 'totalWeight',
    string
  >
>;

const createEmptyPillars = (): NicheModalPillar[] => [
  { name: '', description: '', targetSharePercent: 0 },
  { name: '', description: '', targetSharePercent: 0 },
  { name: '', description: '', targetSharePercent: 0 },
];

export function CreateNicheModal({
  open,
  mode,
  initialProfile,
  onClose,
  onSaved,
}: CreateNicheModalProps) {
  const [profileName, setProfileName] = useState('');
  const [category, setCategory] = useState('');
  const [painPoint, setPainPoint] = useState('');
  const [persona, setPersona] = useState('');
  const [positioningStatement, setPositioningStatement] = useState('');
  const [pillars, setPillars] = useState<NicheModalPillar[]>(createEmptyPillars);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState('');
  const [busyAction, setBusyAction] = useState<'save' | 'activate' | null>(null);

  const modalRef = useRef<HTMLDivElement>(null);
  const firstInputRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);
  const initialSnapshotRef = useRef('');

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && initialProfile) {
      const nextName = initialProfile.profileName || initialProfile.category || '';
      const nextCat = initialProfile.category || '';
      const nextPain = initialProfile.painPoint || '';
      const nextPersona = initialProfile.persona || '';
      const nextPos = initialProfile.positioningStatement || '';
      const nextPillars =
        initialProfile.pillars?.length >= 3
          ? initialProfile.pillars.map((p) => ({
              name: p.name,
              description: p.description || '',
              targetSharePercent: p.targetSharePercent,
            }))
          : createEmptyPillars();

      setProfileName(nextName);
      setCategory(nextCat);
      setPainPoint(nextPain);
      setPersona(nextPersona);
      setPositioningStatement(nextPos);
      setPillars(nextPillars);
      initialSnapshotRef.current = JSON.stringify({
        nextName,
        nextCat,
        nextPain,
        nextPersona,
        nextPos,
        nextPillars,
      });
    } else {
      const empty = createEmptyPillars();
      setProfileName('');
      setCategory('');
      setPainPoint('');
      setPersona('');
      setPositioningStatement('');
      setPillars(empty);
      initialSnapshotRef.current = JSON.stringify({
        nextName: '',
        nextCat: '',
        nextPain: '',
        nextPersona: '',
        nextPos: '',
        nextPillars: empty,
      });
    }
    setFieldErrors({});
    setSubmitError('');
    setBusyAction(null);
    submittingRef.current = false;

    const timer = window.setTimeout(() => {
      firstInputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [open, mode, initialProfile]);

  const isDirty = useMemo(() => {
    if (!open) return false;
    const current = JSON.stringify({
      nextName: profileName,
      nextCat: category,
      nextPain: painPoint,
      nextPersona: persona,
      nextPos: positioningStatement,
      nextPillars: pillars,
    });
    return current !== initialSnapshotRef.current;
  }, [open, profileName, category, painPoint, persona, positioningStatement, pillars]);

  const requestClose = () => {
    if (submittingRef.current) return;
    if (isDirty) {
      const confirmed = window.confirm('Discard your unsaved changes?');
      if (!confirmed) return;
    }
    onClose();
  };

  // Prevent background scrolling, handle Escape + Tab focus containment
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        requestClose();
        return;
      }
      if (e.key === 'Tab' && modalRef.current) {
        const focusable = Array.from(
          modalRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isDirty]);

  const totalWeight = useMemo(
    () => pillars.reduce((sum, p) => sum + (Number.isFinite(p.targetSharePercent) ? p.targetSharePercent : 0), 0),
    [pillars]
  );

  if (!open) return null;

  const validate = (): boolean => {
    const errors: FieldErrors = {};
    if (profileName.trim().length < 2) {
      errors.profileName = 'Niche Profile Name is required (minimum 2 characters).';
    }
    if (category.trim().length < 2) {
      errors.category = 'Category is required (minimum 2 characters).';
    }
    if (painPoint.trim().length < 5) {
      errors.painPoint = 'Audience Pain Point is required (minimum 5 characters).';
    }
    if (persona.trim().length < 5) {
      errors.persona = 'Audience Persona is required (minimum 5 characters).';
    }
    if (positioningStatement.trim().length < 5) {
      errors.positioningStatement = 'Positioning Statement is required (minimum 5 characters).';
    }

    if (pillars.length < 3 || pillars.length > 5) {
      errors.pillars = 'Include between 3 and 5 content pillars.';
    } else if (pillars.some((p) => !p.name.trim())) {
      errors.pillars = 'Every content pillar row must have a Pillar Name.';
    } else if (pillars.some((p) => p.targetSharePercent < 0 || p.targetSharePercent > 100)) {
      errors.totalWeight = 'Each pillar weight must be between 0% and 100%.';
    } else if (totalWeight !== 100) {
      errors.totalWeight = `Total weight must equal 100% before saving (currently ${totalWeight}%).`;
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSave = async (activateAfterSave: boolean, e?: FormEvent) => {
    e?.preventDefault();
    if (submittingRef.current) return;
    setSubmitError('');

    if (!validate()) return;

    submittingRef.current = true;
    setBusyAction(activateAfterSave ? 'activate' : 'save');
    try {
      const payload = {
        profileName: profileName.trim(),
        category: category.trim(),
        painPoint: painPoint.trim(),
        persona: persona.trim(),
        positioningStatement: positioningStatement.trim(),
        pillars: pillars.map((p) => ({
          name: p.name.trim(),
          description: (p.description || '').trim(),
          targetSharePercent: Math.round(Number(p.targetSharePercent) || 0),
        })),
        metadata: initialProfile?.metadata ?? undefined,
        activate: activateAfterSave,
      };

      let savedProfile: NicheModalProfile;
      if (mode === 'create') {
        const res = await apiFetch<{ profile: NicheModalProfile }>('/niche-brief/profiles', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        savedProfile = res.profile;
      } else if (initialProfile) {
        const targetId = initialProfile.profileId || initialProfile.id;
        const res = await apiFetch<{ profile: NicheModalProfile }>(
          `/niche-brief/profiles/${encodeURIComponent(targetId)}`,
          { method: 'PUT', body: JSON.stringify(payload) }
        );
        savedProfile = res.profile;
        if (activateAfterSave) {
          const actId = savedProfile.profileId || savedProfile.id;
          await apiFetch(`/niche-brief/profiles/${encodeURIComponent(actId)}/activate`, {
            method: 'POST',
          });
          savedProfile.isActiveProfile = true;
        }
      } else {
        throw new Error('Missing niche profile reference.');
      }

      if (activateAfterSave) {
        toast.success(`"${savedProfile.profileName || savedProfile.category}" saved and set as active niche.`);
        window.dispatchEvent(new CustomEvent('rewamp:niche-changed', { detail: savedProfile }));
      } else {
        toast.success(`Saved "${savedProfile.profileName || savedProfile.category}" to Niche Library.`);
      }

      onSaved({ profile: savedProfile, activated: activateAfterSave });
      onClose();
    } catch (err) {
      setSubmitError((err as Error).message || 'Failed to save niche profile.');
    } finally {
      submittingRef.current = false;
      setBusyAction(null);
    }
  };

  const inputClass =
    'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-purple-600 focus:outline-none focus:ring-2 focus:ring-purple-500/20 transition-colors';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-5"
      onClick={requestClose}
      role="presentation"
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="niche-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[800px] max-h-[90vh] overflow-y-auto rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl border border-slate-200 dark:border-slate-800"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 sm:px-6 sm:py-4 border-b border-slate-200 dark:border-slate-800 sticky top-0 bg-white dark:bg-slate-900 z-10">
          <h2 id="niche-modal-title" className="text-lg font-semibold text-slate-900 dark:text-white">
            {mode === 'create' ? 'Create New Niche' : 'Edit Niche'}
          </h2>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSave(false, e)} className="p-4 sm:p-6 space-y-5" noValidate>
          {submitError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300"
            >
              {submitError}
            </div>
          )}

          {/* ROW 1 — Two equal columns */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="niche-profile-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Niche Profile Name *
              </label>
              <input
                ref={firstInputRef}
                id="niche-profile-name"
                type="text"
                value={profileName}
                onChange={(e) => {
                  setProfileName(e.target.value);
                  if (fieldErrors.profileName) setFieldErrors((p) => ({ ...p, profileName: undefined }));
                }}
                placeholder="e.g. Finance & Indian Economy"
                className={`${inputClass} h-10`}
              />
              {fieldErrors.profileName && (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.profileName}</p>
              )}
            </div>

            <div>
              <label htmlFor="niche-category" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Category *
              </label>
              <input
                id="niche-category"
                type="text"
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  if (fieldErrors.category) setFieldErrors((p) => ({ ...p, category: undefined }));
                }}
                placeholder="e.g. Personal Finance"
                className={`${inputClass} h-10`}
              />
              {fieldErrors.category && (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.category}</p>
              )}
            </div>
          </div>

          {/* ROW 2 — Full width */}
          <div>
            <label htmlFor="niche-pain-point" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Audience Pain Point *
            </label>
            <textarea
              id="niche-pain-point"
              rows={2}
              value={painPoint}
              onChange={(e) => {
                setPainPoint(e.target.value);
                if (fieldErrors.painPoint) setFieldErrors((p) => ({ ...p, painPoint: undefined }));
              }}
              placeholder="Describe the main problems, challenges and questions your audience faces."
              className={inputClass}
            />
            {fieldErrors.painPoint && (
              <p className="mt-1 text-xs text-rose-600">{fieldErrors.painPoint}</p>
            )}
          </div>

          {/* ROW 3 — Full width */}
          <div>
            <label htmlFor="niche-persona" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Audience Persona *
            </label>
            <textarea
              id="niche-persona"
              rows={2}
              value={persona}
              onChange={(e) => {
                setPersona(e.target.value);
                if (fieldErrors.persona) setFieldErrors((p) => ({ ...p, persona: undefined }));
              }}
              placeholder="Describe your target audience, including age group, interests, experience and goals."
              className={inputClass}
            />
            {fieldErrors.persona && (
              <p className="mt-1 text-xs text-rose-600">{fieldErrors.persona}</p>
            )}
          </div>

          {/* ROW 4 — Full width */}
          <div>
            <label htmlFor="niche-positioning" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Positioning Statement *
            </label>
            <textarea
              id="niche-positioning"
              rows={2}
              value={positioningStatement}
              onChange={(e) => {
                setPositioningStatement(e.target.value);
                if (fieldErrors.positioningStatement) {
                  setFieldErrors((p) => ({ ...p, positioningStatement: undefined }));
                }
              }}
              placeholder="Explain what makes your content unique and why your audience should follow you."
              className={inputClass}
            />
            {fieldErrors.positioningStatement && (
              <p className="mt-1 text-xs text-rose-600">{fieldErrors.positioningStatement}</p>
            )}
          </div>

          {/* CONTENT PILLARS */}
          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Content Pillars ({pillars.length}/5) · Total Weight:{' '}
                <span className={totalWeight === 100 ? 'text-emerald-600 font-semibold' : 'text-rose-600 font-semibold'}>
                  {totalWeight}%
                </span>
              </div>
              <button
                type="button"
                disabled={pillars.length >= 5}
                onClick={() => {
                  if (pillars.length < 5) {
                    setPillars([...pillars, { name: '', description: '', targetSharePercent: 0 }]);
                  }
                }}
                className="text-xs font-semibold text-teal-600 hover:text-teal-700 disabled:text-slate-400 disabled:cursor-not-allowed transition-colors"
              >
                + Add Pillar
              </button>
            </div>

            <div className="hidden sm:grid sm:grid-cols-12 gap-2.5 text-[11px] font-medium text-slate-500 px-0.5">
              <span className="col-span-4">Pillar Name</span>
              <span className="col-span-5">Description</span>
              <span className="col-span-2">Weight (%)</span>
              <span className="col-span-1" />
            </div>

            <div className="space-y-2.5">
              {pillars.map((pl, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center rounded-lg border border-slate-200 dark:border-slate-800 sm:border-0 p-3 sm:p-0 bg-slate-50/70 dark:bg-slate-800/40 sm:bg-transparent dark:sm:bg-transparent"
                >
                  <div className="sm:col-span-4">
                    <label className="sm:hidden block text-[11px] text-slate-500 mb-1">Pillar Name</label>
                    <input
                      type="text"
                      aria-label={`Pillar ${idx + 1} Name`}
                      placeholder={idx === 0 ? 'e.g. Investing' : idx === 1 ? 'e.g. Saving' : 'Pillar name'}
                      value={pl.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPillars((prev) => prev.map((item, i) => (i === idx ? { ...item, name: val } : item)));
                        if (fieldErrors.pillars) setFieldErrors((p) => ({ ...p, pillars: undefined }));
                      }}
                      className={`${inputClass} h-9 text-xs`}
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label className="sm:hidden block text-[11px] text-slate-500 mb-1">Description</label>
                    <input
                      type="text"
                      aria-label={`Pillar ${idx + 1} Description`}
                      placeholder="Short pillar focus..."
                      value={pl.description || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPillars((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, description: val } : item))
                        );
                      }}
                      className={`${inputClass} h-9 text-xs`}
                    />
                  </div>
                  <div className="sm:col-span-2 flex items-center gap-2">
                    <div className="flex-1">
                      <label className="sm:hidden block text-[11px] text-slate-500 mb-1">Weight (%)</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`Pillar ${idx + 1} Weight`}
                        value={Number.isNaN(pl.targetSharePercent) ? '' : String(pl.targetSharePercent)}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, '');
                          const next = digits === '' ? Number.NaN : Math.min(100, Number(digits));
                          setPillars((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, targetSharePercent: next } : item))
                          );
                          if (fieldErrors.totalWeight) {
                            setFieldErrors((p) => ({ ...p, totalWeight: undefined }));
                          }
                        }}
                        className={`${inputClass} h-9 text-xs`}
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    {pillars.length > 3 && (
                      <button
                        type="button"
                        aria-label={`Remove pillar ${idx + 1}`}
                        onClick={() => setPillars((prev) => prev.filter((_, i) => i !== idx))}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {(fieldErrors.pillars || fieldErrors.totalWeight) && (
              <p className="text-xs text-rose-600">{fieldErrors.pillars || fieldErrors.totalWeight}</p>
            )}
          </div>

          {/* FOOTER */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={requestClose}
              className="h-9 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={busyAction !== null}
              className="h-9 px-4 rounded-lg border border-purple-600 dark:border-purple-400 bg-white dark:bg-slate-900 text-sm font-medium text-purple-700 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950/30 disabled:opacity-50 transition-colors"
            >
              {busyAction === 'save'
                ? 'Saving...'
                : mode === 'create'
                  ? 'Save Niche'
                  : 'Save Changes'}
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleSave(true)}
              className="h-9 px-4 rounded-lg bg-purple-600 hover:bg-purple-700 text-sm font-medium text-white disabled:opacity-50 transition-colors shadow-xs"
            >
              {busyAction === 'activate'
                ? 'Saving...'
                : mode === 'create'
                  ? 'Save & Use Niche'
                  : 'Save & Use Niche'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
