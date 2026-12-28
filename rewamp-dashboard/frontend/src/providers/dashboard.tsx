import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { ApiError, apiFetch, setStoredToken } from '../lib/api';

export type UserRole = 'ADMIN' | 'STRATEGIST' | 'APPROVER' | 'USER';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  workspaceId: string;
}

export type SessionState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'authenticated'; user: AuthUser };

interface DashboardContextValue {
  session: SessionState;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  selectedAccountId: string;
  setSelectedAccountId: (id: string) => void;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (name: string, email: string, password: string, role?: 'STRATEGIST' | 'APPROVER') => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const DashboardContext = createContext<DashboardContextValue | null>(null);

export function DashboardProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<SessionState>({ status: 'loading' });
  const [selectedAccountId, setSelectedAccountId] = useState<string>('all');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('rewamp-theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('rewamp-theme', theme);
  }, [theme]);

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiFetch<{ user: AuthUser; token?: string }>('/auth/me', {
        skipCache: true,
      });
      if (data.token) setStoredToken(data.token);
      setSession({ status: 'authenticated', user: data.user });
      // Non-blocking background sync of stale connected social accounts
      void apiFetch('/accounts/sync-stale', { method: 'POST' }).catch(() => {});
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setStoredToken(null);
        setSession({ status: 'signed-out' });
        return;
      }
      // Retry once in case backend was restarting
      await new Promise((r) => setTimeout(r, 1000));
      try {
        const data = await apiFetch<{ user: AuthUser; token?: string }>('/auth/me', {
          skipCache: true,
        });
        if (data.token) setStoredToken(data.token);
        setSession({ status: 'authenticated', user: data.user });
      } catch {
        setSession({ status: 'signed-out' });
      }
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  // Synchronize auth state across browser tabs (login/logout in one tab updates others)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== 'rewamp-auth-token' && e.key !== 'rewamp_token') return;
      if (!e.newValue) {
        setSession({ status: 'signed-out' });
      } else {
        void refreshSession();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [refreshSession]);

  const login = async (email: string, password: string) => {
    const data = await apiFetch<{ user: AuthUser; token?: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (data.token) setStoredToken(data.token);
    setSession({ status: 'authenticated', user: data.user });
    return data.user;
  };

  const register = async (name: string, email: string, password: string, role: 'STRATEGIST' | 'APPROVER' = 'STRATEGIST') => {
    const data = await apiFetch<{ user: AuthUser; token?: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password, role }),
    });
    if (data.token) setStoredToken(data.token);
    setSession({ status: 'authenticated', user: data.user });
    return data.user;
  };

  const logout = async () => {
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
    setStoredToken(null);
    setSession({ status: 'signed-out' });
  };

  const toggleTheme = () => setTheme((t) => (t === 'light' ? 'dark' : 'light'));

  return (
    <DashboardContext.Provider
      value={{
        session,
        theme,
        toggleTheme,
        selectedAccountId,
        setSelectedAccountId,
        login,
        register,
        logout,
        refreshSession,
      }}
    >
      {children}
    </DashboardContext.Provider>
  );
}

export function useDashboard() {
  const ctx = useContext(DashboardContext);
  if (!ctx) throw new Error('useDashboard must be used within DashboardProvider');
  return ctx;
}
