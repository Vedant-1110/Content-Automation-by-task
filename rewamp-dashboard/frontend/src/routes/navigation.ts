import { BarChart3, CalendarDays, Clapperboard, Compass, Inbox, LayoutGrid, PenLine, Settings } from 'lucide-react'
import type { Destination } from '../mocks/workspace'

type NavigationItem = { id: 'overview' | Destination; path: string; label: string; icon: typeof LayoutGrid; description: string }

export const navigation: NavigationItem[] = [
  { id: 'overview', path: '/dashboard', label: 'Overview', icon: LayoutGrid, description: 'Workspace activity and priorities.' },
  { id: 'trends', path: '/dashboard/trends', label: 'Trend Discovery', icon: Compass, description: 'Find and save content opportunities for your creator.' },
  { id: 'studio', path: '/dashboard/studio', label: 'Content Studio', icon: PenLine, description: 'Develop and refine drafts for your social channels.' },
  { id: 'videos', path: '/dashboard/videos', label: 'Video Creation', icon: Clapperboard, description: 'Plan scenes, media, and subtitles for short-form video.' },
  { id: 'calendar', path: '/dashboard/calendar', label: 'Publishing Calendar', icon: CalendarDays, description: 'Plan content, review drafts, and manage your publishing schedule.' },
  { id: 'analytics', path: '/dashboard/analytics', label: 'Analytics', icon: BarChart3, description: 'Explore performance by creator, channel, and format.' },
  { id: 'inbox', path: '/dashboard/inbox', label: 'Smart Inbox', icon: Inbox, description: 'Manage conversations and review suggested replies.' },
  { id: 'settings', path: '/dashboard/settings', label: 'Settings', icon: Settings, description: 'Manage workspace preferences and creator settings.' },
]
