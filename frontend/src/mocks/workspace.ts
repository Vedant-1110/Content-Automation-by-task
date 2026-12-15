export const mockUser = { name: 'Alex Morgan', initials: 'AM', role: 'Workspace admin' }

export const workspaces = [
  { id: 'rewamp', name: 'Rewamp Studio', initials: 'R', creators: [
    { id: 'maya', name: 'Maya Chen', initials: 'MC' },
    { id: 'julian', name: 'Julian Park', initials: 'JP' },
  ] },
  { id: 'fieldwork', name: 'Fieldwork Media', initials: 'F', creators: [
    { id: 'sam', name: 'Sam Rivera', initials: 'SR' },
  ] },
]

export type Destination = 'trends' | 'studio' | 'videos' | 'calendar' | 'analytics' | 'inbox' | 'settings'
type Platform = 'Instagram' | 'YouTube' | 'LinkedIn'
type Upcoming = { title: string; platform: Platform; date: string; time: string; status: 'Scheduled' | 'In review' }
type Attention = { title: string; detail: string; route: Destination; tone: 'review' | 'message' | 'failure' }
type Trend = { title: string; detail: string; label: string }
type OverviewData = { reach: number[]; previous: number[]; drafts: number; inbox: number; upcoming: Upcoming[]; attention: Attention[]; trends: Trend[] }

export const demoPeriod = { label: 'Nov 12 – Dec 9, 2026', end: Date.UTC(2026, 11, 9) }

const profiles: Record<string, OverviewData> = {
  maya: {
    reach: [2100, 2750, 2350, 3180, 2790, 3850, 3440, 3820, 4550, 4090, 5370, 4970, 5720, 5480, 6690, 6100, 6520, 7400, 6820, 7820, 7530, 8490, 7840, 8850, 8490, 9540, 9100, 10500],
    previous: [1800, 2300, 2200, 2800, 2400, 3100, 3200, 3300, 3900, 3600, 4500, 4100, 4750, 4900, 5300, 5200, 5600, 6100, 5800, 6500, 6300, 7000, 6800, 7500, 7100, 8100, 7800, 8500],
    drafts: 6, inbox: 3,
    upcoming: [
      { title: 'A morning in the studio', platform: 'Instagram', date: 'Dec 10', time: '10:30 AM', status: 'Scheduled' },
      { title: 'The setup behind the shot', platform: 'YouTube', date: 'Dec 11', time: '2:00 PM', status: 'Scheduled' },
      { title: 'What I learned this month', platform: 'LinkedIn', date: 'Dec 12', time: '9:00 AM', status: 'Scheduled' },
    ],
    attention: [
      { title: '2 posts awaiting approval', detail: 'Review drafts before they go live', route: 'calendar', tone: 'review' },
      { title: '3 messages need a reply', detail: 'Instagram and YouTube', route: 'inbox', tone: 'message' },
      { title: '1 post failed to publish', detail: 'Instagram · Dec 8', route: 'calendar', tone: 'failure' },
    ],
    trends: [
      { title: 'The quiet studio vlog', detail: 'A short, natural-sound tour of a work in progress.', label: 'Instagram · Reels' },
      { title: 'One tool, three ways', detail: 'Compare three uses for a favorite tool in under a minute.', label: 'YouTube · Shorts' },
    ],
  },
  julian: {
    reach: [1300, 900, 1200, 1400, 1600, 1550, 1700, 2000, 2300, 2150, 2400, 2450, 2300, 2700, 2900, 2750, 3000, 3400, 3300, 3600, 3950, 4000, 3850, 4120, 4400, 4450, 4800, 4950],
    previous: [1100, 830, 1000, 1250, 1350, 1400, 1450, 1550, 1800, 1900, 2000, 2200, 2050, 2300, 2400, 2390, 2600, 2800, 2650, 2800, 3000, 3350, 3200, 3300, 3520, 3650, 3900, 4100],
    drafts: 2, inbox: 1,
    upcoming: [{ title: 'A walk through the old quarter', platform: 'YouTube', date: 'Dec 12', time: '4:00 PM', status: 'Scheduled' }],
    attention: [{ title: '1 message needs a reply', detail: 'YouTube', route: 'inbox', tone: 'message' }],
    trends: [{ title: 'A neighborhood in 30 seconds', detail: 'Show how a place changes over the course of a day.', label: 'YouTube · Shorts' }],
  },
  sam: {
    reach: [300, 400, 520, 480, 560, 640, 850, 720, 980, 1010, 990, 1100, 1270, 1300, 1360, 1420, 1330, 1540, 1610, 1820, 1750, 1900, 2050, 1940, 2110, 2000, 2200, 2450],
    previous: [],
    drafts: 1, inbox: 0, upcoming: [], attention: [],
    trends: [{ title: 'How it started', detail: 'Share a first sketch, prototype, or early recording.', label: 'Instagram · Reels' }],
  },
}

export function getOverview(creatorId: string) {
  return profiles[creatorId]
}
