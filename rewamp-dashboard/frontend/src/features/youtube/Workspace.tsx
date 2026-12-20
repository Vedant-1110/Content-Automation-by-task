import { useCallback, useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Save,
  Clapperboard,
  Image,
  Search,
  FileText,
  Plus,
  Play,
} from 'lucide-react';
import { toast, Toaster } from 'sonner';
import { apiFetch, getStoredToken } from '../../lib/api';
import { Discover, type Video } from './Discover';
import { Editor, Preview, type Channel } from './Editor';
import { ThumbnailGeneratorPanel } from '../studio/ThumbnailGeneratorPanel';
import {
  compose,
  render,
  download,
  type Idea,
  type Brand,
  type Art,
} from './canvas';
import './workspace.css';
type Settings = {
  brand?: Brand;
  channels: Channel[];
  preferences?: Record<string, string>;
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
  duration: String(s?.preferences?.preferredVideoLength || '5 minutes'),
  style: 'Explainer',
  objective: 'Educate',
  cta: 'Subscribe',
  instructions: '',
  ref: undefined as Video | undefined,
  script: '',
  approved: false,
  versions: [] as string[],
  arts: [] as Art[],
  selected: 0,
  final: -1,
  title: '',
  titles: [] as string[],
  description: '',
  tags: '',
  hashtags: '',
  category: '27',
  chapters: '',
  comment: '',
  channel: s?.channels[0]?.id || '',
  privacy: 'private',
  kids: '',
  synthetic: '',
  notify: true,
  schedule: '',
  short: false,
});
type Draft = ReturnType<typeof initial>;
type Entry = {
  id: string;
  title: string;
  thumbnail?: string;
  platform?: string;
  contentType?: string;
  updatedAt: string;
  createdAt?: string;
  scheduledAt?: string | null;
  publishedAt?: string | null;
  status: string;
  result?: { url: string; thumbnailStatus: string; channelId?: string };
};
const steps = [
  'Discover Trends',
  'Script Studio',
  'Thumbnail Studio',
  'Video Details',
  'Upload & Publish',
];
const icons = [Search, Clapperboard, Image, FileText, CloudUpload];
const api = <T,>(path: string, data?: unknown, method = 'POST') =>
  apiFetch<T>(
    '/youtube/' + path,
    data ? { method, body: JSON.stringify(data) } : {},
  );
function read(file: File) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(Error('Cannot read video'));
    r.readAsDataURL(file);
  });
}
function upload(
  data: unknown,
  x: XMLHttpRequest,
  progress: (n: number) => void,
) {
  return new Promise<Entry>((resolve, reject) => {
    x.open('POST', '/api/youtube/upload');
    x.setRequestHeader('Content-Type', 'application/json');
    const token = getStoredToken();
    if (token) x.setRequestHeader('Authorization', 'Bearer ' + token);
    x.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.round((e.loaded / e.total) * 100));
    };
    x.responseType = 'json';
    x.onload = () =>
      x.status === 200
        ? resolve(x.response)
        : reject(Error(x.response?.error || 'Upload failed'));
    x.onerror = x.onabort = () =>
      reject(
        Error('Transfer interrupted. Check YouTube Studio before retrying.'),
      );
    x.send(JSON.stringify(data));
  });
}
export function YoutubeWorkspace() {
  const location = useLocation();
  const navigate = useNavigate();
  const historyRoute = location.pathname.includes('/youtube/history');
  const draftsRoute = location.pathname.endsWith('/youtube/drafts');
  const contentId = location.pathname.match(/\/youtube\/history\/([^/]+)/)?.[1];
  const [s, settings] = useState<Settings>({ channels: [] }),
    [d, set] = useState(() => ({ ...initial(), step: historyRoute || draftsRoute ? 5 : 0 })),
    [entries, list] = useState<Entry[]>([]),
    [busy, work] = useState(''),
    [status, label] = useState('New draft'),
    [error, fail] = useState(''),
    [file, video] = useState<File>(),
    [url, preview] = useState(''),
    [progress, track] = useState(-1),
    [receipt, result] = useState<Entry>(),
    [retry, retryable] = useState(''),
    [historySearch, setHistorySearch] = useState(''),
    [historyStatus, setHistoryStatus] = useState('all'),
    [historyType, setHistoryType] = useState('all'),
    [historyFrom, setHistoryFrom] = useState(''),
    [historyTo, setHistoryTo] = useState('');
  const request = useRef<XMLHttpRequest | null>(null),
    queue = useRef(Promise.resolve()),
    dirty = useRef(false),
    revision = useRef(0);
  function patch(data: Partial<Draft>) {
    dirty.current = true;
    revision.current++;
    label('Unsaved');
    set((prev) => ({ ...prev, ...data }));
  }
  function errorMessage(e: unknown) {
    const m = (e as Error).message;
    fail(m);
    toast.error(m);
  }
  async function run(name: string, fn: () => Promise<void>) {
    work(name);
    fail('');
    try {
      await fn();
    } catch (e) {
      errorMessage(e);
    } finally {
      work('');
    }
  }
  async function loadHistory() {
    const params = new URLSearchParams();
    if (historySearch.trim()) params.set('q', historySearch.trim());
    if (!draftsRoute && historyStatus !== 'all') params.set('status', historyStatus);
    if (historyFrom) params.set('from', new Date(historyFrom).toISOString());
    if (historyTo) params.set('to', new Date(historyTo + 'T23:59:59').toISOString());
    const response = await api<{ items: Entry[] }>(draftsRoute ? 'drafts?' + params : 'history?' + params);
    list(response.items);
  }
  const save = useCallback((snapshot: Draft) => {
    const rev = revision.current;
    label('Saving…');
    queue.current = queue.current
      .catch(() => {})
      .then(async () => {
        await api('drafts/' + snapshot.id, snapshot, 'PUT');
        if (rev === revision.current) {
          dirty.current = false;
          label('Saved');
        }
      })
      .catch((e) => {
        label('Save failed');
        throw e;
      });
    return queue.current;
  }, []);
  useEffect(() => {
    api<Settings>('workspace')
      .then((v) => {
        settings(v);
        set((prev) => {
          const defaults = initial(v);
          if (!revision.current) return { ...defaults, step: prev.step };
          return { ...prev, channel: prev.channel || defaults.channel };
        });
      })
      .catch(errorMessage);
  }, []);
  useEffect(() => {
    if (!historyRoute && !draftsRoute) return;
    if (contentId) {
      void run('Opening content', async () => {
        const response = await api<{ state: Draft }>('history/' + contentId);
        revision.current++;
        dirty.current = false;
        set({ ...response.state, step: response.state.step === 5 ? 1 : response.state.step });
        label('Saved');
      });
    } else {
      void run(draftsRoute ? 'Loading drafts' : 'Loading history', loadHistory);
    }
  }, [location.pathname]);
  useEffect(() => {
    if (!dirty.current) return;
    const timer = setTimeout(() => {
      if (dirty.current) void save(d).catch(errorMessage);
    }, 850);
    return () => clearTimeout(timer);
  }, [d, save]);
  useEffect(() => {
    if (!file) {
      preview('');
      return;
    }
    const u = URL.createObjectURL(file);
    preview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  useEffect(() => {
    const guard = (e: BeforeUnloadEvent) => {
      if (dirty.current || request.current) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, []);
  const latest = useRef(d);
  useEffect(() => {
    latest.current = d;
  }, [d, save]);
  useEffect(
    () => () => {
      if (dirty.current) void save(latest.current).catch(errorMessage);
    },
    [save],
  );
  const { step, arts, selected, final } = d;
  useEffect(() => {
    const node = document.querySelector<HTMLElement>('.yt nav [aria-current]');
    node?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    node?.closest('main')?.scrollTo({ top: 0 });
  }, [step]);
  const channel = s.channels.find((c) => c.id === d.channel);
  const title = d.title || d.topic;
  const visibleEntries = entries.filter((entry) => historyType === 'all' || (entry.contentType || 'Video') === historyType);
  function go(step: number) {
    if (step === 5) {
      void run('Loading history', async () => {
        if (dirty.current) await save(d);
        await loadHistory();
        set({ ...d, step });
      });
    } else if (!d.topic && !d.script && !arts.length && !dirty.current)
      set({ ...d, step });
    else patch({ step });
  }
  async function removeDraft(id: string) {
    if (!confirm('Delete this draft permanently?')) return;
    await api('drafts/' + id, undefined, 'DELETE');
    await loadHistory();
    toast.success('Draft deleted');
  }
  function open(entry?: Entry) {
    if (
      file &&
      !confirm('Switch projects? You will need to reselect your local video.')
    )
      return;
    void run('Opening project', async () => {
      if (dirty.current) await save(d);
      const next = entry
        ? (await api<{ state: Draft }>('drafts/' + entry.id)).state
        : initial(s);
      revision.current++;
      dirty.current = false;
      set(next);
      result(entry);
      video(undefined);
      retryable('');
      label(entry ? 'Saved' : 'New draft');
    });
  }
  const creative = (action: string, at?: number) =>
    void run(
      action === 'art' ? 'Designing thumbnails…' : 'Writing with Gemini…',
      async () => {
        if (!d.topic.trim() && !d.script.trim())
          throw Error('Enter a topic in Script Studio.');
        if (action === 'art' && (!d.approved || !d.script.trim()))
          throw Error('Approve your script in Script Studio first.');
        if (
          action === 'art' &&
          arts.length &&
          at === undefined &&
          !confirm('Replace all thumbnail variations?')
        )
          return;
        const {
          topic,
          script,
          ref,
          title,
          audience,
          voice,
          language,
          duration,
          style,
          objective,
          cta,
          instructions,
          short,
        } = d;
        const brief = {
          topic,
          script,
          ref,
          title,
          audience,
          voice,
          language,
          duration,
          style,
          objective,
          cta,
          instructions,
          short,
        };
        const data = await api<Partial<Draft> & { ideas: Idea[] }>('creative', {
          action,
          brief,
          index: at === undefined ? undefined : arts[at].i,
        });
        if (action === 'art') {
          const next = data.ideas.map((v) => compose(v, s.brand));
          patch(
            at === undefined
              ? { arts: next, selected: 0, final: -1 }
              : {
                  arts: arts.map((a, i) => (at === i ? next[0] : a)),
                  selected: at,
                  final: at === final ? -1 : final,
                },
          );
          if (next.some((a) => !a.image))
            toast.warning(
              'Image generation unavailable. Template fallback used.',
            );
        } else if (action === 'SEO')
          patch({ ...data, title: d.title || data.titles![0] });
        else
          patch({
            script: data.script,
            approved: false,
            versions: [
              ...new Set(
                [...d.versions, d.script, data.script!].filter(Boolean),
              ),
            ],
          });
      },
    );
  const words = d.script.trim().split(/\s+/).filter(Boolean).length;
  const done = [
    d.ref,
    d.approved,
    arts[final],
    d.title && d.description,
    receipt?.result,
    false,
  ];
  const field = (
    key: keyof Draft,
    name: string,
    multi = false,
    type = 'text',
  ) => {
    const props = {
      value: String(d[key]),
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => patch({ [key]: e.target.value }),
    };
    return (
      <label>
        {name}
        {multi ? (
          <textarea rows={4} {...props} />
        ) : (
          <input
            type={type}
            maxLength={key === 'title' ? 100 : undefined}
            {...props}
          />
        )}
      </label>
    );
  };
  const select = (key: keyof Draft, name: string, options: string[][]) => (
    <label>
      {name}
      <select
        value={String(d[key])}
        onChange={(e) => patch({ [key]: e.target.value })}
      >
        {options.map(([v, n]) => (
          <option value={v} key={v}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
  function choose(f?: File) {
    if (!f) return;
    if (!f.type.startsWith('video/') || f.size > 70 * 1024 * 1024)
      return errorMessage(Error('Select a video up to 70 MB.'));
    video(f);
    retryable('');
  }
  function publish(mode: string) {
    void run('Uploading', async () => {
      if (!channel || !d.title.trim() || !file || !d.kids || !d.synthetic)
        throw Error(
          'Choose a channel and video, add a title and complete both declarations.',
        );
      const scheduled = mode === 'Schedule video';
      if (scheduled && !(Date.parse(d.schedule) > Date.now()))
        throw Error('Choose a future local date and time.');
      const privacy =
        scheduled || mode === 'Upload privately' ? 'private' : d.privacy;
      if (
        !confirm(
          mode +
            ' · ' +
            privacy +
            '\n' +
            d.title +
            '\nChannel: ' +
            channel.name +
            '\nFile: ' +
            file.name +
            (scheduled ? '\n' + new Date(d.schedule).toString() : '') +
            '\nThumbnail: ' +
            (d.short || !arts[final] ? 'Skipped' : 'Final design') +
            '\nApprove this real YouTube upload?',
        )
      )
        return;
      await save(d);
      const thumbnail =
        !d.short && arts[final]
          ? (await render(arts[final])).jpeg.split(',')[1]
          : undefined;
      const payload = {
        approved: true,
        id: d.id,
        title: d.title,
        description: [d.description, d.chapters, d.hashtags]
          .filter(Boolean)
          .join('\n\n'),
        category: d.category,
        tags: d.tags,
        channel: d.channel,
        kids: d.kids === 'yes',
        synthetic: d.synthetic === 'yes',
        notify: d.notify,
        short: d.short,
        thumbnail,
        privacy,
        publishAt: scheduled ? new Date(d.schedule).toISOString() : undefined,
        video: await read(file),
      };
      request.current = new XMLHttpRequest();
      track(0);
      try {
        const response = await upload(payload, request.current, track);
        result(response);
        retryable('');
        toast.success('YouTube accepted the video');
      } catch (e) {
        retryable(mode);
        throw e;
      } finally {
        request.current = null;
        track(-1);
      }
    });
  }
  const declarations = [
    ['', 'Select…'],
    ['yes', 'Yes'],
    ['no', 'No'],
  ];
  const saveButton = (
    <button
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
      <div className="yt">
        <div className="row">
          <span className="mark">
            <Play fill="white" />
          </span>
          <h1>YouTube Automation</h1>
          <small role="status">{status}</small>
          <button disabled={!!busy} onClick={() => open()}>
            <Plus />
            New video
          </button>
          <div className="row yt-view-links">
            <Link className={historyRoute && !draftsRoute ? 'active' : ''} to="/dashboard/youtube/history">Content History</Link>
            <Link className={draftsRoute ? 'active' : ''} to="/dashboard/youtube/drafts">Drafts</Link>
          </div>
        </div>
        {progress >= 0 && (
          <div className="row transfer">
            <progress value={progress} max={100} />
            {progress === 100 ? 'Awaiting YouTube…' : progress + '% to server'}
            <button onClick={() => request.current?.abort()}>
              Cancel upload
            </button>
          </div>
        )}
        <fieldset disabled={!!busy} className="stack">
          <nav>
            {steps.map((name, i) => {
              const Icon = icons[i];
              return (
                <button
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
          <div hidden={step !== 0}>
            <Discover
              choose={(ref) =>
                patch({ step: 1, ref, topic: ref.title, approved: false })
              }
            />
          </div>
          {step === 1 && (
            <div className="split">
              <section>
                <h2>Creative brief</h2>
                {d.ref && (
                  <div className="flex items-center gap-3">
                    <img
                      className="w-1/3 rounded-lg aspect-video object-cover"
                      src={d.ref.thumbnailUrl}
                    />
                    <b>{d.ref.title}</b>
                  </div>
                )}
                {field('topic', 'Topic')}
                {field('audience', 'Target audience')}
                {field('voice', 'Brand voice')}
                <div className="split">
                  {field('language', 'Language')}
                  {field('duration', 'Video duration')}
                  {field('style', 'Content style')}
                  {field('objective', 'Objective')}
                </div>
                {field('cta', 'Call to action')}
                {field('instructions', 'Additional instructions', true)}
              </section>
              <section>
                <div className="row">
                  <h2>Script Studio</h2>
                  <button
                    className="primary"
                    onClick={() =>
                      creative(d.script ? 'Regenerate' : 'Generate')
                    }
                  >
                    {d.script ? 'Regenerate' : 'Generate script'}
                  </button>
                </div>
                <p>Change tone uses the brand voice in your brief.</p>
                <div className="row">
                  {['Shorten', 'Expand', 'Change tone'].map((a) => (
                    <button
                      title={
                        a === 'Change tone' ? 'Uses the current brand voice' : a
                      }
                      key={a}
                      disabled={!words}
                      onClick={() => creative(a)}
                    >
                      {a}
                    </button>
                  ))}
                  <button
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
                    onClick={() =>
                      download(
                        'data:text/plain;charset=utf-8,' +
                          encodeURIComponent(d.script),
                        'script.txt',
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
                    '[00:00] Hook\n\nIntroduction\n\nScenes & examples\n\nVisual directions\n\nCall to action'
                  }
                />
                <small>
                  {words} words · ~{Math.ceil((words / 145) * 60)} seconds at
                  145 wpm
                </small>
                <div className="row">
                  {saveButton}
                  <button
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
                    Approve and continue
                  </button>
                </div>
              </section>
            </div>
          )}
          {step === 2 && (
            <div className="space-y-6">
              <Editor
                key={d.id + ':' + arts[selected]?.prompt}
                arts={arts}
                selected={selected}
                final={final}
                title={title}
                channel={channel}
                brand={s.brand}
                change={(arts, selected, final) =>
                  patch({ arts, selected, final })
                }
                generate={(i) => creative('art', i)}
              />
              <ThumbnailGeneratorPanel
                title={title || d.topic || 'YouTube Video'}
                scriptText={d.script}
              />
            </div>
          )}
          {(step === 3 || step === 4) && (
            <div className="split">
              <section>
                <h2>{steps[step]}</h2>
                <label
                  className="drop"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    choose(e.dataTransfer.files[0]);
                  }}
                >
                  <CloudUpload />
                  {file?.name || 'Drop a video or browse'}
                  <small>Up to 70 MB · reselect after reopening</small>
                  <input
                    hidden
                    type="file"
                    accept="video/*"
                    onChange={(e) => choose(e.target.files?.[0])}
                  />
                </label>
                {url && (
                  <video
                    controls
                    src={url}
                    className="w-full max-h-80"
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget;
                      if (v.videoHeight >= v.videoWidth && v.duration <= 180)
                        patch({ short: true });
                    }}
                  />
                )}
                <h3>Final thumbnail</h3>
                {arts[final] ? (
                  <Preview art={arts[final]} />
                ) : (
                  <button onClick={() => go(2)}>Choose a thumbnail</button>
                )}
                {d.short && <p>Custom thumbnail upload skipped for Shorts.</p>}
                {receipt?.result && (
                  <a href={receipt.result.url} target="_blank" rel="noreferrer">
                    {receipt.status} · View on YouTube ·{' '}
                    {receipt.result.thumbnailStatus}
                  </a>
                )}
              </section>
              <section>
                {step === 3 ? (
                  <>
                    <button className="primary" onClick={() => creative('SEO')}>
                      Generate five titles and SEO details
                    </button>
                    {d.titles.map((t, i) => (
                      <button key={i} onClick={() => patch({ title: t })}>
                        {t}
                      </button>
                    ))}
                    {field('title', 'Video title · ' + d.title.length + '/100')}
                    {field('description', 'SEO description', true)}
                    {field('tags', 'Tags · comma separated')}
                    {field('hashtags', 'Hashtags')}
                    {select('category', 'Category', [
                      ['27', 'Education'],
                      ['28', 'Science & Technology'],
                      ['24', 'Entertainment'],
                      ['22', 'People & Blogs'],
                      ['10', 'Music'],
                      ['20', 'Gaming'],
                      ['26', 'How-to & Style'],
                      ['17', 'Sports'],
                    ])}
                    {field('chapters', 'Chapters · verify timestamps', true)}
                    {field(
                      'comment',
                      'Pinned comment suggestion · manual',
                      true,
                    )}
                  </>
                ) : (
                  <>
                    {field('title', 'Video title · ' + d.title.length + '/100')}
                    {select('channel', 'Connected channel', [
                      ['', 'Choose an authorized channel'],
                      ...s.channels.map((c) => [c.id, c.name]),
                    ])}
                    {!channel && (
                      <p>
                        Connect a YouTube channel with upload access in
                        Connected Accounts.
                      </p>
                    )}
                    {select('privacy', 'Visibility', [
                      ['private', 'Private'],
                      ['unlisted', 'Unlisted'],
                      ['public', 'Public'],
                    ])}
                    {select('kids', 'Made for kids?', declarations)}
                    {select(
                      'synthetic',
                      'Realistic altered or synthetic content?',
                      declarations,
                    )}
                    <label>
                      <input
                        type="checkbox"
                        checked={d.notify}
                        onChange={(e) => patch({ notify: e.target.checked })}
                      />{' '}
                      Notify subscribers
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={d.short}
                        onChange={(e) => patch({ short: e.target.checked })}
                      />{' '}
                      YouTube Short
                    </label>
                    {field(
                      'schedule',
                      'Schedule · local time',
                      false,
                      'datetime-local',
                    )}
                    <div className="row">
                      {[
                        'Upload privately',
                        'Publish now',
                        'Schedule video',
                      ].map((m) => (
                        <button
                          key={m}
                          className={m === 'Publish now' ? 'primary' : ''}
                          disabled={
                            !!receipt?.result ||
                            (m === 'Publish now' && d.privacy === 'private')
                          }
                          onClick={() => publish(m)}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                    {retry && (
                      <button onClick={() => publish(retry)}>
                        Retry upload
                      </button>
                    )}
                  </>
                )}
                {saveButton}
              </section>
            </div>
          )}
          {step === 5 && (
            <section>
              <div className="row history-heading">
                <div>
                  <h2>{draftsRoute ? 'Drafts' : 'Content History'}</h2>
                  <p>{draftsRoute ? 'Only unfinished YouTube content appears here.' : 'Every YouTube content item, organized by status and date.'}</p>
                </div>
                {draftsRoute && <Link className="primary" to="/dashboard/youtube/history">View content history</Link>}
              </div>
              <form className="history-filters" onSubmit={(e) => { e.preventDefault(); void loadHistory(); }}>
                <input value={historySearch} onChange={(e) => setHistorySearch(e.target.value)} placeholder="Search content" aria-label="Search content history" />
                {!draftsRoute && <select value={historyStatus} onChange={(e) => setHistoryStatus(e.target.value)} aria-label="Filter by status"><option value="all">All statuses</option><option value="Draft">Draft</option><option value="Scheduled">Scheduled</option><option value="public">Published</option><option value="Failed">Failed</option><option value="Archived">Archived</option></select>}
                <select value={historyType} onChange={(e) => setHistoryType(e.target.value)} aria-label="Filter by content type"><option value="all">All content types</option><option value="Video">Video</option><option value="Short">Short</option></select>
                <input type="date" value={historyFrom} onChange={(e) => setHistoryFrom(e.target.value)} aria-label="From date" />
                <input type="date" value={historyTo} onChange={(e) => setHistoryTo(e.target.value)} aria-label="To date" />
                <button className="primary" type="submit">Apply filters</button>
              </form>
              {!visibleEntries.length && <div className="history-empty"><h3>{draftsRoute ? 'No drafts yet' : 'No content found'}</h3><p>{draftsRoute ? 'Start a new video to create your first draft.' : 'Saved projects will appear here.'}</p><Link className="primary" to="/dashboard/youtube">Create new video</Link></div>}
              <div className="history-list">
                {visibleEntries.map((v) => {
                  const normalized = v.status.toLowerCase();
                  const action = normalized === 'draft' ? 'Continue editing' : normalized === 'scheduled' ? 'View schedule' : normalized === 'failed' ? 'View error' : 'View details';
                  return (
                    <div className="history-card" key={v.id} role="link" tabIndex={0} onClick={() => navigate('/dashboard/youtube/history/' + v.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') navigate('/dashboard/youtube/history/' + v.id); }}>
                      {v.thumbnail ? <img src={v.thumbnail} alt="" /> : <div className="history-thumb">YT</div>}
                      <div className="history-main"><h3>{v.title || 'Untitled video'}</h3><div className="history-meta"><span className={'status-badge ' + normalized}>{v.status}</span><span>{v.platform || 'YouTube'}</span><span>{v.contentType || 'Video'}</span></div><small>Created {new Date(v.createdAt || v.updatedAt).toLocaleString()} · Updated {new Date(v.updatedAt).toLocaleString()}</small>{v.scheduledAt && <small>Scheduled {new Date(v.scheduledAt).toLocaleString()}</small>}{v.publishedAt && <small>Published {new Date(v.publishedAt).toLocaleString()}</small>}</div>
                      <div className="history-actions"><button onClick={(e) => { e.stopPropagation(); navigate('/dashboard/youtube/history/' + v.id); }}>{action}</button>{normalized === 'draft' && <button onClick={(e) => { e.stopPropagation(); void removeDraft(v.id).catch(errorMessage); }}>Delete</button>}{v.result?.url && <a href={v.result.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>YouTube</a>}</div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
          <div className="row">
            <button disabled={!step} onClick={() => go(step - 1)}>
              <ChevronLeft />
              Back
            </button>
            <button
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
