import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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

interface PublishResultItem {
  platform: string;
  accountName: string;
  ok: boolean;
  message: string;
  publishedAt: string;
}

interface PublishSuccessSummary {
  title: string;
  caption: string;
  isScheduled: boolean;
  publishedAt: string;
  items: PublishResultItem[];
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
  const navigate = useNavigate();
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [mode, setMode] = useState<'now' | 'schedule'>('now');
  const [scheduleAt, setScheduleAt] = useState('');
  const [ytPrivacy, setYtPrivacy] = useState('private');
  const [ytMadeForKids, setYtMadeForKids] = useState<boolean | null>(null);
  const [ytAlteredMedia, setYtAlteredMedia] = useState(false);
  const [ytIsShort, setYtIsShort] = useState(draft.videoAspectRatio === '9:16');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Array<{ platform: string; ok: boolean; message: string }>>([]);
  const [successSummary, setSuccessSummary] = useState<PublishSuccessSummary | null>(null);
  const [countdownSec, setCountdownSec] = useState(5);

  useEffect(() => {
    if (!successSummary) return;
    setCountdownSec(5);
    const interval = window.setInterval(() => {
      setCountdownSec((prev) => (prev > 1 ? prev - 1 : 1));
    }, 1000);
    const timer = window.setTimeout(() => {
      setSuccessSummary(null);
      onClose();
      navigate('/dashboard/content');
    }, 4800);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timer);
    };
  }, [successSummary, navigate, onClose]);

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
          isShort: ytIsShort,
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

      const ytRatio =
        draft.videoAspectRatio === '9:16'
          ? '9:16'
          : '16:9';
      const igRatio = videoReady ? '9:16' : '4:5';
      const fbRatio = !videoReady
        ? '4:5'
        : draft.videoAspectRatio === '9:16'
          ? '9:16'
          : '16:9';
      const payload = {
        id: draft.id,
        title: draft.title,
        description: draft.caption,
        caption: draft.caption,
        hashtags: draft.hashtags,
        videoUrl: resolvedVideoUrl,
        thumbnail: draft.thumbnailUrl || undefined,
        thumbnails: draft.thumbnailVariants
          ? {
              youtube: draft.thumbnailVariants[ytRatio] || draft.thumbnailUrl || undefined,
              instagram: draft.thumbnailVariants[igRatio] || draft.thumbnailUrl || undefined,
              facebook: draft.thumbnailVariants[fbRatio] || draft.thumbnailUrl || undefined,
            }
          : undefined,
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
      const nowIso = new Date().toISOString();
      let parsedItems: PublishResultItem[] = [];
      if (Array.isArray(res.results)) {
        parsedItems = res.results.map((r) => {
          const acc = activeAccounts.find((a) => a.platform.toUpperCase() === r.platform.toUpperCase());
          return {
            platform: r.platform,
            accountName: acc?.name || r.platform,
            ok: r.ok,
            message: r.message || r.error || (r.ok ? 'Published' : 'Failed'),
            publishedAt: scheduleIso || nowIso,
          };
        });
      } else if (res.results && typeof res.results === 'object') {
        parsedItems = Object.entries(res.results).map(([platform, r]) => {
          const acc = activeAccounts.find((a) => a.platform.toUpperCase() === platform.toUpperCase());
          return {
            platform: platform.toUpperCase(),
            accountName: acc?.name || platform.toUpperCase(),
            ok: Boolean(r?.ok ?? !r?.error),
            message: r?.message || r?.error || r?.status || (r?.ok ? 'Published' : 'Failed'),
            publishedAt: scheduleIso || nowIso,
          };
        });
      } else {
        parsedItems = activeAccounts.map((a) => ({
          platform: a.platform,
          accountName: a.name,
          ok: true,
          message: mode === 'schedule' ? 'Scheduled' : 'Published',
          publishedAt: scheduleIso || nowIso,
        }));
      }

      setResults(parsedItems.map((i) => ({ platform: i.platform, ok: i.ok, message: i.message })));

      if (parsedItems.length > 0 && parsedItems.every((i) => i.ok)) {
        setSuccessSummary({
          title: draft.title,
          caption: draft.caption,
          isScheduled: mode === 'schedule',
          publishedAt: scheduleIso || nowIso,
          items: parsedItems,
        });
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
    <>
    <Sheet
      open={open}
      onClose={onClose}
      title="Review & publish"
      description="This is your final confirmation. No second dialog will appear."
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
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
                    <label className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 rounded-[var(--qs-radius-control)] border border-[var(--qs-divider)] px-3 py-2 text-sm cursor-pointer">
                      <span className="flex items-center gap-2 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!healthy}
                          onChange={() => toggleAccount(acc.id)}
                          className="shrink-0"
                        />
                        <span className="truncate font-medium">{acc.name}</span>
                        <span className="text-xs text-[var(--qs-text-secondary)] shrink-0">{acc.platform}</span>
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
              variant={mode === 'schedule' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setMode((prev) => (prev === 'schedule' ? 'now' : 'schedule'))}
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
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={ytIsShort}
                onChange={(e) => setYtIsShort(e.target.checked)}
              />
              YouTube Short (embed thumbnail as Frame 1)
            </label>
          </div>
        )}
      </div>
    </Sheet>

    {successSummary && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4 animate-[fadeIn_0.2s_ease-out]">
        <style>{`
          @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
          @keyframes popIn { from { opacity: 0; transform: scale(0.92) translateY(8px); } to { opacity: 1; transform: scale(1) translateY(0); } }
          @keyframes drawCheck { from { stroke-dashoffset: 36; } to { stroke-dashoffset: 0; } }
        `}</style>
        <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl border border-[var(--qs-divider)] bg-[var(--qs-surface)] p-4 sm:p-6 shadow-2xl space-y-4 animate-[popIn_0.28s_cubic-bezier(0.16,1,0.3,1)]">
          <div className="flex flex-col items-center text-center space-y-2.5">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/15 ring-4 ring-emerald-500/10 shadow-[0_0_24px_rgba(16,185,129,0.28)]">
              <svg className="h-8 w-8 text-emerald-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path
                  d="M5 13l4 4L19 7"
                  style={{ strokeDasharray: 36, strokeDashoffset: 0, animation: 'drawCheck 0.45s ease-out forwards' }}
                />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-[var(--qs-text)]">
              {successSummary.isScheduled ? 'Successfully Scheduled!' : 'Successfully Published!'}
            </h3>
            <p className="text-xs text-[var(--qs-text-secondary)]">
              Your post has been {successSummary.isScheduled ? 'scheduled' : 'published'} to the selected platform{successSummary.items.length === 1 ? '' : 's'}.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--qs-divider)] bg-[var(--qs-raised)] p-3.5 space-y-2 text-xs">
            <div>
              <p className="font-semibold text-[var(--qs-text)] truncate">{successSummary.title}</p>
              {successSummary.caption && (
                <p className="mt-0.5 text-[var(--qs-text-secondary)] line-clamp-2">{successSummary.caption}</p>
              )}
            </div>
            <div className="border-t border-[var(--qs-divider)] pt-2 space-y-1.5">
              {successSummary.items.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-medium text-[var(--qs-text)]">{item.platform}</span>
                    <span className="text-[var(--qs-text-secondary)]"> · {item.accountName}</span>
                  </div>
                  <StatusChip label={item.message} tone="success" />
                </div>
              ))}
            </div>
            <p className="text-[11px] text-[var(--qs-text-secondary)] pt-1">
              {successSummary.isScheduled ? 'Scheduled for' : 'Published at'}:{' '}
              {new Date(successSummary.publishedAt).toLocaleString()}
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-[var(--qs-text-secondary)]">
              Redirecting to Content in {countdownSec}s…
            </span>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setSuccessSummary(null);
                onClose();
                navigate('/dashboard/content');
              }}
            >
              View Content
            </Button>
          </div>
        </div>
      </div>
    )}
    </>
  );
}
