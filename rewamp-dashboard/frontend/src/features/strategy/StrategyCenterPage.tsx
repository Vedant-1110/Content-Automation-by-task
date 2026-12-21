import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, BarChart3, Check, Lightbulb, Plus, Search, Target, Users, WandSparkles } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { ProfileAnalysis } from './ProfileAnalysis';
import { ProductionCalendar } from './ProductionCalendar';

type Goal = { id: string; name: string; target: number; unit: string; deadline: string; current: number };
type Collaborator = { id: string; name: string; handle: string; platform: string; status: string; notes: string };
type Task = { id: string; title: string; stage: 'shoot' | 'edit' | 'review' | 'post' | 'backup'; dueAt: string; assignee: string; status: 'todo' | 'in_progress' | 'done'; backupPlan: string };
type Creator = { id: string; title: string; channelTitle: string; thumbnailUrl: string; viewCount: number; likeCount: number; commentCount: number; engagementRate: number; trendScore: number; url: string; platform: 'YouTube' | 'Instagram' | 'Facebook' };

const id = () => crypto.randomUUID();
const emptyGoal = (): Goal => ({ id: id(), name: '', target: 0, unit: 'followers', deadline: '', current: 0 });
const emptyCollab = (): Collaborator => ({ id: id(), name: '', handle: '', platform: 'YouTube', status: 'Prospect', notes: '' });
const emptyTask = (): Task => ({ id: id(), title: '', stage: 'shoot', dueAt: '', assignee: '', status: 'todo', backupPlan: '' });

export function StrategyCenterPage({ defaultTab = 'research' }: { defaultTab?: 'research' | 'profile' | 'goals' | 'calendar' | 'collab' | 'enhance' }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') || defaultTab;
  const setTab = (nextTab: string) => setSearchParams(nextTab === defaultTab ? {} : { tab: nextTab });
  const [creators, setCreators] = useState<Creator[]>([]);
  const [strategy, setStrategy] = useState<{ goals?: Goal[]; collaborators?: Collaborator[]; productionTasks?: Task[] }>({});
  const [goal, setGoal] = useState(emptyGoal());
  const [collab, setCollab] = useState(emptyCollab());
  const [task, setTask] = useState(emptyTask());
  const [content, setContent] = useState('');
  const [enhancement, setEnhancement] = useState<{ hook: string; caption: string; cta: string; hashtags: string[]; checklist: string[] }>();
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [profile, setProfile] = useState<{ summary?: { totalSubscribers: number; totalViews: number; totalLikes: number; totalVideos: number }; accounts?: Array<{ name: string; platform: string; followerCount: number }>; preferences?: Record<string, unknown> }>({});

  const load = async (searchQuery = query) => {
    setLoading(true);
    const q = searchQuery.trim();
    const encodedQuery = q ? `&q=${encodeURIComponent(q)}` : '';
    const mergeAndSet = (incoming: Creator[]) => {
      setCreators((prev) => {
        const map = new Map<string, Creator>();
        for (const item of [...prev, ...incoming]) {
          map.set(`${item.platform}-${item.id || item.title}`, item);
        }
        return Array.from(map.values())
          .sort((a, b) => (b.trendScore || 0) - (a.trendScore || 0))
          .slice(0, 10);
      });
    };

    setCreators([]);

    // Fast path: YouTube + Strategy + Profile + Preferences
    const fastResults = await Promise.allSettled([
      apiFetch<{ strategy: typeof strategy }>('/strategy'),
      apiFetch<{ items: Array<Omit<Creator, 'platform'>> }>(`/workspace/trends/youtube?pool=creators&regionCode=IN&period=90d${encodedQuery}`),
      apiFetch<typeof profile>('/workspace/analytics/overview'),
      apiFetch<{ data?: Record<string, unknown> }>('/onboarding/preferences'),
    ]);
    const [strategyResult, ytResult, profileResult, preferencesResult] = fastResults;
    if (strategyResult.status === 'fulfilled') setStrategy(strategyResult.value.strategy || {});
    if (ytResult.status === 'fulfilled') {
      mergeAndSet((ytResult.value.items || []).map((c) => ({ ...c, platform: 'YouTube' as const })));
    }
    setLoading(false);

    // Background path: Instagram & Facebook (progressive merge so UI never blocks)
    void apiFetch<{ reels?: Array<{ id: string; title?: string; caption?: string; ownerUsername?: string; thumbnailUrl?: string; permalink?: string; viewCount?: number; likeCount?: number; commentCount?: number; trendScore?: number }> }>(`/instagram/trends?q=${encodeURIComponent(q || 'creators')}&mode=top`)
      .then((res) => {
        mergeAndSet((res.reels || []).map((r) => {
          const views = r.viewCount || 0;
          const likes = r.likeCount || 0;
          const comments = r.commentCount || 0;
          return {
            id: r.id,
            title: r.title || r.caption?.slice(0, 80) || 'Instagram Reel',
            channelTitle: r.ownerUsername || 'Instagram Creator',
            thumbnailUrl: r.thumbnailUrl || '',
            url: r.permalink || 'https://instagram.com',
            viewCount: views,
            likeCount: likes,
            commentCount: comments,
            engagementRate: views > 0 ? ((likes + comments) / views) * 100 : 0,
            trendScore: r.trendScore || 0,
            platform: 'Instagram' as const,
          };
        }));
      })
      .catch(() => {});

    void apiFetch<{ videos?: Array<{ id: string; title?: string; caption?: string; ownerUsername?: string; thumbnailUrl?: string; permalink?: string; viewCount?: number; likeCount?: number; commentCount?: number; trendScore?: number }> }>(`/facebook/trends?q=${encodeURIComponent(q || 'creators')}&mode=top`)
      .then((res) => {
        mergeAndSet((res.videos || []).map((v) => {
          const views = v.viewCount || 0;
          const likes = v.likeCount || 0;
          const comments = v.commentCount || 0;
          return {
            id: v.id,
            title: v.title || v.caption?.slice(0, 80) || 'Facebook Video',
            channelTitle: v.ownerUsername || 'Facebook Creator',
            thumbnailUrl: v.thumbnailUrl || '',
            url: v.permalink || 'https://facebook.com',
            viewCount: views,
            likeCount: likes,
            commentCount: comments,
            engagementRate: views > 0 ? ((likes + comments) / views) * 100 : 0,
            trendScore: v.trendScore || 0,
            platform: 'Facebook' as const,
          };
        }));
      })
      .catch(() => {});
    if (profileResult.status === 'fulfilled' && preferencesResult.status === 'fulfilled') {
      setProfile({ ...profileResult.value, preferences: preferencesResult.value.data || {} });
    }
    const failed = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
    setNotice(failed.length ? failed.map((result) => (result.reason as Error)?.message || 'Some strategy data could not be loaded.').join(' ') : '');
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);
  const save = async (next: Partial<typeof strategy>, message: string) => {
    const updated = { ...strategy, ...next };
    await apiFetch('/strategy', { method: 'PUT', body: JSON.stringify(updated) });
    setStrategy(updated); setNotice(message);
  };
  const filtered = creators.filter((creator) => !query || `${creator.channelTitle} ${creator.title}`.toLowerCase().includes(query.toLowerCase())).sort((a, b) => b.trendScore - a.trendScore).slice(0, 15);

  return <div className="p-6 max-w-7xl mx-auto space-y-6">
    <header><div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-semibold text-slate-900 dark:text-white flex items-center gap-2"><Lightbulb className="h-6 w-6 text-indigo-600" />Creator Strategy Center</h1><p className="text-sm text-slate-500 dark:text-slate-400">Research creators, define measurable goals, improve content, plan production, and manage collaborations.</p></div>{tab !== defaultTab && <button className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" onClick={() => setTab(defaultTab)}><ArrowLeft className="h-4 w-4" />Back to overview</button>}</div></header>
    {notice && <div className="p-3 rounded-lg bg-amber-50 text-amber-800 text-sm">{notice}</div>}
    <nav className="flex flex-wrap gap-2">{([['research', 'Creator research', Search], ['profile', 'Profile analysis', BarChart3], ['goals', 'Goals & KPIs', Target], ['calendar', 'Production calendar', Check], ['collab', 'Collaborations', Users], ['enhance', 'Enhance content', WandSparkles]] as const).map(([key, label, Icon]) => <button key={key} onClick={() => setTab(key)} className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm border ${tab === key ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'}`}><Icon className="h-4 w-4" />{label}</button>)}</nav>

    {tab === 'profile' ? <section className="space-y-4"><ProfileAnalysis /></section> : tab === 'calendar' ? <section className="space-y-4"><ProductionCalendar /></section> : <>

    {tab === 'research' && <section className="space-y-4"><div className="flex gap-2"><input className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search creators, topics, or videos" /><button className="px-4 py-2 rounded-lg bg-indigo-600 text-white disabled:opacity-50" disabled={loading} onClick={() => void load(query)}>{loading ? 'Loading…' : 'Refresh research'}</button></div><p className="text-sm text-slate-500">Top 10 creators across YouTube, Instagram &amp; Facebook ranked by views, engagement, velocity, and recency. Open the source to inspect the creator directly.</p><div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">{filtered.map((c, i) => <article key={`${c.platform}-${c.id || c.title}-${i}`} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"><img src={c.thumbnailUrl} alt="" className="w-full h-40 object-cover" /><div className="p-4 space-y-2"><div className="flex items-center justify-between text-xs"><span className="text-indigo-600 font-semibold">#{i + 1} · {c.channelTitle}</span><span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium">{c.platform}</span></div><h3 className="font-semibold text-slate-900 dark:text-white">{c.title}</h3><p className="text-xs text-slate-500">{c.viewCount.toLocaleString()} views · {c.likeCount.toLocaleString()} likes · {c.commentCount.toLocaleString()} comments</p><div className="flex justify-between text-xs"><span className="text-emerald-600">{c.engagementRate.toFixed(2)}% engagement</span><span>Trend {c.trendScore}/100</span></div><a className="text-xs text-indigo-600 hover:underline" href={c.url} target="_blank" rel="noreferrer">Research on {c.platform} →</a></div></article>)}{!loading && !filtered.length && <div className="md:col-span-2 lg:col-span-3 p-8 rounded-xl border border-dashed text-center text-sm text-slate-500">No creator content found. Check the search term, refresh, or connect/configure a data source.</div>}</div></section>}

    {tab === 'profile' && <section className="space-y-4"><h2 className="text-lg font-semibold">Profile and audience analysis</h2><div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{[['Subscribers', profile.summary?.totalSubscribers || 0], ['Views', profile.summary?.totalViews || 0], ['Likes', profile.summary?.totalLikes || 0], ['Videos', profile.summary?.totalVideos || 0]].map(([label, value]) => <div key={label} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"><p className="text-xs text-slate-500">{label}</p><strong className="text-2xl">{Number(value).toLocaleString()}</strong></div>)}</div><div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"><h3 className="font-semibold mb-3">Connected profile mix</h3>{(profile.accounts || []).map((account) => <div key={account.name} className="flex justify-between py-2 border-b last:border-0 border-slate-100 dark:border-slate-800"><span>{account.name} · {account.platform}</span><span>{account.followerCount.toLocaleString()} followers</span></div>)}</div><div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"><h3 className="font-semibold mb-3">Audience and publishing profile</h3><div className="grid md:grid-cols-2 gap-3 text-sm">{Object.entries(profile.preferences || {}).filter(([, value]) => value !== undefined && value !== '').map(([key, value]) => <div key={key} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800"><span className="text-xs text-slate-500 block">{key}</span>{Array.isArray(value) ? value.join(', ') : String(value)}</div>)}</div><p className="text-xs text-slate-500 mt-3">These audience, language, format, and posting-time preferences are used to shape content recommendations.</p></div></section>}

    {tab === 'goals' && <section className="space-y-4"><div className="flex items-center justify-between"><div><h2 className="text-lg font-semibold">Realistic goals and KPIs</h2><p className="text-sm text-slate-500">Set a target, deadline, unit, and current baseline so progress is measurable.</p></div><button className="px-3 py-2 rounded-lg border" onClick={() => setGoal(emptyGoal())}><Plus className="inline h-4 w-4" /> New goal</button></div><div className="grid grid-cols-1 md:grid-cols-5 gap-2"><input className="input" placeholder="Goal name" value={goal.name} onChange={(e) => setGoal({ ...goal, name: e.target.value })} /><input className="input" type="number" placeholder="Target" value={goal.target || ''} onChange={(e) => setGoal({ ...goal, target: Number(e.target.value) })} /><select className="input" value={goal.unit} onChange={(e) => setGoal({ ...goal, unit: e.target.value })}><option>followers</option><option>views</option><option>engagement_rate</option><option>posts</option><option>leads</option></select><input className="input" type="date" value={goal.deadline} onChange={(e) => setGoal({ ...goal, deadline: e.target.value })} /><button className="px-3 py-2 rounded-lg bg-indigo-600 text-white" onClick={() => goal.name && void save({ goals: [...(strategy.goals || []).filter((g) => g.id !== goal.id), goal] }, 'Goal saved')}>Save goal</button></div><div className="space-y-2">{(strategy.goals || []).map((g) => <div key={g.id} className="p-4 rounded-xl border bg-white dark:bg-slate-900 dark:border-slate-800 flex justify-between"><div><strong>{g.name}</strong><p className="text-xs text-slate-500">{g.current} / {g.target} {g.unit} · deadline {g.deadline || 'not set'}</p></div><button className="text-rose-600 text-sm" onClick={() => void save({ goals: (strategy.goals || []).filter((item) => item.id !== g.id) }, 'Goal removed')}>Remove</button></div>)}</div></section>}

    {tab === 'calendar' && <section className="space-y-4"><h2 className="text-lg font-semibold">Production calendar</h2><p className="text-sm text-slate-500">Plan shooting, editing, review, posting, and backup work for every content item.</p><div className="grid grid-cols-1 md:grid-cols-6 gap-2"><input className="input md:col-span-2" placeholder="Content/task title" value={task.title} onChange={(e) => setTask({ ...task, title: e.target.value })} /><select className="input" value={task.stage} onChange={(e) => setTask({ ...task, stage: e.target.value as Task['stage'] })}>{['shoot', 'edit', 'review', 'post', 'backup'].map((s) => <option key={s}>{s}</option>)}</select><input className="input" type="datetime-local" value={task.dueAt} onChange={(e) => setTask({ ...task, dueAt: e.target.value })} /><input className="input" placeholder="Assignee" value={task.assignee} onChange={(e) => setTask({ ...task, assignee: e.target.value })} /><button className="px-3 py-2 rounded-lg bg-indigo-600 text-white" onClick={() => task.title && void save({ productionTasks: [...(strategy.productionTasks || []), task] }, 'Production task added').then(() => setTask(emptyTask()))}>Add task</button></div><div className="space-y-2">{(strategy.productionTasks || []).sort((a, b) => a.dueAt.localeCompare(b.dueAt)).map((t) => <div key={t.id} className="p-4 rounded-xl border bg-white dark:bg-slate-900 dark:border-slate-800 grid md:grid-cols-[1fr_auto_auto] gap-3 items-center"><div><strong>{t.title}</strong><p className="text-xs text-slate-500">{t.stage} · {t.assignee || 'Unassigned'} · {t.dueAt ? new Date(t.dueAt).toLocaleString() : 'No due date'}</p><p className="text-xs text-amber-600">Backup: {t.backupPlan || 'Add a backup plan in the task editor.'}</p></div><select className="input" value={t.status} onChange={(e) => void save({ productionTasks: (strategy.productionTasks || []).map((item) => item.id === t.id ? { ...item, status: e.target.value as Task['status'] } : item) }, 'Task updated')}><option value="todo">To do</option><option value="in_progress">In progress</option><option value="done">Done</option></select><button className="text-rose-600 text-sm" onClick={() => void save({ productionTasks: (strategy.productionTasks || []).filter((item) => item.id !== t.id) }, 'Task removed')}>Remove</button></div>)}</div></section>}

    {tab === 'collab' && <section className="space-y-4"><h2 className="text-lg font-semibold">Creator collaboration tracker</h2><div className="grid grid-cols-1 md:grid-cols-6 gap-2"><input className="input" placeholder="Creator name" value={collab.name} onChange={(e) => setCollab({ ...collab, name: e.target.value })} /><input className="input" placeholder="Handle/contact" value={collab.handle} onChange={(e) => setCollab({ ...collab, handle: e.target.value })} /><select className="input" value={collab.platform} onChange={(e) => setCollab({ ...collab, platform: e.target.value })}><option>YouTube</option><option>Instagram</option><option>LinkedIn</option><option>TikTok</option></select><select className="input" value={collab.status} onChange={(e) => setCollab({ ...collab, status: e.target.value })}><option>Prospect</option><option>Contacted</option><option>Negotiating</option><option>Confirmed</option><option>Completed</option></select><input className="input md:col-span-2" placeholder="Notes / collaboration idea" value={collab.notes} onChange={(e) => setCollab({ ...collab, notes: e.target.value })} /><button className="px-3 py-2 rounded-lg bg-indigo-600 text-white" onClick={() => collab.name && void save({ collaborators: [...(strategy.collaborators || []), collab] }, 'Collaborator added').then(() => setCollab(emptyCollab()))}>Add collaborator</button></div><div className="space-y-2">{(strategy.collaborators || []).map((c) => <div key={c.id} className="p-4 rounded-xl border bg-white dark:bg-slate-900 dark:border-slate-800 flex justify-between gap-3"><div><strong>{c.name}</strong><p className="text-xs text-slate-500">{c.handle} · {c.platform} · {c.status}</p><p className="text-sm">{c.notes}</p></div><button className="text-rose-600 text-sm" onClick={() => void save({ collaborators: (strategy.collaborators || []).filter((item) => item.id !== c.id) }, 'Collaborator removed')}>Remove</button></div>)}</div></section>}

    {tab === 'enhance' && <section className="space-y-4"><h2 className="text-lg font-semibold">Content enhancement</h2><p className="text-sm text-slate-500">Paste an existing idea, script, caption, or post and get a stronger hook, CTA, caption, hashtags, and an editing checklist.</p><textarea className="w-full min-h-48 input" value={content} onChange={(e) => setContent(e.target.value)} placeholder="Paste your existing content here..." /><button className="px-4 py-2 rounded-lg bg-indigo-600 text-white" onClick={async () => { try { const res = await apiFetch<{ enhancement: typeof enhancement }>('/strategy/enhance', { method: 'POST', body: JSON.stringify({ content, platform: 'YouTube', goal: 'engagement' }) }); setEnhancement(res.enhancement); } catch (e) { setNotice((e as Error).message); } }}>Enhance content</button>{enhancement && <div className="grid md:grid-cols-2 gap-4"><Result label="Hook" text={enhancement.hook} /><Result label="CTA" text={enhancement.cta} /><Result label="Caption" text={enhancement.caption} /><Result label="Hashtags" text={enhancement.hashtags.join(' ')} /><div className="md:col-span-2 p-4 rounded-xl border bg-white dark:bg-slate-900"><h3 className="font-semibold mb-2">Optimization checklist</h3>{enhancement.checklist.map((item) => <p key={item} className="text-sm py-1"><Check className="inline h-4 w-4 text-emerald-600" /> {item}</p>)}</div></div>}</section>}
    </>}
  </div>;
}
function Result({ label, text }: { label: string; text: string }) { return <div className="p-4 rounded-xl border bg-white dark:bg-slate-900 dark:border-slate-800"><h3 className="font-semibold mb-2">{label}</h3><p className="text-sm whitespace-pre-wrap">{text}</p></div>; }
