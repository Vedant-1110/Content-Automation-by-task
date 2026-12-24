import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, SlidersHorizontal, Sparkles, ArrowRight } from 'lucide-react';
import { fetchPreferences, fetchTopics } from './api';
import { PreferencesForm } from './PreferencesForm';
import type { PreferencesFormValues, TopicsFormValues } from './schemas';
import { TopicsForm } from './TopicsForm';

type OnboardingTab = 'preferences' | 'topics';

interface SectionNavItem {
  id: string;
  step: number;
  label: string;
}

const PREFERENCES_NAV: SectionNavItem[] = [
  { id: 'pref-about', step: 1, label: 'About you' },
  { id: 'pref-brand', step: 2, label: 'Brand and audience' },
  { id: 'pref-platforms', step: 3, label: 'Platforms and schedule' },
  { id: 'pref-ai', step: 4, label: 'AI and automation' },
  { id: 'pref-budget', step: 5, label: 'Budget and team' },
  { id: 'pref-notifications', step: 6, label: 'Notifications' },
];

const TOPICS_NAV: SectionNavItem[] = [
  { id: 'topics-interests', step: 1, label: 'Your interests' },
  { id: 'topics-trends', step: 2, label: 'Trend research' },
  { id: 'topics-plans', step: 3, label: 'Content you want to create' },
];

export function OnboardingPage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<OnboardingTab>('preferences');
  const [preferencesSaved, setPreferencesSaved] = useState(false);
  const [topicsSaved, setTopicsSaved] = useState(false);
  const [initialPreferences, setInitialPreferences] = useState<
    Partial<PreferencesFormValues> | undefined
  >(undefined);
  const [initialTopics, setInitialTopics] = useState<
    Partial<TopicsFormValues> | undefined
  >(undefined);

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([fetchPreferences(), fetchTopics()]).then(
      ([prefsRes, topicsRes]) => {
        if (cancelled) return;
        if (prefsRes.status === 'fulfilled' && prefsRes.value) {
          setInitialPreferences(prefsRes.value);
          setPreferencesSaved(true);
        }
        if (topicsRes.status === 'fulfilled' && topicsRes.value) {
          setInitialTopics(topicsRes.value);
          setTopicsSaved(true);
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const currentNav = activeTab === 'preferences' ? PREFERENCES_NAV : TOPICS_NAV;
  const completedCount = (preferencesSaved ? 1 : 0) + (topicsSaved ? 1 : 0);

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
                Configure your brand voice, publishing schedule, and topic interests so Trend Discovery, Content Studio, and Smart Inbox work the way you do.
              </p>
            </div>

            <div className="flex items-center gap-3 self-start sm:self-auto">
              <div className="inline-flex shrink-0 items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1.5 text-xs font-medium text-indigo-700">
                <span
                  className={`h-2 w-2 rounded-full ${
                    completedCount === 2 ? 'bg-indigo-600' : 'bg-indigo-400'
                  }`}
                  aria-hidden="true"
                />
                <span>{completedCount} of 2 steps saved</span>
              </div>
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 transition-colors"
              >
                Go to Dashboard
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Onboarding steps"
            className="mt-6 grid grid-cols-2 gap-2 rounded-xl bg-zinc-100 p-1 sm:inline-flex"
          >
            <button
              id="tab-preferences"
              type="button"
              role="tab"
              aria-selected={activeTab === 'preferences'}
              aria-controls="panel-preferences"
              onClick={() => setActiveTab('preferences')}
              className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 ${
                activeTab === 'preferences'
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <SlidersHorizontal
                className={`h-4 w-4 ${
                  activeTab === 'preferences' ? 'text-teal-600' : 'text-zinc-500'
                }`}
                aria-hidden="true"
              />
              <span>1. Preferences</span>
              {preferencesSaved && (
                <CheckCircle2
                  className="h-4 w-4 text-teal-600"
                  aria-label="Saved"
                />
              )}
            </button>

            <button
              id="tab-topics"
              type="button"
              role="tab"
              aria-selected={activeTab === 'topics'}
              aria-controls="panel-topics"
              onClick={() => setActiveTab('topics')}
              className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 ${
                activeTab === 'topics'
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <Sparkles
                className={`h-4 w-4 ${
                  activeTab === 'topics' ? 'text-teal-600' : 'text-zinc-500'
                }`}
                aria-hidden="true"
              />
              <span>2. Topics</span>
              {topicsSaved && (
                <CheckCircle2
                  className="h-4 w-4 text-teal-600"
                  aria-label="Saved"
                />
              )}
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Quick section jump bar */}
        <nav
          aria-label="Jump to section"
          className="mb-5 flex flex-wrap gap-2 pb-1"
        >
          {currentNav.map((item) => (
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

        <div>
          <main className="w-full">
            <div
              id="panel-preferences"
              role="tabpanel"
              aria-labelledby="tab-preferences"
              className={activeTab === 'preferences' ? 'block' : 'hidden'}
            >
              <PreferencesForm
                defaultValues={initialPreferences}
                onSaved={() => {
                  setPreferencesSaved(true);
                  setActiveTab('topics');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            </div>

            <div
              id="panel-topics"
              role="tabpanel"
              aria-labelledby="tab-topics"
              className={activeTab === 'topics' ? 'block' : 'hidden'}
            >
              <TopicsForm
                defaultValues={initialTopics}
                onSaved={() => {
                  setTopicsSaved(true);
                  sessionStorage.removeItem('just_registered');
                  navigate('/dashboard', { replace: true });
                }}
              />
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
