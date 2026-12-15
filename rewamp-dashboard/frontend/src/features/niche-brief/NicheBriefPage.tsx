import { useEffect, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Layers, Plus, Trash2, Save, History } from 'lucide-react';
import { apiFetch } from '../../lib/api';

const pillarSchema = z.object({
  name: z.string().min(1, 'Pillar name is required'),
  description: z.string().optional(),
  targetSharePercent: z.number().min(0).max(100),
});

const formSchema = z
  .object({
    category: z.string().min(2, 'Category is required'),
    painPoint: z.string().min(5, 'Audience pain point is required'),
    persona: z.string().min(5, 'Audience persona is required'),
    positioningStatement: z.string().min(5, 'Positioning statement is required'),
    pillars: z.array(pillarSchema).min(3, 'Add at least 3 pillars').max(5, 'Maximum 5 pillars'),
  })
  .refine(
    (d) => d.pillars.reduce((s, p) => s + (Number(p.targetSharePercent) || 0), 0) <= 100,
    { message: 'Total target share cannot exceed 100%', path: ['pillars'] }
  );

type FormValues = z.infer<typeof formSchema>;

interface HistoryItem {
  id: string;
  version: number;
  isCurrent: boolean;
  category: string;
  createdAt: string;
}

export function NicheBriefPage() {
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      category: '',
      painPoint: '',
      persona: '',
      positioningStatement: '',
      pillars: [
        { name: '', description: '', targetSharePercent: 40 },
        { name: '', description: '', targetSharePercent: 30 },
        { name: '', description: '', targetSharePercent: 30 },
      ],
    },
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'pillars' });
  const watchedPillars = watch('pillars');
  const totalShare = watchedPillars.reduce((s, p) => s + (Number(p?.targetSharePercent) || 0), 0);

  const loadBrief = async () => {
    try {
      const res = await apiFetch<{ current: (FormValues & { version: number }) | null; history: HistoryItem[] }>(
        '/niche-brief'
      );
      setHistory(res.history || []);
      if (res.current) {
        reset({
          category: res.current.category,
          painPoint: res.current.painPoint,
          persona: res.current.persona,
          positioningStatement: res.current.positioningStatement,
          pillars: res.current.pillars,
        });
      }
    } catch {
      // ignore initial empty state
    }
  };

  useEffect(() => {
    void loadBrief();
  }, []);

  const onSubmit = async (values: FormValues) => {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const res = await apiFetch<{ brief: { version: number } }>('/niche-brief', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      setMessage(`Saved Niche Brief v${res.brief.version}`);
      await loadBrief();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Layers className="h-6 w-6 text-indigo-600" />
            Niche Brief &amp; Content Pillars
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Define your positioning, audience persona, and 3–5 weighted content pillars. Every save creates a new version.
          </p>
        </div>
        {history.length > 0 && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
            <History className="h-3.5 w-3.5" />
            Current: v{history[0].version}
          </span>
        )}
      </div>

      {message && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-700 dark:text-emerald-300">
          {message}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Category</label>
            <input
              {...register('category')}
              placeholder="e.g., AI & Developer Productivity"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            {errors.category && <p className="text-xs text-rose-600 mt-1">{errors.category.message}</p>}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Audience Pain Point</label>
            <textarea
              {...register('painPoint')}
              rows={2}
              placeholder="What problem does your audience struggle with?"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            {errors.painPoint && <p className="text-xs text-rose-600 mt-1">{errors.painPoint.message}</p>}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Audience Persona</label>
            <textarea
              {...register('persona')}
              rows={2}
              placeholder="Who is your ideal viewer/follower?"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            {errors.persona && <p className="text-xs text-rose-600 mt-1">{errors.persona.message}</p>}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Positioning Statement</label>
            <textarea
              {...register('positioningStatement')}
              rows={2}
              placeholder="How do you stand out from other creators in this niche?"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            {errors.positioningStatement && (
              <p className="text-xs text-rose-600 mt-1">{errors.positioningStatement.message}</p>
            )}
          </div>
        </div>

        <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">Content Pillars (3–5)</h2>
              <p className={`text-xs ${totalShare > 100 ? 'text-rose-600 font-medium' : 'text-slate-500'}`}>
                Total target share: {totalShare}% / 100%
              </p>
            </div>
            {fields.length < 5 && (
              <button
                type="button"
                onClick={() => append({ name: '', description: '', targetSharePercent: 0 })}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add Pillar
              </button>
            )}
          </div>

          {errors.pillars?.root && <p className="text-xs text-rose-600">{errors.pillars.root.message}</p>}
          {errors.pillars?.message && <p className="text-xs text-rose-600">{errors.pillars.message}</p>}

          <div className="space-y-3">
            {fields.map((field, idx) => (
              <div key={field.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                <div className="md:col-span-4">
                  <input
                    {...register(`pillars.${idx}.name`)}
                    placeholder={`Pillar ${idx + 1} name`}
                    className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div className="md:col-span-5">
                  <input
                    {...register(`pillars.${idx}.description`)}
                    placeholder="Short description"
                    className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div className="md:col-span-2">
                  <input
                    type="number"
                    {...register(`pillars.${idx}.targetSharePercent`, { valueAsNumber: true })}
                    min={0}
                    max={100}
                    className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div className="md:col-span-1 flex justify-end">
                  {fields.length > 3 && (
                    <button
                      type="button"
                      onClick={() => remove(idx)}
                      className="p-1.5 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Saving Version...' : 'Save New Version'}
        </button>
      </form>
    </div>
  );
}
