import { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowDownRight, Moon, Search, Sun, X } from 'lucide-react';
import {
  CURRENT_APP_VERSION,
  CURRENT_EDITION_LABEL,
  UPDATE_LOGS,
  type UpdateCategory,
  type UpdateLogEntry,
} from '../data/updateLogs';
import { getUiCopy, type AppLanguage } from '../lib/i18n';
import { HamburgerMenu } from './HamburgerMenu';

interface UpdateLogsPageProps {
  isDark: boolean;
  language?: AppLanguage;
  partnerNames: string;
  onToggleTheme: () => void;
  onOpenHome: () => void;
  onOpenLogs: () => void;
  onOpenCredits: () => void;
  onOpenAdmin: () => void;
}

type CategoryFilter = 'All' | UpdateCategory;

const FILTER_OPTIONS: CategoryFilter[] = ['All', 'Feature', 'Design', 'Fix'];
const SMOOTH_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const GOLDEN_TEXT_CLASS =
  'bg-gradient-to-r from-[#8A6110] via-[#B8861B] to-[#6E4A07] bg-clip-text text-transparent dark:from-[#FCE596] dark:via-[#E2B548] dark:to-[#F6D36B]';

export function UpdateLogsPage({
  isDark,
  language = 'en',
  partnerNames,
  onToggleTheme,
  onOpenHome,
  onOpenLogs,
  onOpenCredits,
  onOpenAdmin,
}: UpdateLogsPageProps) {
  const prefersReducedMotion = useReducedMotion();
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeVersionId, setActiveVersionId] = useState<string>(
    UPDATE_LOGS[0]?.id ?? 'v3.6.0'
  );

  const copy = getUiCopy(language);
  const up = copy.updates;

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return UPDATE_LOGS.filter((entry) => {
      const matchesCategory = categoryFilter === 'All' || entry.category === categoryFilter;
      if (!matchesCategory) return false;
      if (!q) return true;
      return (
        entry.version.toLowerCase().includes(q) ||
        (entry.editionLabel?.toLowerCase().includes(q) ?? false) ||
        entry.promptNumber.toLowerCase().includes(q) ||
        entry.title.toLowerCase().includes(q) ||
        entry.summary.toLowerCase().includes(q) ||
        (entry.highlights?.some(
          (h) => h.area.toLowerCase().includes(q) || h.detail.toLowerCase().includes(q)
        ) ??
          false) ||
        entry.changes.some((c) => c.toLowerCase().includes(q)) ||
        Boolean(
          entry.bugReports?.some(
            (b) =>
              b.issue.toLowerCase().includes(q) ||
              b.problem.toLowerCase().includes(q) ||
              b.fix.toLowerCase().includes(q)
          )
        )
      );
    });
  }, [categoryFilter, searchQuery]);

  const leadEntry = useMemo(
    () => filteredLogs.find((entry) => Boolean(entry.editionLabel)),
    [filteredLogs]
  );

  const archiveEntries = useMemo(
    () => filteredLogs.filter((entry) => entry.id !== leadEntry?.id),
    [filteredLogs, leadEntry?.id]
  );

  const jumpToEntry = (id: string) => {
    setActiveVersionId(id);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  };

  const resetFilters = () => {
    setCategoryFilter('All');
    setSearchQuery('');
  };

  const renderCategoryColor = (category: UpdateCategory) => {
    if (category === 'Feature') return 'text-[#8A6110] dark:text-[#E5B84B]';
    if (category === 'Design') return 'text-[#1E5B4C] dark:text-[#6EE7B7]';
    return 'text-[#9A3412] dark:text-[#FDBA74]';
  };

  const translateFilter = (opt: CategoryFilter) => up.filters[opt] || opt;

  return (
    <div className="min-h-screen bg-[#FFFFFF] font-sans text-[#2A080C] transition-colors duration-300 dark:bg-[#110709] dark:text-[#FAF2F2]">
      {/* Strict 3-Zone Editorial Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E5C28E]/50 bg-[#FFFFFF]/95 backdrop-blur-xs dark:border-[#3B1E23] dark:bg-[#160A0D]/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <HamburgerMenu
              language={language}
              partnerNames={partnerNames}
              activeRoute="logs"
              onOpenHome={onOpenHome}
              onOpenLogs={onOpenLogs}
              onOpenCredits={onOpenCredits}
              onOpenAdmin={onOpenAdmin}
            />
            <span className="truncate font-serif text-xl font-semibold tracking-tight text-[#2A080C] dark:text-[#FAF2F2]">
              {up.heading}
            </span>
          </div>

          <nav
            aria-label="Filter updates by category"
            className="hidden sm:flex items-center gap-1 rounded-lg border border-[#E5C28E]/55 bg-[#FFF5F5] p-1 dark:border-[#3B1E23] dark:bg-[#1C0D11]"
          >
            {FILTER_OPTIONS.map((option) => {
              const active = categoryFilter === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => setCategoryFilter(option)}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C49243] whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#FFFFFF] text-[#6B0F1A] shadow-xs dark:bg-[#261116] dark:text-[#FAF2F2]'
                      : 'text-[#6D3840] hover:text-[#2A080C] dark:text-[#CBB0B4] dark:hover:text-[#FAF2F2]'
                  }`}
                >
                  {translateFilter(option)}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? copy.common.lightModeAria : copy.common.darkModeAria}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E5C28E]/60 bg-[#FFFFFF] px-4 text-xs font-medium text-[#2A080C] transition-colors hover:bg-[#FCE7E5]/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C49243] dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#FAF2F2] dark:hover:bg-[#261116] whitespace-nowrap shrink-0"
            >
              {isDark ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-[#C49243]" />
                  <span>{copy.nav.lightMode}</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-[#6B0F1A]" />
                  <span>{copy.nav.darkMode}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-10 pb-28 sm:px-8 sm:pt-14 sm:pb-28">
        {/* Editorial Masthead Banner Featuring Legacy <V3.2.0> in Golden Text */}
        <motion.section
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: SMOOTH_EASE }}
          className="mb-10 border-b border-[#E7E0D4] pb-9 dark:border-[#29241D]"
        >
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium tracking-widest uppercase text-[#6D6559] dark:text-[#A39887]">
            <span>{up.releaseChronicle}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">v{CURRENT_APP_VERSION}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {UPDATE_LOGS.length} {up.releasesSuffix}
            </span>
          </div>

          <div className="mt-3 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div className="max-w-3xl">
              <h1 className="font-serif text-4xl font-semibold tracking-tight text-balance text-[#1C1917] sm:text-5xl dark:text-[#F5EFE4]">
                {up.editionWord}{' '}
                <span className={`font-serif font-semibold ${GOLDEN_TEXT_CLASS}`}>
                  {CURRENT_EDITION_LABEL}
                </span>
              </h1>
              <p className="mt-3 max-w-2xl text-base leading-relaxed text-[#575046] dark:text-[#BFB5A6]">
                {up.heroDesc}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  resetFilters();
                  jumpToEntry(UPDATE_LOGS[0]?.id ?? 'v3.4.0');
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#C99F3B]/55 bg-[#FFFFFF] px-4 text-xs font-semibold transition-colors hover:bg-[#F7F1E2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A6E16] dark:border-[#D4A73F]/45 dark:bg-[#17130F] dark:hover:bg-[#231C12] whitespace-nowrap shrink-0"
              >
                <span className={GOLDEN_TEXT_CLASS}>{CURRENT_EDITION_LABEL}</span>
                <ArrowDownRight className="h-3.5 w-3.5 text-[#9A6E16] dark:text-[#E5B84B]" />
              </button>
            </div>
          </div>
        </motion.section>

        {/* Mobile Category Filter */}
        <div className="mb-6 flex flex-wrap items-center gap-1 rounded-lg border border-[#E7E0D4] bg-[#F3EFE6] p-1 sm:hidden dark:border-[#29241D] dark:bg-[#17130F]">
          {FILTER_OPTIONS.map((option) => {
            const active = categoryFilter === option;
            return (
              <button
                key={option}
                type="button"
                onClick={() => setCategoryFilter(option)}
                className={`flex-1 rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#FFFFFF] text-[#1C1917] shadow-xs dark:bg-[#241E17] dark:text-[#F8F3EA]'
                    : 'text-[#6D6559] hover:text-[#1C1917] dark:text-[#A39887] dark:hover:text-[#F5EFE4]'
                }`}
              >
                {translateFilter(option)}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
          {/* Left Sticky Archive Index Sidebar */}
          <aside className="lg:sticky lg:top-24 lg:col-span-4">
            <div className="rounded-xl border border-[#E7E0D4] bg-[#FFFFFF] p-6 dark:border-[#29241D] dark:bg-[#15120F]">
              <div className="flex items-center justify-between gap-2 text-xs text-[#6D6559] dark:text-[#A39887]">
                <span className={`font-serif text-sm font-semibold ${GOLDEN_TEXT_CLASS}`}>
                  {CURRENT_EDITION_LABEL}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {filteredLogs.length} / {UPDATE_LOGS.length} {up.shownLabel}
                </span>
              </div>

              <h2 className="mt-2 font-serif text-2xl font-medium tracking-tight text-[#1C1917] dark:text-[#F5EFE4]">
                {up.archiveIndex}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#575046] dark:text-[#A39887]">
                {up.archiveDesc}
              </p>

              {/* Search */}
              <div className="relative mt-5">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#9A9080]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={up.searchPlaceholder}
                  aria-label={up.searchPlaceholder}
                  className="h-10 w-full rounded-lg border border-[#E7E0D4] bg-[#FBF9F5] pr-9 pl-9 text-sm text-[#1C1917] placeholder:text-[#9A9080] focus:border-[#9A6E16] focus:bg-[#FFFFFF] focus:outline-none dark:border-[#29241D] dark:bg-[#0D0B09] dark:text-[#F5EFE4] dark:placeholder:text-[#787063] dark:focus:border-[#E5B84B]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[#6D6559] hover:text-[#1C1917] dark:text-[#A39887] dark:hover:text-[#F5EFE4]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Quick Version Index */}
              <div className="mt-6 border-t border-[#E7E0D4] pt-4 dark:border-[#29241D]">
                <p className="mb-2.5 text-xs font-medium tracking-wider uppercase text-[#6D6559] dark:text-[#A39887]">
                  {up.releaseDirectory}
                </p>
                <ul className="max-h-80 space-y-1 overflow-y-auto pr-1">
                  {filteredLogs.map((entry: UpdateLogEntry) => {
                    const isActive = activeVersionId === entry.id;
                    const isLegacyGold = Boolean(entry.editionLabel);
                    return (
                      <li key={entry.id}>
                        <button
                          type="button"
                          onClick={() => jumpToEntry(entry.id)}
                          className={`flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-xs transition-colors ${
                            isActive
                              ? 'bg-[#F3EFE6] font-medium text-[#1C1917] dark:bg-[#231D16] dark:text-[#F5EFE4]'
                              : 'text-[#575046] hover:bg-[#F7F4EE] hover:text-[#1C1917] dark:text-[#A39887] dark:hover:bg-[#1C1712] dark:hover:text-[#F5EFE4]'
                          }`}
                        >
                          <span
                            className={`font-mono tabular-nums shrink-0 ${
                              isLegacyGold ? `font-semibold ${GOLDEN_TEXT_CLASS}` : ''
                            }`}
                          >
                            {isLegacyGold ? `v${entry.version}` : `v${entry.version}`}
                          </span>
                          <span className="truncate">
                            {isLegacyGold ? entry.editionLabel : entry.title}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="mt-5 border-t border-[#E7E0D4] pt-4 text-xs text-[#6D6559] dark:border-[#29241D] dark:text-[#A39887]">
                Use the Hamburger Menu to switch pages.
              </div>
            </div>
          </aside>

          {/* Right Editorial Feed */}
          <section className="space-y-8 lg:col-span-8">
            {filteredLogs.length === 0 ? (
              <div className="rounded-xl border border-[#E7E0D4] bg-[#FFFFFF] px-6 py-16 text-center dark:border-[#29241D] dark:bg-[#15120F]">
                <p className="font-serif text-2xl font-medium text-[#1C1917] dark:text-[#F5EFE4]">
                  {up.noMatches}
                </p>
                <p className="mt-1.5 text-sm text-[#6D6559] dark:text-[#A39887]">
                  {up.noMatchesDesc}
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-5 inline-flex h-10 items-center rounded-lg border border-[#C99F3B]/55 bg-[#FFFFFF] px-4 text-xs font-semibold text-[#8A6110] transition-colors hover:bg-[#F7F1E2] dark:border-[#D4A73F]/45 dark:bg-[#1D1710] dark:text-[#E5B84B] whitespace-nowrap shrink-0"
                >
                  {up.resetFilters}
                </button>
              </div>
            ) : (
              <>
                {/* Featured Lead Story Card: Legacy <V3.2.0> */}
                {leadEntry && (
                  <motion.article
                    id={leadEntry.id}
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.48, ease: SMOOTH_EASE }}
                    className="scroll-mt-24 overflow-hidden rounded-xl border border-[#C99F3B]/45 bg-[#FFFFFF] dark:border-[#D4A73F]/35 dark:bg-[#161310]"
                  >
                    <div className="h-px w-full bg-gradient-to-r from-transparent via-[#C59528] to-transparent opacity-80" />

                    <div className="p-6 sm:p-8">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6D6559] dark:text-[#A39887]">
                        <span className={`font-serif text-base font-semibold ${GOLDEN_TEXT_CLASS}`}>
                          {leadEntry.editionLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">Version {leadEntry.version}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold tracking-wider uppercase text-[#8A6110] dark:text-[#E5B84B]">
                          {up.majorUpdate}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[#1E5B4C] dark:text-[#6EE7B7]">
                          {up.latest}
                        </span>
                      </div>

                      <h2 className="mt-3 font-serif text-3xl font-semibold tracking-tight text-balance text-[#1C1917] sm:text-4xl dark:text-[#F5EFE4]">
                        <span className={GOLDEN_TEXT_CLASS}>{leadEntry.editionLabel}</span>
                        <span className="mx-2 text-[#C99F3B]/60" aria-hidden="true">
                          —
                        </span>
                        <span>{leadEntry.title}</span>
                      </h2>

                      <p className="mt-4 max-w-prose text-base leading-relaxed text-[#464037] first-letter:float-left first-letter:mr-2.5 first-letter:font-serif first-letter:text-4xl first-letter:leading-none first-letter:font-semibold first-letter:text-[#8A6110] dark:text-[#D5CCC0] dark:first-letter:text-[#E5B84B]">
                        {leadEntry.summary}
                      </p>

                      {/* Planned Feature Architecture Grid */}
                      {leadEntry.highlights && leadEntry.highlights.length > 0 && (
                        <div className="mt-7 border-t border-[#E7E0D4] pt-6 dark:border-[#29241D]">
                          <p className="text-xs font-medium tracking-widest uppercase text-[#6D6559] dark:text-[#A39887]">
                            {up.scopeHeading}
                          </p>
                          <dl className="mt-4 grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
                            {leadEntry.highlights.map((item) => (
                              <div
                                key={item.area}
                                className="border-b border-[#EFE9DD] pb-4 dark:border-[#241F18]"
                              >
                                <dt className="font-serif text-lg font-semibold text-[#1C1917] dark:text-[#F5EFE4]">
                                  {item.area}
                                </dt>
                                <dd className="mt-1.5 text-xs leading-relaxed text-[#575046] dark:text-[#BFB5A6]">
                                  {item.detail}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      )}

                      {/* Bug Reports & Engineering Resolutions */}
                      {leadEntry.bugReports && leadEntry.bugReports.length > 0 && (
                        <div className="mt-7 border-t border-[#E7E0D4] pt-6 dark:border-[#29241D]">
                          <p className="text-xs font-medium tracking-widest uppercase text-[#6D6559] dark:text-[#A39887]">
                            {up.fixesHeading}
                          </p>
                          <div className="mt-4 divide-y divide-[#EFE9DD] border-y border-[#EFE9DD] dark:divide-[#241F18] dark:border-[#241F18]">
                            {leadEntry.bugReports.map((bug, bugIdx) => (
                              <div key={bugIdx} className="py-4">
                                <h3 className="text-sm font-semibold text-[#1C1917] dark:text-[#F5EFE4]">
                                  {bug.issue}
                                </h3>
                                <div className="mt-2 grid grid-cols-1 gap-3 text-xs leading-relaxed sm:grid-cols-2 sm:gap-6">
                                  <div>
                                    <span className="font-mono font-semibold uppercase tracking-wider text-[#9A3412] dark:text-[#FDBA74]">
                                      {up.problemLabel}
                                    </span>
                                    <p className="mt-1 text-[#575046] dark:text-[#A39887]">
                                      {bug.problem}
                                    </p>
                                  </div>
                                  <div>
                                    <span className="font-mono font-semibold uppercase tracking-wider text-[#1E5B4C] dark:text-[#6EE7B7]">
                                      {up.fixLabel}
                                    </span>
                                    <p className="mt-1 text-[#3F3A32] dark:text-[#DED6C8]">
                                      {bug.fix}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Complete Release Notes */}
                      <div className="mt-7">
                        <p className="text-xs font-medium tracking-widest uppercase text-[#6D6559] dark:text-[#A39887]">
                          {up.changelogHeading}
                        </p>
                        <ul className="mt-3 space-y-2.5 text-sm text-[#3F3A32] dark:text-[#DED6C8]">
                          {leadEntry.changes.map((change, changeIdx) => (
                            <li key={changeIdx} className="flex items-baseline gap-2.5 leading-relaxed">
                              <span
                                aria-hidden="true"
                                className="font-mono text-xs font-semibold text-[#9A6E16] dark:text-[#E5B84B] shrink-0"
                              >
                                —
                              </span>
                              <span>{change}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </motion.article>
                )}

                {/* Historical Release Ledger */}
                {archiveEntries.length > 0 && (
                  <div className="overflow-hidden rounded-xl border border-[#E7E0D4] bg-[#FFFFFF] dark:border-[#29241D] dark:bg-[#15120F]">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E0D4] px-6 py-4 dark:border-[#29241D]">
                      <span className="font-serif text-lg font-medium text-[#1C1917] dark:text-[#F5EFE4]">
                        {up.priorLedger}
                      </span>
                      <span className="font-mono text-xs text-[#6D6559] tabular-nums dark:text-[#A39887]">
                        {archiveEntries.length} {up.earlierReleases}
                      </span>
                    </div>

                    <div className="divide-y divide-[#E7E0D4] dark:divide-[#29241D]">
                      {archiveEntries.map((entry, idx) => (
                        <motion.article
                          key={entry.id}
                          id={entry.id}
                          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.36,
                            delay: Math.min(idx * 0.03, 0.22),
                            ease: SMOOTH_EASE,
                          }}
                          className={`scroll-mt-24 px-6 py-7 sm:px-8 ${
                            entry.isMajor ? 'bg-[#FBF7EE] dark:bg-[#1A1610]' : ''
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#6D6559] dark:text-[#A39887]">
                            <span className="font-mono text-sm font-semibold text-[#1C1917] tabular-nums dark:text-[#F5EFE4]">
                              Version {entry.version}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{entry.promptNumber}</span>
                            <span aria-hidden="true">·</span>
                            <span className={`font-medium ${renderCategoryColor(entry.category)}`}>
                              {translateFilter(entry.category)}
                            </span>
                            {entry.isMajor && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono font-semibold uppercase tracking-wider text-[#8A6110] dark:text-[#E5B84B]">
                                  {up.majorUpdate}
                                </span>
                              </>
                            )}
                          </div>

                          <h3 className="mt-2 font-serif text-2xl font-medium tracking-tight text-balance text-[#1C1917] dark:text-[#F5EFE4]">
                            {entry.title}
                          </h3>

                          <p className="mt-2 max-w-prose text-sm leading-relaxed text-[#575046] dark:text-[#BFB5A6]">
                            {entry.summary}
                          </p>

                          {entry.bugReports && entry.bugReports.length > 0 && (
                            <div className="mt-4 divide-y divide-[#EFE9DD] border-y border-[#EFE9DD] dark:divide-[#241F18] dark:border-[#241F18]">
                              {entry.bugReports.map((bug, bugIdx) => (
                                <div key={bugIdx} className="py-3.5">
                                  <h4 className="text-sm font-semibold text-[#1C1917] dark:text-[#F5EFE4]">
                                    {bug.issue}
                                  </h4>
                                  <div className="mt-2 grid grid-cols-1 gap-2.5 text-xs leading-relaxed sm:grid-cols-2 sm:gap-5">
                                    <div>
                                      <span className="font-mono font-semibold uppercase tracking-wider text-[#9A3412] dark:text-[#FDBA74]">
                                        {up.problemLabel}
                                      </span>
                                      <p className="mt-1 text-[#575046] dark:text-[#A39887]">
                                        {bug.problem}
                                      </p>
                                    </div>
                                    <div>
                                      <span className="font-mono font-semibold uppercase tracking-wider text-[#1E5B4C] dark:text-[#6EE7B7]">
                                        {up.fixLabel}
                                      </span>
                                      <p className="mt-1 text-[#3F3A32] dark:text-[#DED6C8]">
                                        {bug.fix}
                                      </p>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          <ul className="mt-4 space-y-2 border-t border-[#EFE9DD] pt-4 text-sm text-[#3F3A32] dark:border-[#241F18] dark:text-[#DED6C8]">
                            {entry.changes.map((change, changeIdx) => (
                              <li key={changeIdx} className="flex items-baseline gap-2.5 leading-relaxed">
                                <span
                                  aria-hidden="true"
                                  className="font-mono text-xs text-[#9A9080] dark:text-[#787063] shrink-0"
                                >
                                  —
                                </span>
                                <span>{change}</span>
                              </li>
                            ))}
                          </ul>
                        </motion.article>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
