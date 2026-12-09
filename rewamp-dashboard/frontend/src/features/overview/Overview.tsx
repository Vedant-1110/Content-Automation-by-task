import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, CalendarDays, ChevronDown, ChevronRight,
  CircleAlert, ClipboardCheck, Camera, Clock3, Eye, FileText, Inbox,
  BriefcaseBusiness, MessageSquare, Play, Plus, TrendingUp,
} from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useDashboardScope } from '../../layouts/DashboardLayout'
import { demoPeriod, getOverview } from '../../mocks/workspace'

const platformIcons = { Instagram: Camera, YouTube: Play, LinkedIn: BriefcaseBusiness }
const attentionIcons = { review: ClipboardCheck, message: MessageSquare, failure: CircleAlert }
const compactNumber = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
const dateLabel = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const fullDate = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const day = 86_400_000

export default function Overview() {
  const { creator, user } = useDashboardScope()
  const [period, setPeriod] = useState(28)
  const data = getOverview(creator.id)
  const current = data.reach.slice(-period)
  const previous = [...data.previous, ...data.reach].slice(-period * 2, -period)
  const reach = current.reduce((total, value) => total + value, 0)
  const hasComparison = previous.length === current.length
  const previousReach = previous.reduce((total, value) => total + value, 0)
  const growth = hasComparison && previousReach ? (reach - previousReach) / previousReach * 100 : null
  const scheduled = data.upcoming.filter((post) => post.status === 'Scheduled').length
  const start = demoPeriod.end - (period - 1) * day
  const dateRange = period === 28 ? demoPeriod.label : `${dateLabel.format(start)} – ${fullDate.format(demoPeriod.end)}`
  const chart = current.map((value, index) => ({
    date: dateLabel.format(start + index * day),
    current: value,
    previous: previous[index],
  }))
  const metrics = [
    { label: 'Total reach', value: compactNumber.format(reach), icon: Eye, detail: growth === null ? 'Selected period' : 'vs. previous period', growth, to: 'analytics' },
    { label: 'Scheduled posts', value: scheduled, icon: CalendarDays, detail: 'Upcoming in calendar', to: 'calendar' },
    { label: 'Saved drafts', value: data.drafts, icon: FileText, detail: 'In Content Studio', to: 'studio' },
    { label: 'Pending replies', value: data.inbox, icon: Inbox, detail: 'In Smart Inbox', to: 'inbox' },
  ]

  return (
    <div className="overview">
      <div className="overview-heading">
        <div><div className="overview-eyebrow"><span /> CREATOR WORKSPACE</div><h1>Overview</h1><p>See what’s moving and what needs your attention.</p></div>
        <span className="demo-label"><span /> Demo workspace</span>
      </div>

      <section className="welcome" aria-labelledby="welcome-title">
        <div className="welcome-pattern" aria-hidden="true"><span /><span /><span /><span /></div>
        <div className="welcome-copy">
          <h2 id="welcome-title">Welcome back, {user.name.split(' ')[0]}.</h2>
          <p>{scheduled ? `${creator.name.split(' ')[0]} has ${scheduled} scheduled ${scheduled === 1 ? 'post' : 'posts'} coming up.` : `${creator.name.split(' ')[0]} has room for new content on the calendar.`} {data.attention.length === 0 ? 'You’re all caught up.' : 'Here’s what’s on deck.'}</p>
        </div>
        <Link className="button primary" to="/dashboard/studio"><Plus size={17} /> Create content</Link>
      </section>

      <section className="metrics" aria-label="Creator metrics">
        {metrics.map(({ label, value, icon: Icon, detail, growth, to }) => (
          <Link key={label} className="metric" to={`/dashboard/${to}`}>
            <span className="metric-label"><Icon size={16} strokeWidth={1.8} /> {label}</span>
            <strong>{value}</strong>
            <span className="metric-detail">
              {growth != null && <span className={`growth ${growth < 0 ? 'negative' : ''}`}>{growth < 0 ? <ArrowDownRight size={12} /> : <ArrowUpRight size={12} />}{Math.abs(growth).toFixed(1)}%</span>}
              {detail}
            </span>
          </Link>
        ))}
      </section>

      <div className="overview-grid">
        <section className="panel performance" aria-labelledby="performance-title">
          <div className="panel-header">
            <div><h2 id="performance-title">Content performance</h2><p>Daily reach · {dateRange}</p></div>
            <label className="period">
              <CalendarDays size={14} /><span>Last {period} days</span><ChevronDown size={13} />
              <select aria-label="Performance date range" value={period} onChange={(event) => setPeriod(Number(event.target.value))}>
                <option value={7}>Last 7 days</option><option value={14}>Last 14 days</option><option value={28}>Last 28 days</option>
              </select>
            </label>
          </div>
          <div className="chart" role="group" aria-label={`Daily reach from ${dateRange}. Total ${reach.toLocaleString('en')}`}>
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <AreaChart data={chart} margin={{ top: 10, right: 14, bottom: 0, left: -18 }}>
                <defs><linearGradient id="reach-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="var(--chart-line)" stopOpacity={0.19} /><stop offset="100%" stopColor="var(--chart-line)" stopOpacity={0.015} /></linearGradient></defs>
                <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="4 4" />
                <XAxis dataKey="date" axisLine={false} tickLine={false} tickMargin={12} minTickGap={22} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
                <YAxis axisLine={false} tickLine={false} tickMargin={9} tickCount={5} tickFormatter={(value: number) => compactNumber.format(value)} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
                <Tooltip formatter={(value) => typeof value === 'number' ? value.toLocaleString('en') : '—'} contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)' }} />
                {hasComparison && <Area type="monotone" dataKey="previous" name="Previous period" stroke="var(--chart-previous)" strokeWidth={1.6} strokeDasharray="5 4" fill="none" isAnimationActive={false} />}
                <Area type="monotone" dataKey="current" name="Reach" stroke="var(--chart-line)" strokeWidth={2.3} fill="url(#reach-fill)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="legend"><span><i /> Reach</span>{hasComparison && <span><i className="previous" /> Previous period</span>}</div>
        </section>

        <section className="panel attention" aria-labelledby="attention-title">
          <div className="panel-header"><div><h2 id="attention-title">Needs attention</h2><p>Items to follow up on</p></div><span className="count" aria-label={`${data.attention.length} attention items`}>{data.attention.length}</span></div>
          <div className="attention-list">
            {data.attention.map(({ title, detail, route, tone }) => {
              const Icon = attentionIcons[tone]
              return <Link className="attention-row" key={title} to={`/dashboard/${route}`}><span className={`row-icon ${tone}`}><Icon size={17} /></span><span className="row-copy"><strong>{title}</strong><small>{detail}</small></span><ChevronRight size={16} className="row-arrow" /></Link>
            })}
            {data.attention.length === 0 && <p className="empty-state">You’re all caught up for this creator.</p>}
          </div>
        </section>

        <section className="panel upcoming" aria-labelledby="upcoming-title">
          <div className="panel-header"><div><h2 id="upcoming-title">Upcoming content</h2><p>Next on the publishing calendar</p></div><Link className="text-link" to="/dashboard/calendar">View calendar <ArrowRight size={14} /></Link></div>
          <div className="upcoming-list">
            {data.upcoming.map((post) => {
              const Icon = platformIcons[post.platform]
              return <Link className="upcoming-row" key={post.title} to="/dashboard/calendar">
                <span className={`row-icon platform ${post.platform.toLowerCase()}`}><Icon size={17} /></span>
                <span className="row-copy"><strong>{post.title}</strong><small>{post.platform}</small></span>
                <span className="post-time"><Clock3 size={13} /> {post.date} · {post.time}</span>
                <span className={`status ${post.status === 'Scheduled' ? 'scheduled' : 'review'}`}><span />{post.status}</span>
              </Link>
            })}
            {data.upcoming.length === 0 && <p className="empty-state">No posts are scheduled for this creator.</p>}
          </div>
        </section>

        <section className="panel opportunities" aria-labelledby="trends-title">
          <div className="panel-header"><div><h2 id="trends-title">Trend opportunities</h2><p>Ideas worth exploring</p></div><span className="row-icon trend"><TrendingUp size={17} /></span></div>
          {data.trends.map((trend) => <Link className="trend-row" key={trend.title} to="/dashboard/trends"><div><small>{trend.label}</small><strong>{trend.title}</strong><p>{trend.detail}</p></div><ArrowUpRight size={16} /></Link>)}
          <Link className="text-link trend-link" to="/dashboard/trends">Explore trends <ArrowRight size={14} /></Link>
        </section>
      </div>
    </div>
  )
}
