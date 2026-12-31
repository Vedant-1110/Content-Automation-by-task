import { useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { Button, ErrorState, Input } from '../../../components/ui';
import type { ComposerDraftState } from '../types';

export function PostDetailsSection({
  draft,
  onChange,
}: {
  draft: ComposerDraftState;
  onChange: (patch: Partial<ComposerDraftState>) => void;
}) {
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tagInput, setTagInput] = useState('');
  const [customizePerPlatform, setCustomizePerPlatform] = useState(false);
  const autoTriggeredRef = useRef(false);

  const scriptChanged =
    Boolean(draft.caption.trim()) &&
    typeof draft.detailsGeneratedForVersion === 'number' &&
    draft.scriptVersion > draft.detailsGeneratedForVersion;

  const generateDetails = async () => {
    const context = draft.script.trim() || draft.topic.trim() || draft.title.trim();
    if (!context || context === 'Untitled post') {
      setError('Add a topic or script first so we can draft your title and caption.');
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      const res = await apiFetch<{
        titles?: string[];
        youtubeTitle?: string;
        youtubeDescription?: string;
        youtubeTags?: string;
        instagramCaption?: string;
        instagramHashtags?: string;
        facebookTitle?: string;
        facebookDescription?: string;
        facebookHashtags?: string;
        title?: string;
        caption?: string;
        description?: string;
        hashtags?: string[];
        youtube?: { title?: string; description?: string; tags?: string[] };
        instagram?: { caption?: string; hashtags?: string[] };
        facebook?: { caption?: string; hashtags?: string[] };
      }>('/automation/metadata', {
        method: 'POST',
        body: JSON.stringify({
          brief: {
            topic: draft.topic || draft.title,
            script: draft.script,
            niche: draft.nicheName,
            language: draft.language,
            tone: draft.tone,
            personalization: draft.personalize,
          },
        }),
      });
      const nextTitle =
        res.youtubeTitle ||
        res.facebookTitle ||
        res.titles?.[0] ||
        res.title ||
        res.youtube?.title ||
        draft.title;

      const nextCaption =
        res.instagramCaption ||
        res.facebookDescription ||
        res.youtubeDescription ||
        res.caption ||
        res.description ||
        res.instagram?.caption ||
        res.facebook?.caption ||
        res.youtube?.description ||
        draft.caption;

      const splitTagString = (raw?: string) =>
        (raw || '')
          .split(/[\s,]+/)
          .map((t) => t.replace(/^#/, '').trim())
          .filter(Boolean);

      const mergedTags = Array.from(
        new Set([
          ...splitTagString(res.instagramHashtags),
          ...splitTagString(res.facebookHashtags),
          ...(Array.isArray(res.hashtags) ? res.hashtags : []),
          ...(Array.isArray(res.instagram?.hashtags) ? res.instagram!.hashtags! : []),
          ...(Array.isArray(res.facebook?.hashtags) ? res.facebook!.hashtags! : []),
          ...splitTagString(res.youtubeTags),
        ].map((t) => String(t).replace(/^#/, '').trim()).filter(Boolean))
      ).slice(0, 12);

      onChange({
        title: nextTitle,
        caption: nextCaption,
        hashtags: mergedTags.length ? mergedTags : draft.hashtags,
        platformOverrides: {
          ...draft.platformOverrides,
          youtube: {
            ...draft.platformOverrides.youtube,
            title: res.youtubeTitle || nextTitle,
            description: res.youtubeDescription || nextCaption,
          },
          instagram: {
            ...draft.platformOverrides.instagram,
            caption: res.instagramCaption || nextCaption,
          },
          facebook: {
            ...draft.platformOverrides.facebook,
            caption: res.facebookDescription || nextCaption,
          },
        },
        detailsGeneratedForVersion: draft.scriptVersion,
      });
    } catch (err) {
      setError((err as Error).message || 'Could not generate post details.');
    } finally {
      setGenerating(false);
    }
  };

  useEffect(() => {
    if (
      !autoTriggeredRef.current &&
      (!draft.caption.trim() || draft.hashtags.length === 0) &&
      (draft.script.trim() || draft.topic.trim() || (draft.title.trim() && draft.title !== 'Untitled post'))
    ) {
      autoTriggeredRef.current = true;
      generateDetails();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addTag = () => {
    const clean = tagInput.trim().replace(/^#/, '');
    if (!clean || draft.hashtags.includes(clean)) return;
    onChange({ hashtags: [...draft.hashtags, clean] });
    setTagInput('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-[var(--qs-text)]">Post details</h2>
          <p className="text-xs text-[var(--qs-text-secondary)]">
            Shared title, caption, and hashtags across your selected platforms.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          loading={generating}
          icon={<Sparkles className="h-3.5 w-3.5" />}
          onClick={generateDetails}
        >
          {draft.caption.trim() ? 'Regenerate' : 'Generate'}
        </Button>
      </div>

      {scriptChanged && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--qs-radius-control)] border border-[var(--qs-warning)]/40 bg-[var(--qs-warning-bg)] px-3 py-2 text-xs text-[var(--qs-warning)]">
          <span>Script changed since these details were generated.</span>
          <Button variant="secondary" size="sm" onClick={generateDetails} loading={generating}>
            Update details
          </Button>
        </div>
      )}

      {error && <ErrorState message={error} onRetry={generateDetails} />}

      <Input
        label="Title"
        value={draft.title}
        onChange={(e) => onChange({ title: e.target.value })}
        hint={draft.title.length > 85 ? `${draft.title.length}/100 characters` : undefined}
      />

      <div className="flex flex-col gap-1.5">
        <label htmlFor="post-caption" className="text-[13px] font-medium text-[var(--qs-text)]">
          Caption / description
        </label>
        <textarea
          id="post-caption"
          rows={5}
          value={draft.caption}
          onChange={(e) => onChange({ caption: e.target.value })}
          placeholder="Write your caption..."
          className="w-full rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] p-3 text-sm text-[var(--qs-text)] focus:outline-none focus:ring-2 focus:ring-[var(--qs-accent)]"
        />
        {draft.caption.length > 1800 && (
          <p className="text-xs text-[var(--qs-text-secondary)]">
            {draft.caption.length} / 2200 characters
          </p>
        )}
      </div>

      <div className="space-y-2">
        <label className="block text-[13px] font-medium text-[var(--qs-text)]">Hashtags</label>
        <div className="flex flex-wrap gap-1.5">
          {draft.hashtags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-[var(--qs-radius-chip)] bg-[var(--qs-raised)] px-2 py-1 text-xs text-[var(--qs-text)]"
            >
              #{tag}
              <button
                type="button"
                aria-label={`Remove ${tag}`}
                onClick={() =>
                  onChange({ hashtags: draft.hashtags.filter((t) => t !== tag) })
                }
                className="text-[var(--qs-text-secondary)] hover:text-[var(--qs-text)]"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addTag();
              }
            }}
            placeholder="Add hashtag and press Enter"
            className="h-9 min-w-0 flex-1 rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-sm"
          />
          <Button variant="secondary" size="sm" onClick={addTag}>
            Add
          </Button>
        </div>
      </div>

      <div>
        <button
          type="button"
          onClick={() => setCustomizePerPlatform((v) => !v)}
          className="text-xs font-medium text-[var(--qs-accent)] hover:underline"
        >
          {customizePerPlatform ? 'Hide per-platform overrides' : 'Customize for each platform'}
        </button>
        {customizePerPlatform && (
          <div className="mt-3 space-y-3 rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4">
            <Input
              label="YouTube title override (optional)"
              value={draft.platformOverrides.youtube?.title || ''}
              onChange={(e) =>
                onChange({
                  platformOverrides: {
                    ...draft.platformOverrides,
                    youtube: { ...draft.platformOverrides.youtube, title: e.target.value },
                  },
                })
              }
            />
            <Input
              label="Instagram caption override (optional)"
              value={draft.platformOverrides.instagram?.caption || ''}
              onChange={(e) =>
                onChange({
                  platformOverrides: {
                    ...draft.platformOverrides,
                    instagram: { ...draft.platformOverrides.instagram, caption: e.target.value },
                  },
                })
              }
            />
          </div>
        )}
      </div>
    </div>
  );
}
