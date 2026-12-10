import { useEffect, useState } from 'react';
import { CheckCircle2, SlidersHorizontal, Sparkles } from 'lucide-react';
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
    <div className="min-h-screen bg-zinc-50 text-zinc-900">
      <div className="border-b border-zinc-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
                Workspace setup
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl">
                Personalise your content automation
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-zinc-600">
                Configure your brand voice, publishing schedule, and topic interests so Trend Discovery, Content Studio, Video Creation, and Smart Inbox work the way you do.
              </p>
            </div>

            <div className="inline-flex shrink-0 items-center gap-2 self-start rounded-full border border-zinc-200 bg-zinc-50 px-3.5 py-1.5 text-xs font-medium text-zinc-700 sm:self-auto">
              <span
                className={`h-2 w-2 rounded-full ${
                  completedCount === 2 ? 'bg-teal-600' : 'bg-zinc-400'
                }`}
                aria-hidden="true"
              />
              <span>{completedCount} of 2 steps saved</span>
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

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {/* Mobile & tablet quick section jump bar */}
        <nav
          aria-label="Jump to section"
          className="mb-5 flex gap-2 overflow-x-auto pb-1 lg:hidden"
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

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Desktop sticky section navigator */}
          <aside className="hidden lg:col-span-3 lg:block">
            <nav
              aria-label="Form sections"
              className="sticky top-6 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs"
            >
              <p className="px-2.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                On this step
              </p>
              <ul className="mt-3 space-y-1">
                {currentNav.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => scrollToSection(item.id)}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                    >
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-zinc-100 text-[11px] font-semibold tabular-nums text-zinc-600">
                        {item.step}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
          </aside>

          <main className="lg:col-span-9">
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
                }}
              />
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
