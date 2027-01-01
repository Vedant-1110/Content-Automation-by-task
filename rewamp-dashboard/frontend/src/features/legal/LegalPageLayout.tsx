import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Sparkles, ArrowLeft, ArrowUp, ChevronDown } from 'lucide-react';

export interface TocItem {
  id: string;
  label: string;
}

interface LegalPageLayoutProps {
  title: string;
  pageTitle: string;
  effectiveDate: string;
  toc: TocItem[];
  children: React.ReactNode;
}

const LEGAL_NAV = [
  { to: '/privacy-policy', label: 'Privacy Policy' },
  { to: '/terms', label: 'Terms of Service' },
  { to: '/data-deletion', label: 'Data Deletion' },
];

export function LegalPageLayout({ title, pageTitle, effectiveDate, toc, children }: LegalPageLayoutProps) {
  const { pathname } = useLocation();
  const [activeId, setActiveId] = useState<string>(toc[0]?.id ?? '');
  const [mobileTocOpen, setMobileTocOpen] = useState(false);

  useEffect(() => {
    document.title = `${pageTitle} | Crevo`;
  }, [pageTitle]);

  useEffect(() => {
    if (toc.length === 0) return;

    const elements = toc
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => el !== null);

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);

        if (visible.length > 0) {
          setActiveId(visible[0].target.id);
        }
      },
      {
        rootMargin: '-88px 0px -65% 0px',
        threshold: 0,
      }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [toc, pathname]);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActiveId(id);
      setMobileTocOpen(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <Link to="/login" className="inline-flex items-center gap-2 font-semibold text-slate-900 dark:text-white shrink-0">
            <span className="h-7 w-7 rounded-md bg-indigo-600 text-white flex items-center justify-center">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <span className="text-base tracking-tight">Crevo</span>
          </Link>

          <nav className="hidden md:flex items-center gap-1" aria-label="Legal documents">
            {LEGAL_NAV.map((item) => {
              const active = pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    active
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-900'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900 shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Crevo
          </Link>
        </div>

        {/* Mobile Legal Nav */}
        <nav
          className="md:hidden border-t border-slate-100 dark:border-slate-800/80 px-4 py-2 flex items-center gap-1.5 overflow-x-auto"
          aria-label="Legal documents mobile"
        >
          {LEGAL_NAV.map((item) => {
            const active = pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      {/* Main Two-Column Documentation Layout */}
      <div className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12">
        <div className="flex flex-col lg:flex-row gap-8 lg:gap-12 items-start">
          {/* Desktop Sticky Sidebar */}
          {toc.length > 0 && (
            <aside className="hidden lg:block w-[260px] shrink-0 sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto pr-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-3 px-3">
                On this page
              </p>
              <nav aria-label="Table of contents" className="border-l border-slate-200 dark:border-slate-800 space-y-0.5">
                {toc.map((item) => {
                  const isActive = activeId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => scrollToSection(item.id)}
                      className={`w-full text-left pl-3 pr-2 py-1.5 text-[13px] leading-snug transition-colors -ml-px border-l-2 ${
                        isActive
                          ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 font-medium'
                          : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </nav>
            </aside>
          )}

          {/* Mobile Collapsible Table of Contents */}
          {toc.length > 0 && (
            <div className="lg:hidden w-full border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50 dark:bg-slate-900/60">
              <button
                type="button"
                onClick={() => setMobileTocOpen((prev) => !prev)}
                aria-expanded={mobileTocOpen}
                className="w-full flex items-center justify-between px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300"
              >
                <span>On this page</span>
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${mobileTocOpen ? 'rotate-180' : ''}`}
                />
              </button>
              {mobileTocOpen && (
                <nav
                  aria-label="Mobile table of contents"
                  className="border-t border-slate-200 dark:border-slate-800 px-3 py-2 space-y-1"
                >
                  {toc.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => scrollToSection(item.id)}
                      className={`w-full text-left px-2 py-1.5 rounded text-sm ${
                        activeId === item.id
                          ? 'text-indigo-600 dark:text-indigo-400 font-medium bg-indigo-50/70 dark:bg-indigo-950/40'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </nav>
              )}
            </div>
          )}

          {/* Main Reading Surface */}
          <main className="flex-1 min-w-0 max-w-[820px] w-full">
            <article>
              <header className="border-b border-slate-200 dark:border-slate-800 pb-6 mb-8 space-y-2">
                <h1 className="text-[28px] sm:text-[34px] font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
                  {title}
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Effective date: {effectiveDate}
                </p>
              </header>

              <div className="space-y-8 text-[15px] sm:text-base leading-[1.7] text-slate-700 dark:text-slate-300 break-words [&_h2]:text-xl [&_h2]:sm:text-[22px] [&_h2]:font-semibold [&_h2]:text-slate-900 [&_h2]:dark:text-white [&_section]:scroll-mt-20">
                {children}
              </div>
            </article>
          </main>
        </div>
      </div>

      {/* Minimal Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-slate-900 dark:text-white">Crevo</span>
            <span>·</span>
            <span>Rewamp Digital</span>
            <span>·</span>
            <a href="mailto:info@rewampdigital.com" className="hover:text-slate-900 dark:hover:text-white underline">
              info@rewampdigital.com
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <Link to="/privacy-policy" className="hover:text-slate-900 dark:hover:text-white">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-slate-900 dark:hover:text-white">
              Terms of Service
            </Link>
            <Link to="/data-deletion" className="hover:text-slate-900 dark:hover:text-white">
              Data Deletion
            </Link>
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-400"
            >
              <ArrowUp className="h-3.5 w-3.5" />
              Back to top
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
