import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { mockUser } from '../mocks/workspace'

type DashboardSession =
  | { status: 'loading' }
  | { status: 'signed-out' | 'expired' }
  | { status: 'authenticated'; user: { name: string; initials: string; role: string } }

const SessionContext = createContext<DashboardSession>({ status: 'signed-out' })
const ThemeContext = createContext<{ theme: 'light' | 'dark'; toggleTheme: () => void } | null>(null)

export function DashboardProviders({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('rewamp-theme')
    if (saved === 'light' || saved === 'dark') return saved
    return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  })

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.style.colorScheme = theme
    localStorage.setItem('rewamp-theme', theme)
  }, [theme])

  const session: DashboardSession = import.meta.env.DEV
    ? { status: 'authenticated', user: mockUser }
    : { status: 'signed-out' }

  return (
    <SessionContext.Provider value={session}>
      <ThemeContext.Provider value={{ theme, toggleTheme: () => setTheme((current) => current === 'light' ? 'dark' : 'light') }}>
        {children}
      </ThemeContext.Provider>
    </SessionContext.Provider>
  )
}

export const useDashboardSession = () => useContext(SessionContext)
export function useTheme() {
  const value = useContext(ThemeContext)
  if (!value) throw new Error('Theme provider is missing')
  return value
}
