import { motion } from 'motion/react';
import { ExternalLink, MessageSquare, Moon, Sun } from 'lucide-react';
import { useGuestSession } from '../lib/guest-session-context';
import { getUiCopy, type AppLanguage } from '../lib/i18n';
import { HamburgerMenu } from './HamburgerMenu';
import { PortalFooter } from './PortalFooter';
import type { WeddingSettingsDTO } from '../types/wedding';

interface CreditsPageProps {
  settings: WeddingSettingsDTO;
  isDark: boolean;
  language: AppLanguage;
  onToggleTheme: () => void;
  onOpenHome: () => void;
  onOpenLogs: () => void;
  onOpenCredits: () => void;
  onOpenAdmin: () => void;
}

export function CreditsPage({
  settings,
  isDark,
  language,
  onToggleTheme,
  onOpenHome,
  onOpenLogs,
  onOpenCredits,
  onOpenAdmin,
}: CreditsPageProps) {
  const { designPreset } = useGuestSession();
  const isClassicPreset = designPreset === 'classic';
  const copy = getUiCopy(language);
  const formattedPartners = settings.partnerNames;

  return (
    <main
      className="relative z-10 flex min-h-screen flex-col justify-between px-4 pt-6 pb-28 transition-colors duration-300 sm:px-8 sm:pb-28 lg:py-10 lg:pb-28"
    >
      {/* Top Action Row */}
      <div className="jm-topbar mx-auto mb-6 flex w-full max-w-4xl flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 shrink-0">
          <HamburgerMenu
            language={language}
            partnerNames={settings.partnerNames}
            activeRoute="credits"
            onOpenHome={onOpenHome}
            onOpenLogs={onOpenLogs}
            onOpenCredits={onOpenCredits}
            onOpenAdmin={onOpenAdmin}
          />
          <span className="font-serif text-lg font-medium tracking-tight text-[#2A080C] dark:text-[#FAF2F2]">
            {copy.credits.heading}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? copy.nav.lightMode : copy.nav.darkMode}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E5C28E] bg-white px-3.5 text-xs font-medium text-[#2A080C] transition-colors hover:bg-[#FCE7E5] dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#FAF2F2] dark:hover:bg-[#261116] whitespace-nowrap shrink-0"
          >
            {isDark ? (
              <>
                <Sun className="h-3.5 w-3.5 text-[#C49243]" />
                {copy.nav.lightMode}
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-[#6B0F1A]" />
                {copy.nav.darkMode}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Editorial Colophon Container */}
      <div className="mx-auto flex w-full max-w-4xl flex-1 items-center justify-center">
        <motion.article
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
          className="w-full overflow-hidden rounded-2xl border border-[#e5ddd2] bg-white transition-colors duration-300 dark:border-[#342a27] dark:bg-[#1a1514]"
          style={{
            backgroundColor: 'var(--portal-card)',
            borderColor: 'var(--portal-border)',
          }}
        >
          {/* Editorial Header */}
          <header
            className="border-b border-[#e5ddd2] px-7 py-8 transition-colors duration-300 sm:px-10 sm:py-10 dark:border-[#342a27] dark:bg-[#211a18]"
            style={{
              backgroundColor: 'var(--portal-card-alt)',
              borderColor: 'var(--portal-border)',
            }}
          >
            <p
              className="text-xs font-medium tracking-[0.2em] uppercase"
              style={isClassicPreset ? { color: 'var(--portal-accent-ink, #63212B)' } : undefined}
            >
              {copy.credits.eyebrow}
            </p>
            <h1
              className="mt-3 max-w-2xl font-serif text-3xl font-medium tracking-tight text-balance sm:text-5xl dark:text-[#f5ede4]"
              style={{ color: 'var(--portal-text)' }}
            >
              {copy.credits.heading}
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#57534e] dark:text-[#bfb3a9]">
              {copy.credits.subtitlePrefix} {formattedPartners}.
            </p>
          </header>

          {/* Credits Directory */}
          <div className="space-y-10 px-7 py-8 sm:px-10 sm:py-10">
            <section aria-labelledby="production-credits-heading">
              <h2
                id="production-credits-heading"
                className="text-xs font-medium tracking-[0.18em] text-[#78716c] uppercase dark:text-[#a89b91]"
              >
                {copy.credits.sectionHeading}
              </h2>

              <dl className="mt-4 divide-y divide-[#e8e0d5] border-y border-[#e8e0d5] dark:divide-[#342a27] dark:border-[#342a27]">
                {settings.credits.map((item) => (
                  <div
                    key={item.id}
                    className="grid grid-cols-1 gap-1.5 py-4 sm:grid-cols-12 sm:items-baseline sm:gap-6"
                  >
                    <dt className="text-xs font-medium tracking-wider text-[#78716c] uppercase sm:col-span-4 dark:text-[#a89b91]">
                      {item.role}
                    </dt>
                    <dd className="font-serif text-xl font-medium text-[#1c1917] sm:col-span-8 dark:text-[#f5ede4]">
                      {item.names}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            {/* Direct Facebook RSVP Alternative */}
            <section aria-labelledby="direct-dm-heading">
              <div className="flex items-center gap-2">
                <MessageSquare
                  className="h-4 w-4 shrink-0"
                  style={{ color: 'var(--portal-accent-ink, #63212B)' }}
                />
                <h2
                  id="direct-dm-heading"
                  className="text-xs font-medium tracking-[0.18em] text-[#78716c] uppercase dark:text-[#a89b91]"
                >
                  {copy.credits.fbHeading}
                </h2>
              </div>

              <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[#57534e] dark:text-[#cfc3b8]">
                {copy.credits.fbDesc}
              </p>

              <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {settings.facebookContacts.map((contact) => (
                  <a
                    key={contact.id}
                    href={contact.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center justify-between gap-4 rounded-xl border border-[#dfd5c8] bg-white/80 px-5 py-4 transition-colors hover:border-[#b06d63]/70 hover:bg-[#f9f4ed] dark:border-[#382e2b] dark:bg-[#14100f] dark:hover:border-[#c77a6e]/60 dark:hover:bg-[#231c1a]"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="font-serif text-lg font-medium text-[#1c1917] dark:text-[#f5ede4]">
                          {contact.name}
                        </span>
                        {contact.roleNote && (
                          <>
                            <span
                              aria-hidden="true"
                              className="text-xs text-[#a8a29e] dark:text-[#7a6f67]"
                            >
                              ·
                            </span>
                            <span
                              className="text-xs font-medium"
                              style={isClassicPreset ? { color: 'var(--portal-accent-ink, #63212B)' } : undefined}
                            >
                              {contact.roleNote === 'Developer' ? copy.common.developerLabel : contact.roleNote}
                            </span>
                          </>
                        )}
                      </div>
                      <p className="mt-1 truncate font-mono text-[11px] text-[#57534e] underline decoration-[#d6c9b8] underline-offset-2 group-hover:text-[#1c1917] dark:text-[#bfb3a9] dark:decoration-[#52433e] dark:group-hover:text-[#f5ede4]">
                        {contact.url}
                      </p>
                    </div>

                    <ExternalLink
                      className="h-4 w-4 shrink-0 text-[#78716c] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#1c1917] dark:text-[#a89b91] dark:group-hover:text-[#f5ede4]"
                      aria-hidden="true"
                    />
                  </a>
                ))}
              </div>
            </section>

            {/* Footer */}
            <PortalFooter
              venueLine={settings.footerVenueLine}
              language={language}
              activeRoute="credits"
              onOpenLogs={onOpenLogs}
              onOpenCredits={onOpenCredits}
            />
          </div>
        </motion.article>
      </div>
    </main>
  );
}
