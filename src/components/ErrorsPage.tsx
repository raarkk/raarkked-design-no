import { useMemo, useState } from 'react';
import { AlertTriangle, Search, ShieldAlert } from 'lucide-react';
import { SYSTEM_ERROR_CATALOG, type ErrorCategory } from '../lib/error-catalog';
import { HamburgerMenu } from './HamburgerMenu';

interface ErrorsPageProps {
  partnerNames: string;
  onOpenHome: () => void;
  onOpenLogs: () => void;
  onOpenCredits: () => void;
  onOpenAdmin: () => void;
}

const CATEGORIES: Array<'All' | ErrorCategory> = [
  'All',
  'Auth',
  'Guest & Account',
  'Survey & RSVP',
  'Admin Console',
  'Server & Network',
];

export function ErrorsPage({
  partnerNames,
  onOpenHome,
  onOpenLogs,
  onOpenCredits,
  onOpenAdmin,
}: ErrorsPageProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | ErrorCategory>('All');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SYSTEM_ERROR_CATALOG.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.whereItShows.toLowerCase().includes(q) ||
        item.cause.toLowerCase().includes(q) ||
        item.howToFix.toLowerCase().includes(q)
      );
    });
  }, [query, category]);

  return (
    <div className="relative z-10 min-h-screen w-full overflow-x-clip px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="jm-topbar flex flex-wrap items-center justify-between gap-3 border-b border-[#E9C9C6] pb-5 dark:border-[#3D1D22]">
          <div className="flex items-start gap-3">
            <HamburgerMenu
              language="en"
              partnerNames={partnerNames}
              onOpenHome={onOpenHome}
              onOpenLogs={onOpenLogs}
              onOpenCredits={onOpenCredits}
              onOpenAdmin={onOpenAdmin}
            />
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-[#6B0F1A] dark:text-[#C49243]">
                System Reference · Direct Access
              </p>
              <h1 className="mt-1 font-serif text-3xl font-medium text-[#2A080C] sm:text-4xl dark:text-[#FAF2F2]">
                Numbered Error Directory
              </h1>
              <p className="mt-1 text-xs text-[#6D3840] dark:text-[#D6B8BC]">
                Diagnostic index of error codes, where they appear in the portal, and recommended recovery steps.
              </p>
            </div>
          </div>
        </div>

        {/* Search & Category Filters */}
        <div className="rounded-2xl border border-[#E9C9C6] bg-white p-5 dark:border-[#3D1D22] dark:bg-[#1C0D11]">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#6D3840] dark:text-[#D6B8BC]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by error number (e.g. ERR-401), screen, or message..."
              className="h-10 w-full rounded-xl border border-[#E9C9C6] bg-[#FFF5F5] pr-4 pl-10 text-sm text-[#2A080C] placeholder:text-[#9A6870] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#12080A] dark:text-[#FAF2F2]"
            />
          </div>

          <div className="mt-3.5 flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  category === cat
                    ? 'border-[#6B0F1A] bg-[#6B0F1A] text-white'
                    : 'border-[#E9C9C6] bg-[#FFF5F5] text-[#6D3840] hover:bg-[#FCE7E5] dark:border-[#47242A] dark:bg-[#160A0D] dark:text-[#D6B8BC]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Error Catalog Grid */}
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-[#E9C9C6] bg-white p-8 text-center dark:border-[#3D1D22] dark:bg-[#1C0D11]">
            <ShieldAlert className="mx-auto h-7 w-7 text-[#6B0F1A] dark:text-[#F3B6BE]" />
            <p className="mt-2 text-sm font-medium text-[#2A080C] dark:text-[#FAF2F2]">
              No matching error codes found.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((entry) => (
              <article
                key={entry.code}
                className="rounded-2xl border border-[#E9C9C6] bg-white p-5 dark:border-[#3D1D22] dark:bg-[#1C0D11]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#6B0F1A] px-2.5 py-1 font-mono text-xs font-bold text-white tabular-nums">
                      <AlertTriangle className="h-3 w-3" />
                      {entry.code}
                    </span>
                    <h2 className="font-serif text-xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                      {entry.title}
                    </h2>
                  </div>
                  <span className="rounded-md border border-[#E5C28E] bg-[#FCE7E5] px-2.5 py-0.5 text-[11px] font-semibold text-[#6B0F1A] dark:border-[#47242A] dark:bg-[#261116] dark:text-[#F3B6BE]">
                    {entry.category}
                  </span>
                </div>

                <dl className="mt-3 grid grid-cols-1 gap-2.5 border-t border-[#E9C9C6] pt-3 text-xs sm:grid-cols-3 dark:border-[#3D1D22]">
                  <div>
                    <dt className="font-semibold uppercase tracking-wider text-[#6D3840] dark:text-[#C49243]">
                      Where it shows up
                    </dt>
                    <dd className="mt-1 font-mono text-[11px] leading-relaxed text-[#2A080C] dark:text-[#FAF2F2]">
                      {entry.whereItShows}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold uppercase tracking-wider text-[#6D3840] dark:text-[#C49243]">
                      Trigger / Cause
                    </dt>
                    <dd className="mt-1 leading-relaxed text-[#6D3840] dark:text-[#D6B8BC]">
                      {entry.cause}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold uppercase tracking-wider text-[#6D3840] dark:text-[#C49243]">
                      Recommended Fix
                    </dt>
                    <dd className="mt-1 leading-relaxed text-[#2A080C] dark:text-[#FAF2F2]">
                      {entry.howToFix}
                    </dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
