import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { fetchPreferences } from './api';
import { PreferencesForm } from './PreferencesForm';
import type { PreferencesFormValues } from './schemas';

interface SectionNavItem {
  id: string;
  step: number;
  label: string;
}

const ONBOARDING_NAV: SectionNavItem[] = [
  { id: 'pref-about', step: 1, label: 'About you' },
  { id: 'pref-niche', step: 2, label: 'Niche brief' },
  { id: 'pref-script', step: 3, label: 'Script preferences' },
  { id: 'pref-notifications', step: 4, label: 'Notifications' },
];

export function OnboardingPage() {
  const navigate = useNavigate();
  const [preferencesSaved, setPreferencesSaved] = useState(false);
  const [initialPreferences, setInitialPreferences] = useState<
    Partial<PreferencesFormValues> | undefined
  >(undefined);

  useEffect(() => {
    let cancelled = false;
    fetchPreferences()
      .then((prefs) => {
        if (cancelled) return;
        if (prefs) {
          setInitialPreferences(prefs);
          setPreferencesSaved(true);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="qs-auth min-h-screen bg-[var(--qs-bg)] text-[var(--qs-text)]">
      <div className="border-b-2 border-[var(--qs-divider)] bg-[var(--qs-surface)]">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                Workspace setup
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl">
                Personalise your content automation
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-zinc-600">
                Configure your profile, niche brief, default script preferences, and notifications so Trend Discovery, Content Studio, and Smart Inbox work the way you do.
              </p>
            </div>

            <div className="flex items-center gap-3 self-start sm:self-auto">
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 transition-colors"
              >
                Go to Dashboard
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Quick section jump bar */}
        <nav
          aria-label="Jump to section"
          className="mb-5 flex flex-wrap gap-2 pb-1"
        >
          {ONBOARDING_NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => scrollToSection(item.id)}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-teal-600 hover:text-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              <span className="text-[11px] font-semibold text-teal-700">
                {item.step}.
              </span>
              {item.label}
            </button>
          ))}
        </nav>

        <main className="w-full">
          <PreferencesForm
            defaultValues={initialPreferences}
            isExistingUser={preferencesSaved}
            onSaved={() => {
              setPreferencesSaved(true);
              sessionStorage.removeItem('just_registered');
              navigate('/dashboard', { replace: true });
            }}
          />
        </main>
      </div>
    </div>
  );
}
