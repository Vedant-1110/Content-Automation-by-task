import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  CloudUpload,
  FileText,
  History,
  Image,
  MessageSquareHeart,
  Plus,
  Save,
  Search,
  Share2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { toast, Toaster } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Discover, type ReelRef } from './Discover';
import { Editor, Preview, type IgAccount, type TrainedPrompt } from './Editor';
import { EngagementPanel, type DraftEntry } from './EngagementPanel';
import {
  compose,
  download,
  render,
  type Art,
  type AspectRatio,
  type Brand,
  type Idea,
} from './canvas';
import './workspace.css';

type Settings = {
  brand?: Brand;
  accounts: IgAccount[];
  facebookAccounts: IgAccount[];
  preferences?: Record<string, string>;
  trainedPrompts?: TrainedPrompt[];
  envInstagramConfigured?: boolean;
  cloudinaryConfigured?: boolean;
};

const uuid = () => {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const b = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(b);
  } else {
    for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  }
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

const initial = (s?: Settings) => ({
  id: uuid(),
  step: 0,
  topic: '',
  audience: String(s?.preferences?.audienceDescription || ''),
  voice:
    s?.brand?.voice || String(s?.preferences?.brandVoice || 'Conversational'),
  language: String(s?.preferences?.contentLanguages || 'English'),
  duration: '45 seconds',
  style: 'Hook + Value + CTA',
  objective: 'Educate & Grow Reach',
  cta: 'Save & Comment below',
  instructions: '',
  refs: [] as ReelRef[],
  script: '',
  approved: false,
  versions: [] as string[],
  ratio: '9:16' as AspectRatio,
  customPrompt: '',
  useTrainedPrompts: true,
  arts: [] as Art[],
  selected: 0,
  final: -1,
  title: '',
  titles: [] as string[],
  caption: '',
  facebookCaption: '',
  hashtags: '',
  keywords: '',
  altText: '',
  firstComment: '',
  audioTip: '',
  videoUrl: '',
  accountId: s?.accounts[0]?.id || '',
  shareToFeed: true,
  crossPostFacebook: Boolean(s?.facebookAccounts?.length),
  facebookAccountId: s?.facebookAccounts[0]?.id || '',
  schedule: '',
});

type Draft = ReturnType<typeof initial>;

const steps = [
  'Discover Top 10',
  'Script Studio',
  'Cover & Thumbnail',
  'Video & AI Captions',
  'Schedule & Publish',
  'Reels, Stats & Comments',
];

const icons = [
  Search,
  Clapperboard,
  Image,
  FileText,
  CloudUpload,
  MessageSquareHeart,
];

const api = <T,>(path: string, data?: unknown, method = 'POST') =>
  apiFetch<T>(
    '/instagram/' + path,
    data ? { method, body: JSON.stringify(data) } : {},
  );

function readVideo(file: File) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(Error('Cannot read video file'));
    r.readAsDataURL(file);
  });
}

function readTextFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(Error('Cannot read script file'));
    r.readAsText(file);
  });
}

export function InstagramWorkspace() {
  const [s, setSettings] = useState<Settings>({
    accounts: [],
    facebookAccounts: [],
    trainedPrompts: [],
  });
  const [d, set] = useState(() => initial());
  const [entries, setEntries] = useState<DraftEntry[]>([]);
  const [busy, setBusy] = useState('');
  const [status, setStatus] = useState('New draft');
  const [error, setError] = useState('');
  const [file, setFile] = useState<File>();
  const [previewUrl, setPreviewUrl] = useState('');
  const [receipt, setReceipt] = useState<DraftEntry>();

  const queue = useRef(Promise.resolve());
  const dirty = useRef(false);
  const revision = useRef(0);

  function patch(data: Partial<Draft>) {
    dirty.current = true;
    revision.current++;
    setStatus('Unsaved');
    set((prev) => ({ ...prev, ...data }));
  }

  function errorMessage(e: unknown) {
    const m = (e as Error).message;
    setError(m);
    toast.error(m);
  }

  async function run(name: string, fn: () => Promise<void>) {
    setBusy(name);
    setError('');
    try {
      await fn();
    } catch (e) {
      errorMessage(e);
    } finally {
      setBusy('');
    }
  }

  const save = useCallback((snapshot: Draft) => {
    const rev = revision.current;
    setStatus('Saving…');
    queue.current = queue.current
      .catch(() => {})
      .then(async () => {
        await api('drafts/' + snapshot.id, snapshot, 'PUT');
        if (rev === revision.current) {
          dirty.current = false;
          setStatus('Saved');
        }
      })
      .catch((e) => {
        setStatus('Save failed');
        throw e;
      });
    return queue.current;
  }, []);

  useEffect(() => {
    api<Settings>('workspace')
      .then((v) => {
        setSettings(v);
        set((prev) => {
          const defaults = initial(v);
          if (!revision.current) return { ...defaults, step: prev.step };
          return {
            ...prev,
            accountId: prev.accountId || defaults.accountId,
            facebookAccountId:
              prev.facebookAccountId || defaults.facebookAccountId,
          };
        });
      })
      .catch(errorMessage);
  }, []);

  useEffect(() => {
    if (!dirty.current) return;
    const timer = setTimeout(() => {
      if (dirty.current) void save(d).catch(errorMessage);
    }, 850);
    return () => clearTimeout(timer);
  }, [d, save]);

  useEffect(() => {
    if (!file) {
      setPreviewUrl('');
      return;
    }
    const u = URL.createObjectURL(file);
    setPreviewUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const latest = useRef(d);
  useEffect(() => {
    latest.current = d;
  }, [d]);

  useEffect(
    () => () => {
      if (dirty.current) void save(latest.current).catch(errorMessage);
    },
    [save],
  );

  const { step, arts, selected, final } = d;
  const account = s.accounts.find((a) => a.id === d.accountId);
  const fbAccount = s.facebookAccounts.find((a) => a.id === d.facebookAccountId);
  const title = d.title || d.topic;
  const trainedKeywords = Array.from(
    new Set((s.trainedPrompts || []).flatMap((p) => p.keywords || [])),
  );

  function go(nextStep: number) {
    if (nextStep === 5) {
      void run('Loading reels, stats & history', async () => {
        if (dirty.current) await save(d);
        setEntries(await api<DraftEntry[]>('drafts', undefined, 'GET'));
        set({ ...d, step: nextStep });
      });
    } else if (!d.topic && !d.script && !arts.length && !d.refs.length && !dirty.current) {
      set({ ...d, step: nextStep });
    } else {
      patch({ step: nextStep });
    }
  }

  function open(entry?: DraftEntry) {
    if (
      file &&
      !confirm('Switch projects? You will need to reselect your local video.')
    )
      return;
    void run('Opening project', async () => {
      if (dirty.current) await save(d);
      const next = entry
        ? (await api<{ state: Draft }>('drafts/' + entry.id, undefined, 'GET')).state
        : initial(s);
      revision.current++;
      dirty.current = false;
      set({ ...initial(s), ...next });
      setReceipt(entry);
      setFile(undefined);
      setStatus(entry ? 'Saved' : 'New draft');
    });
  }

  const runCreative = (action: string, at?: number) =>
    void run(
      action === 'art' || action === 'custom_art'
        ? 'Designing Instagram cover…'
        : 'Writing with Gemini AI…',
      async () => {
        if (
          action !== 'custom_art' &&
          !d.topic.trim() &&
          !d.script.trim() &&
          !d.refs.length
        ) {
          throw Error(
            'Select 1–3 reels or enter a topic in Script Studio first.',
          );
        }
        if (
          action === 'art' &&
          !d.approved &&
          !d.script.trim() &&
          !d.customPrompt.trim()
        ) {
          throw Error(
            'Approve or upload a script first (or paste a custom thumbnail prompt).',
          );
        }
        if (
          action === 'art' &&
          arts.length &&
          at === undefined &&
          !confirm('Replace all cover variations?')
        ) {
          return;
        }
        const brief = {
          topic:
            d.topic.trim() ||
            d.refs.map((r) => r.title).filter(Boolean).join(' + '),
          script: d.script,
          refs: d.refs.map((r) => ({
            title: r.title,
            caption: r.caption,
            ownerUsername: r.ownerUsername,
            viewCount: r.viewCount,
            likeCount: r.likeCount,
            commentCount: r.commentCount,
            thumbnailUrl: r.thumbnailUrl,
            videoUrl: r.videoUrl,
            topComments: r.topComments,
            permalink: r.permalink,
          })),
          title: d.title,
          audience: d.audience,
          voice: d.voice,
          language: d.language,
          duration: d.duration,
          style: d.style,
          objective: d.objective,
          cta: d.cta,
          instructions: d.instructions,
          customPrompt: d.customPrompt,
          useTrainedPrompts: d.useTrainedPrompts,
        };

        const data = await api<Partial<Draft> & { ideas?: Idea[] }>('creative', {
          action,
          brief,
          index: at === undefined ? undefined : arts[at]?.i,
        });

        if (action === 'art' || action === 'custom_art') {
          const next = (data.ideas || []).map((v) =>
            compose(v, s.brand, d.ratio),
          );
          if (action === 'custom_art' && next[0]) {
            patch({
              arts: [next[0], ...arts.slice(0, 4)],
              selected: 0,
              final: 0,
            });
          } else {
            patch(
              at === undefined
                ? { arts: next, selected: 0, final: -1 }
                : {
                    arts: arts.map((a, i) => (at === i ? next[0] : a)),
                    selected: at,
                    final: at === final ? -1 : final,
                  },
            );
          }
          if (next.some((a) => !a.image)) {
            toast.warning(
              'Cloudflare FLUX image generation unavailable. Template fallback used.',
            );
          }
        } else if (action === 'SEO') {
          patch({
            titles: data.titles || [],
            title: d.title || data.titles?.[0] || d.topic,
            caption: data.caption || '',
            facebookCaption: data.facebookCaption || data.caption || '',
            hashtags: data.hashtags || '',
            keywords: data.keywords || '',
            altText: data.altText || '',
            firstComment: data.firstComment || '',
            audioTip: data.audioTip || '',
          });
          toast.success('AI captions, hashtags & search keywords generated!');
        } else {
          patch({
            script: data.script || '',
            approved: false,
            versions: [
              ...new Set(
                [...d.versions, d.script, data.script!].filter(Boolean),
              ),
            ],
          });
        }
      },
    );

  async function handleSaveTrainedPrompt(
    name: string,
    prompt: string,
    keywords: string[],
  ) {
    const res = await api<{ prompt: TrainedPrompt }>('prompts', {
      name,
      prompt,
      keywords,
    });
    setSettings((prev) => ({
      ...prev,
      trainedPrompts: [res.prompt, ...(prev.trainedPrompts || [])],
    }));
  }

  async function handleDeleteTrainedPrompt(id: string) {
    await api('prompts/' + id, undefined, 'DELETE');
    setSettings((prev) => ({
      ...prev,
      trainedPrompts: (prev.trainedPrompts || []).filter((p) => p.id !== id),
    }));
    toast.success('Removed preset from training library');
  }

  function handleScriptFileUpload(f?: File) {
    if (!f) return;
    void readTextFile(f)
      .then((text) => {
        const clean = text.trim();
        if (!clean) throw Error('Uploaded script file is empty.');
        patch({
          script: clean,
          approved: false,
          versions: [
            ...new Set([...d.versions, d.script, clean].filter(Boolean)),
          ],
          topic: d.topic || f.name.replace(/\.[^.]+$/, ''),
        });
        toast.success(`Loaded script from ${f.name}`);
      })
      .catch(errorMessage);
  }

  function chooseVideo(f?: File) {
    if (!f) return;
    if (!f.type.startsWith('video/') || f.size > 70 * 1024 * 1024) {
      errorMessage(Error('Select a video file up to 70 MB.'));
      return;
    }
    setFile(f);
  }

  function publish(mode: 'now' | 'schedule') {
    void run(
      mode === 'schedule' ? 'Uploading & scheduling…' : 'Uploading & publishing…',
      async () => {
        if (!d.accountId) {
          throw Error(
            'Select a connected Instagram account (or connect one in Connected Accounts).',
          );
        }
        if (!file && !d.videoUrl.trim()) {
          throw Error('Select a video from your computer or paste a public video URL.');
        }
        if (mode === 'schedule' && !(Date.parse(d.schedule) > Date.now())) {
          throw Error('Choose a future local date and time.');
        }
        if (d.crossPostFacebook && !d.facebookAccountId) {
          throw Error('Choose a Facebook Page for 1-click cross-posting, or uncheck Facebook.');
        }

        const fullCaption = [d.caption, d.hashtags].filter(Boolean).join('\n\n');
        const fullFbCaption = [d.facebookCaption || d.caption, d.hashtags]
          .filter(Boolean)
          .join('\n\n');

        const summary = [
          mode === 'schedule'
            ? `Schedule for ${new Date(d.schedule).toLocaleString()}`
            : 'Publish now to Instagram',
          `Account: ${account?.name || d.accountId}`,
          d.crossPostFacebook
            ? `1-Click Facebook Cross-Post: ${fbAccount?.name || 'Selected Page'}`
            : 'Facebook Cross-Post: Off',
          `Video: ${file ? file.name : d.videoUrl}`,
          `Cover: ${arts[final] ? 'Custom Cover Studio design' : 'Auto frame'}`,
        ].join('\n');

        if (!confirm(summary + '\n\nProceed with upload?')) return;

        await save(d);
        const cover = arts[final]
          ? (await render(arts[final])).jpeg.split(',')[1]
          : undefined;

        const payload = {
          approved: true as const,
          id: d.id,
          accountId: d.accountId,
          title: title || 'Instagram Reel',
          caption: fullCaption,
          shareToFeed: d.shareToFeed,
          scheduleAt:
            mode === 'schedule' ? new Date(d.schedule).toISOString() : undefined,
          cover,
          video: file ? await readVideo(file) : undefined,
          videoUrl: d.videoUrl.trim() || undefined,
          crossPostFacebook: d.crossPostFacebook,
          facebookAccountId: d.crossPostFacebook
            ? d.facebookAccountId
            : undefined,
          facebookTitle: title || 'Instagram Reel',
          facebookCaption: fullFbCaption,
        };

        const res = await api<{
          ok: boolean;
          scheduled: boolean;
          status: string;
          result: DraftEntry['result'];
        }>('publish', payload);

        setReceipt({
          id: d.id,
          title: title || 'Instagram Reel',
          updatedAt: new Date().toISOString(),
          status: res.status,
          result: res.result,
        });

        if (res.scheduled) {
          toast.success('Reel uploaded to Cloudinary & scheduled!');
        } else if (res.result?.facebook && !res.result.facebook.ok) {
          toast.warning(
            `Instagram published! Facebook cross-post note: ${res.result.facebook.error}`,
          );
        } else if (res.result?.facebook?.ok) {
          toast.success('Published to BOTH Instagram and Facebook!');
        } else {
          toast.success('Reel published to Instagram!');
        }
      },
    );
  }

  function crossPostFacebookOnly() {
    void run('1-Click uploading to Facebook…', async () => {
      if (!d.facebookAccountId) {
        throw Error('Connect and select a Facebook Page first.');
      }
      if (!file && !d.videoUrl.trim()) {
        throw Error('Select a video file or paste a public video URL first.');
      }
      const fullFbCaption = [d.facebookCaption || d.caption, d.hashtags]
        .filter(Boolean)
        .join('\n\n');

      const res = await api<{
        ok: boolean;
        facebook: { ok: boolean; id: string; url: string };
      }>('crosspost-facebook', {
        draftId: d.id,
        facebookAccountId: d.facebookAccountId,
        videoUrl: d.videoUrl.trim() || undefined,
        video: file ? await readVideo(file) : undefined,
        title: title || 'Reel Video',
        description: fullFbCaption,
      });

      setReceipt((prev) => ({
        id: d.id,
        title: title || 'Reel Video',
        updatedAt: new Date().toISOString(),
        status: prev?.status || 'Published',
        result: {
          ...prev?.result,
          facebook: res.facebook,
        },
      }));
      toast.success('Uploaded to Facebook Page in 1 click!');
    });
  }

  const words = d.script.trim().split(/\s+/).filter(Boolean).length;
  const done = [
    d.refs.length > 0,
    d.approved,
    Boolean(arts[final]),
    Boolean(d.caption.trim() && (file || d.videoUrl.trim())),
    Boolean(receipt?.result),
    false,
  ];

  const field = (
    key: keyof Draft,
    name: string,
    multi = false,
    type = 'text',
  ) => (
    <label>
      {name}
      {multi ? (
        <textarea
          rows={4}
          value={String(d[key] ?? '')}
          onChange={(e) => patch({ [key]: e.target.value })}
        />
      ) : (
        <input
          type={type}
          value={String(d[key] ?? '')}
          onChange={(e) => patch({ [key]: e.target.value })}
        />
      )}
    </label>
  );

  const select = (key: keyof Draft, name: string, options: string[][]) => (
    <label>
      {name}
      <select
        value={String(d[key] ?? '')}
        onChange={(e) => patch({ [key]: e.target.value })}
      >
        {options.map(([v, label]) => (
          <option value={v} key={v}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );

  const saveButton = (
    <button
      type="button"
      onClick={() =>
        void run('Saving', async () => {
          await save(d);
          toast.success('Draft saved');
        })
      }
    >
      <Save />
      Save draft
    </button>
  );

  return (
    <>
      <Toaster richColors position="bottom-right" />
      <div className="ig">
        <div className="row">
          <span className="mark">
            <Camera />
          </span>
          <h1>Instagram Automation</h1>
          <small role="status">{status}</small>
          <button type="button" disabled={!!busy} onClick={() => go(5)}>
            <MessageSquareHeart />
            Live Reels &amp; Comments
          </button>
          <button type="button" disabled={!!busy} onClick={() => open()}>
            <Plus />
            New Reel
          </button>
        </div>

        <fieldset disabled={!!busy} className="stack">
          <nav>
            {steps.map((name, i) => {
              const Icon = icons[i];
              return (
                <button
                  type="button"
                  key={name}
                  aria-current={step === i ? 'step' : undefined}
                  onClick={() => go(i)}
                >
                  <span>{done[i] ? <Check /> : '0' + (i + 1)}</span>
                  <Icon />
                  {name}
                </button>
              );
            })}
          </nav>

          {error && <section role="alert">{error}</section>}
          {busy && (
            <div className="skeleton" style={{ height: 48 }}>
              {busy}
            </div>
          )}

          {/* Step 0: Top 10 Reels + Select 1-3 */}
          <div hidden={step !== 0}>
            <Discover
              selected={d.refs}
              trainedKeywords={trainedKeywords}
              onSelectChange={(refs) =>
                patch({
                  refs,
                  topic:
                    d.topic ||
                    refs
                      .map((r) => r.title)
                      .filter(Boolean)
                      .slice(0, 2)
                      .join(' · '),
                })
              }
              onProceed={() =>
                patch({
                  step: 1,
                  topic:
                    d.topic ||
                    d.refs
                      .map((r) => r.title)
                      .filter(Boolean)
                      .slice(0, 2)
                      .join(' · '),
                })
              }
            />
          </div>

          {/* Step 1: Script Studio + Upload your own script */}
          {step === 1 && (
            <div className="split">
              <section>
                <h2>Creative brief (1–3 Selected Reels)</h2>
                {!d.refs.length ? (
                  <div className="row">
                    <p>No reference reels selected yet.</p>
                    <button type="button" onClick={() => go(0)}>
                      Pick 1–3 Reels
                    </button>
                  </div>
                ) : (
                  <div className="stack">
                    {d.refs.map((ref, idx) => (
                      <div key={ref.id} className="row" style={{ alignItems: 'center' }}>
                        <span className="pill">#{idx + 1}</span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <b>{ref.title}</b>
                          <p className="line-clamp-1">
                            {ref.ownerUsername ? '@' + ref.ownerUsername + ' · ' : ''}
                            {ref.caption}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label="Remove reference"
                          onClick={() =>
                            patch({
                              refs: d.refs.filter((r) => r.id !== ref.id),
                            })
                          }
                        >
                          <X />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {field('topic', 'Reel Topic / Core Idea')}
                {field('audience', 'Target audience')}
                {field('voice', 'Brand voice')}
                <div className="split">
                  {field('language', 'Language')}
                  {field('duration', 'Reel duration')}
                  {field('style', 'Content style')}
                  {field('objective', 'Objective')}
                </div>
                {field('cta', 'Call to action')}
                {field('instructions', 'Additional instructions', true)}
              </section>

              <section>
                <div className="row">
                  <h2>Script Studio</h2>
                  <label className="tool ml-auto">
                    <Upload />
                    Upload your own script (.txt / .md)
                    <input
                      hidden
                      type="file"
                      accept=".txt,.md,.srt,text/plain"
                      onChange={(e) => {
                        handleScriptFileUpload(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className="primary"
                    onClick={() =>
                      runCreative(d.script ? 'Regenerate' : 'Generate')
                    }
                  >
                    <Sparkles />
                    {d.script ? 'Regenerate' : 'Generate script'}
                  </button>
                </div>
                <p>
                  Generate an AI script from your 1–3 selected reels, or upload
                  your own script file / paste directly below.
                </p>
                <div className="row">
                  {['Shorten', 'Expand', 'Change tone'].map((a) => (
                    <button
                      type="button"
                      key={a}
                      disabled={!words}
                      onClick={() => runCreative(a)}
                    >
                      {a}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={!words}
                    onClick={() =>
                      void navigator.clipboard
                        .writeText(d.script)
                        .then(() => toast.success('Copied'))
                        .catch(errorMessage)
                    }
                  >
                    Copy
                  </button>
                  <button
                    type="button"
                    disabled={!words}
                    onClick={() =>
                      download(
                        'data:text/plain;charset=utf-8,' +
                          encodeURIComponent(d.script),
                        'instagram-script.txt',
                      )
                    }
                  >
                    Download
                  </button>
                </div>
                {!!d.versions.length && (
                  <select
                    aria-label="Restore version"
                    value=""
                    onChange={(e) =>
                      patch({
                        script: d.versions[+e.target.value],
                        approved: false,
                      })
                    }
                  >
                    <option disabled value="">
                      Restore script version
                    </option>
                    {d.versions.map((_, i) => (
                      <option key={i} value={i}>
                        Version {i + 1}
                      </option>
                    ))}
                  </select>
                )}
                <textarea
                  className="script"
                  aria-label="Script"
                  value={d.script}
                  onChange={(e) =>
                    patch({ script: e.target.value, approved: false })
                  }
                  placeholder={
                    '[00:00] Hook (first 2 seconds)\n\n[00:03] Pattern Interrupt\n\n[00:08] Core Value / Steps\n\n[00:35] Visual & On-Screen Text Cues\n\n[00:45] Call to Action'
                  }
                />
                <small>
                  {words} words · ~{Math.ceil((words / 145) * 60)} seconds at
                  145 wpm
                </small>
                <div className="row">
                  {saveButton}
                  <button
                    type="button"
                    className="primary"
                    disabled={!words}
                    onClick={() =>
                      patch({
                        approved: true,
                        versions: [...new Set([...d.versions, d.script])],
                        step: 2,
                      })
                    }
                  >
                    Approve script &amp; continue
                  </button>
                </div>
              </section>
            </div>
          )}

          {/* Step 2: Cover & Thumbnail Studio + Paste Prompt + Train Search Engine */}
          {step === 2 && (
            <Editor
              key={d.id + ':' + (arts[selected]?.prompt || '') + ':' + d.ratio}
              arts={arts}
              selected={selected}
              final={final}
              title={title}
              account={account}
              brand={s.brand}
              ratio={d.ratio}
              onRatioChange={(ratio) => patch({ ratio })}
              customPrompt={d.customPrompt}
              onCustomPromptChange={(customPrompt) => patch({ customPrompt })}
              trainedPrompts={s.trainedPrompts || []}
              useTrainedPrompts={d.useTrainedPrompts}
              onToggleTrainedPrompts={(useTrainedPrompts) =>
                patch({ useTrainedPrompts })
              }
              onSaveTrainedPrompt={handleSaveTrainedPrompt}
              onDeleteTrainedPrompt={handleDeleteTrainedPrompt}
              change={(arts, selected, final) =>
                patch({ arts, selected, final })
              }
              generate={(i) => runCreative('art', i)}
              generateCustom={() => runCreative('custom_art')}
            />
          )}

          {/* Step 3 & 4: Video Upload + AI Captions + Schedule/Publish + 1-Click Facebook */}
          {(step === 3 || step === 4) && (
            <div className="split">
              <section>
                <h2>Video &amp; Cover Preview</h2>
                <label
                  className="drop"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    chooseVideo(e.dataTransfer.files[0]);
                  }}
                >
                  <CloudUpload />
                  {file?.name || 'Drop a Reel/video from computer or browse'}
                  <small>MP4 / MOV up to 70 MB · uploaded via Cloudinary</small>
                  <input
                    hidden
                    type="file"
                    accept="video/mp4,video/quicktime,video/*"
                    onChange={(e) => chooseVideo(e.target.files?.[0])}
                  />
                </label>
                {field('videoUrl', 'Or paste public video URL (optional)')}
                {previewUrl && (
                  <video
                    controls
                    src={previewUrl}
                    className="w-full max-h-80 rounded-lg"
                  />
                )}
                <h3>Final Cover / Thumbnail</h3>
                {arts[final] ? (
                  <Preview art={arts[final]} />
                ) : (
                  <button type="button" onClick={() => go(2)}>
                    Choose or generate a cover
                  </button>
                )}

                {receipt?.result && (
                  <section style={{ padding: 12 }}>
                    <b>Status: {receipt.status}</b>
                    {receipt.result.url && (
                      <a
                        href={receipt.result.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        View on Instagram · Cover: {receipt.result.coverStatus}
                      </a>
                    )}
                    {receipt.result.facebook?.ok && receipt.result.facebook.url && (
                      <a
                        href={receipt.result.facebook.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        View 1-Click Cross-Post on Facebook
                      </a>
                    )}
                    {receipt.result.facebook && !receipt.result.facebook.ok && (
                      <small role="alert">
                        Facebook error: {receipt.result.facebook.error}
                      </small>
                    )}
                  </section>
                )}
              </section>

              <section>
                {step === 3 ? (
                  <>
                    <div className="row">
                      <h2>AI Captions, Hashtags &amp; SEO</h2>
                      <button
                        type="button"
                        className="primary ml-auto"
                        onClick={() => runCreative('SEO')}
                      >
                        <Sparkles />
                        Generate captions &amp; AI details
                      </button>
                    </div>
                    {d.titles.length > 0 && (
                      <div className="stack">
                        <small>Pick a hook title:</small>
                        {d.titles.map((t, i) => (
                          <button
                            type="button"
                            key={i}
                            onClick={() => patch({ title: t })}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    )}
                    {field('title', 'Reel / Video Title')}
                    {field('caption', 'Instagram Caption · AI generated', true)}
                    {field('hashtags', 'Hashtags')}
                    {field('keywords', 'Search Engine Keywords (Instagram SEO)')}
                    {field('altText', 'Alt Text (accessibility & search)')}
                    {field('firstComment', 'AI Suggested First Comment', true)}
                    {field('audioTip', 'Suggested Audio / Music Vibe')}
                    {field(
                      'facebookCaption',
                      'Facebook 1-Click Cross-Post Caption',
                      true,
                    )}
                  </>
                ) : (
                  <>
                    <h2>Schedule &amp; Publish (+ 1-Click Facebook)</h2>
                    {select('accountId', 'Connected Instagram account', [
                      ['', 'Choose an authorized Instagram account'],
                      ...s.accounts.map((a) => [
                        a.id,
                        `${a.name}${a.handle ? ` (${a.handle})` : ''}`,
                      ]),
                    ])}
                    {!s.accounts.length && (
                      <p>
                        Connect an Instagram Business/Creator account in
                        Connected Accounts (or configure INSTAGRAM_ACCOUNT_ID in
                        backend/.env).
                      </p>
                    )}
                    {!s.cloudinaryConfigured && (
                      <p role="alert">
                        Cloudinary credentials are missing in backend/.env.
                        Local video file uploads require Cloudinary, or paste a
                        public video URL on the left.
                      </p>
                    )}

                    <label className="row font-normal cursor-pointer">
                      <input
                        type="checkbox"
                        checked={d.shareToFeed}
                        onChange={(e) => patch({ shareToFeed: e.target.checked })}
                      />
                      Also share Reel to main Instagram profile grid/feed
                    </label>

                    <section style={{ padding: 14 }}>
                      <label className="row cursor-pointer">
                        <input
                          type="checkbox"
                          checked={d.crossPostFacebook}
                          onChange={(e) =>
                            patch({ crossPostFacebook: e.target.checked })
                          }
                        />
                        <Share2 className="text-blue-600" />
                        <span>
                          1-Click Cross-Post same Reel/Video to Facebook Page
                        </span>
                      </label>
                      {d.crossPostFacebook && (
                        <>
                          {select('facebookAccountId', 'Facebook Page / Account', [
                            ['', 'Choose a connected Facebook Page'],
                            ...s.facebookAccounts.map((a) => [
                              a.id,
                              `${a.name}${a.handle ? ` (${a.handle})` : ''}`,
                            ]),
                          ])}
                          {!s.facebookAccounts.length && (
                            <p>
                              Connect a Facebook Page in Connected Accounts to
                              enable 1-click Facebook cross-posting.
                            </p>
                          )}
                          {field(
                            'facebookCaption',
                            'Facebook Video Description',
                            true,
                          )}
                        </>
                      )}
                    </section>

                    {field(
                      'schedule',
                      'Schedule Date & Time (optional — leave blank to publish now)',
                      false,
                      'datetime-local',
                    )}

                    <div className="row">
                      <button
                        type="button"
                        className="primary"
                        onClick={() => publish('now')}
                      >
                        <CloudUpload />
                        {d.crossPostFacebook
                          ? 'Publish Now (IG + 1-Click FB)'
                          : 'Publish Now to Instagram'}
                      </button>
                      <button
                        type="button"
                        disabled={!d.schedule}
                        onClick={() => publish('schedule')}
                      >
                        Schedule Reel
                      </button>
                      <button
                        type="button"
                        className="fb-btn"
                        disabled={!d.facebookAccountId}
                        onClick={crossPostFacebookOnly}
                      >
                        <Share2 />
                        1-Click Upload to Facebook Only
                      </button>
                    </div>
                  </>
                )}
                <div className="row">
                  {saveButton}
                  {step === 4 && (
                    <button type="button" onClick={() => go(5)}>
                      <History /> Go to Reels, Stats &amp; Comments
                    </button>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* Step 5: Live Reels, Likes, Views, Comments & Content History */}
          {step === 5 && (
            <EngagementPanel
              accounts={s.accounts}
              defaultAccountId={d.accountId}
              suggestedFirstComment={d.firstComment}
              voice={d.voice}
              entries={entries}
              onOpenDraft={open}
            />
          )}

          <div className="row">
            <button type="button" disabled={!step} onClick={() => go(step - 1)}>
              <ChevronLeft />
              Back
            </button>
            <button
              type="button"
              className="primary ml-auto"
              disabled={step === 5}
              onClick={() => go(step + 1)}
            >
              Next
              <ChevronRight />
            </button>
          </div>
        </fieldset>
      </div>
    </>
  );
}
