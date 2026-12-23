import { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { Button, ErrorState, Sheet, StatusChip } from '../../components/ui';
import type { ComposerDraftState } from './types';

interface AccountItem {
  id: string;
  platform: 'YOUTUBE' | 'INSTAGRAM' | 'FACEBOOK' | string;
  name: string;
  handle?: string | null;
  status: string;
  connectionType?: string;
}

export function PublishSheet({
  open,
  onClose,
  draft,
}: {
  open: boolean;
  onClose: () => void;
  draft: ComposerDraftState;
}) {
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [mode, setMode] = useState<'now' | 'schedule'>('now');
  const [scheduleAt, setScheduleAt] = useState('');
  const [ytPrivacy, setYtPrivacy] = useState('private');
  const [ytMadeForKids, setYtMadeForKids] = useState<boolean | null>(null);
  const [ytAlteredMedia, setYtAlteredMedia] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Array<{ platform: string; ok: boolean; message: string }>>([]);

  useEffect(() => {
    if (!open) return;
    apiFetch<{ accounts?: AccountItem[] }>('/accounts')
      .then((res) => {
        const list = res.accounts || [];
        setAccounts(list);
        const healthy = list
          .filter((a) => a.status === 'CONNECTED' || a.status === 'ACTIVE')
          .map((a) => a.id);
        setSelectedIds(healthy);
      })
      .catch(() => {});
  }, [open]);

  const selectedAccounts = accounts.filter((a) => selectedIds.includes(a.id));
  const hasYouTube = selectedAccounts.some((a) => a.platform === 'YOUTUBE');

  const toggleAccount = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const videoReady = Boolean(draft.videoUrl && !draft.videoUrl.startsWith('blob:'));

  const handleSubmit = async (onlyPlatforms?: string[]) => {
    const activeIds = onlyPlatforms
      ? selectedIds.filter((id) => {
          const acc = accounts.find((a) => a.id === id);
          return acc && onlyPlatforms.includes(acc.platform.toUpperCase());
        })
      : selectedIds;
    if (activeIds.length === 0) {
      setError('Select at least one connected account.');
      return;
    }
    if (hasYouTube && ytMadeForKids === null) {
      setError('Please select whether this video is made for kids (required by YouTube).');
      return;
    }
    if (mode === 'schedule' && !scheduleAt) {
      setError('Choose a future date and time to schedule.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setResults([]);
    try {
      const endpoint = mode === 'schedule' ? '/automation/schedule' : '/automation/upload';
      const scheduleIso = mode === 'schedule' ? new Date(scheduleAt).toISOString() : undefined;
      const activeAccounts = accounts.filter((a) => activeIds.includes(a.id));
      const ytAcc = activeAccounts.find((a) => a.platform === 'YOUTUBE');
      const igAcc = activeAccounts.find((a) => a.platform === 'INSTAGRAM');
      const fbAcc = activeAccounts.find((a) => a.platform === 'FACEBOOK');

      const targets: Record<string, unknown> = {};
      if (ytAcc) {
        targets.youtube = {
          accountId: ytAcc.id,
          privacyStatus: ytPrivacy,
          madeForKids: ytMadeForKids ?? false,
          synthetic: ytAlteredMedia,
          tags: draft.hashtags,
          ...(scheduleIso ? { scheduleAt: scheduleIso } : {}),
        };
      }
      if (igAcc) {
        targets.instagram = {
          accountId: igAcc.id,
          shareToFeed: true,
          ...(scheduleIso ? { scheduleAt: scheduleIso } : {}),
        };
      }
      if (fbAcc) {
        targets.facebook = {
          pageId: fbAcc.id,
          publishType: 'video',
          title: draft.title,
          description: draft.caption,
          ...(scheduleIso ? { scheduleAt: scheduleIso } : {}),
        };
      }

      const resolvedVideoUrl =
        draft.videoUrl && draft.videoUrl.startsWith('/')
          ? `${window.location.origin}${draft.videoUrl}`
          : draft.videoUrl || undefined;

      const payload = {
        id: draft.id,
        title: draft.title,
        description: draft.caption,
        caption: draft.caption,
        hashtags: draft.hashtags,
        videoUrl: resolvedVideoUrl,
        thumbnail: draft.thumbnailUrl || undefined,
        targets,
      };
      const res = await apiFetch<{
        results?:
          | Array<{ platform: string; ok: boolean; message?: string; error?: string }>
          | Record<string, { ok?: boolean; status?: string; message?: string; error?: string }>;
      }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (Array.isArray(res.results)) {
        setResults(
          res.results.map((r) => ({
            platform: r.platform,
            ok: r.ok,
            message: r.message || r.error || (r.ok ? 'Published' : 'Failed'),
          }))
        );
      } else if (res.results && typeof res.results === 'object') {
        setResults(
          Object.entries(res.results).map(([platform, r]) => ({
            platform: platform.toUpperCase(),
            ok: Boolean(r?.ok ?? !r?.error),
            message: r?.message || r?.error || r?.status || (r?.ok ? 'Published' : 'Failed'),
          }))
        );
      } else {
        setResults(
          selectedAccounts.map((a) => ({
            platform: a.platform,
            ok: true,
            message: mode === 'schedule' ? 'Scheduled' : 'Submitted',
          }))
        );
      }
    } catch (err) {
      setError((err as Error).message || 'Publish request failed. Your draft is safe.');
    } finally {
      setSubmitting(false);
    }
  };

  const primaryLabel =
    mode === 'schedule' && scheduleAt
      ? `Schedule for ${new Date(scheduleAt).toLocaleString()}`
      : `Publish to ${selectedIds.length} account${selectedIds.length === 1 ? '' : 's'}`;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Review & publish"
      description="This is your final confirmation. No second dialog will appear."
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={submitting}
            disabled={
              submitting ||
              selectedIds.length === 0 ||
              !videoReady ||
              !draft.title.trim() ||
              draft.title === 'Untitled post'
            }
            onClick={() => handleSubmit()}
          >
            {primaryLabel}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {error && <ErrorState message={error} />}

        {results.length > 0 && (
          <div className="space-y-2 rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] bg-[var(--qs-raised)] p-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[var(--qs-text)]">Results</p>
              {results.some((r) => !r.ok) && (
                <Button
                  variant="secondary"
                  size="sm"
                  loading={submitting}
                  onClick={() =>
                    handleSubmit(results.filter((r) => !r.ok).map((r) => r.platform.toUpperCase()))
                  }
                >
                  Retry failed
                </Button>
              )}
            </div>
            {results.map((r, i) => (
              <div key={i} className="flex items-center justify-between text-xs">
                <span className="font-medium">{r.platform}</span>
                <StatusChip label={r.message} tone={r.ok ? 'success' : 'danger'} />
              </div>
            ))}
          </div>
        )}

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--qs-text-secondary)]">
            Accounts
          </p>
          {accounts.length === 0 ? (
            <p className="text-xs text-[var(--qs-text-secondary)]">No connected accounts found.</p>
          ) : (
            <ul className="space-y-1.5">
              {accounts.map((acc) => {
                const healthy = acc.status === 'CONNECTED' || acc.status === 'ACTIVE';
                const checked = selectedIds.includes(acc.id);
                return (
                  <li key={acc.id}>
                    <label className="flex items-center justify-between gap-2 rounded-[var(--qs-radius-control)] border border-[var(--qs-divider)] px-3 py-2 text-sm cursor-pointer">
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!healthy}
                          onChange={() => toggleAccount(acc.id)}
                        />
                        <span className="truncate font-medium">{acc.name}</span>
                        <span className="text-xs text-[var(--qs-text-secondary)]">{acc.platform}</span>
                      </span>
                      <StatusChip
                        label={
                          !healthy
                            ? 'Reconnect Account'
                            : !videoReady
                              ? 'Video Not Uploaded'
                              : !draft.title.trim() || draft.title === 'Untitled post'
                                ? 'Title Required'
                                : 'Ready'
                        }
                        tone={
                          !healthy
                            ? 'warning'
                            : !videoReady || !draft.title.trim() || draft.title === 'Untitled post'
                              ? 'warning'
                              : 'success'
                        }
                      />
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--qs-text-secondary)]">
            When
          </p>
          <div className="flex gap-2">
            <Button
              variant={mode === 'now' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setMode('now')}
            >
              Publish now
            </Button>
            <Button
              variant={mode === 'schedule' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setMode('schedule')}
            >
              Schedule
            </Button>
          </div>
          {mode === 'schedule' && (
            <input
              type="datetime-local"
              aria-label="Schedule date and time"
              value={scheduleAt}
              onChange={(e) => setScheduleAt(e.target.value)}
              className="mt-2 h-10 w-full rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-3 text-sm"
            />
          )}
        </div>

        {hasYouTube && (
          <div className="space-y-3 rounded-[var(--qs-radius-panel)] border border-[var(--qs-divider)] p-3">
            <p className="text-xs font-semibold text-[var(--qs-text)]">YouTube requirements</p>
            <div>
              <label className="block text-xs font-medium mb-1">Visibility</label>
              <select
                value={ytPrivacy}
                onChange={(e) => setYtPrivacy(e.target.value)}
                className="h-9 w-full rounded-[var(--qs-radius-control)] border border-[var(--qs-input-border)] bg-[var(--qs-surface)] px-2 text-sm"
              >
                <option value="private">Private</option>
                <option value="unlisted">Unlisted</option>
                <option value="public">Public</option>
              </select>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium">Is this video made for kids?</p>
              <div className="flex gap-4 text-xs">
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="ytKids"
                    checked={ytMadeForKids === true}
                    onChange={() => setYtMadeForKids(true)}
                  />
                  Yes
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="ytKids"
                    checked={ytMadeForKids === false}
                    onChange={() => setYtMadeForKids(false)}
                  />
                  No
                </label>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={ytAlteredMedia}
                onChange={(e) => setYtAlteredMedia(e.target.checked)}
              />
              Contains altered or synthetic media
            </label>
          </div>
        )}
      </div>
    </Sheet>
  );
}
