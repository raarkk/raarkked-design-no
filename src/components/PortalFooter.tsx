import { useGuestSession } from '../lib/guest-session-context';
import { formatPersonName, type AppLanguage } from '../lib/i18n';

export type FooterRouteKey = 'logs' | 'credits' | 'terms' | 'privacy';

interface PortalFooterProps {
  venueLine: string;
  language: AppLanguage;
  activeRoute?: FooterRouteKey;
  /** Optional couple names; when omitted the footer shows a refined generic seal. */
  partnerNames?: string;
  onOpenLogs?: () => void;
  onOpenCredits?: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
}

export function PortalFooter({
  venueLine,
  language,
  activeRoute,
  partnerNames,
  onOpenLogs,
  onOpenCredits,
  onOpenTerms,
  onOpenPrivacy,
}: PortalFooterProps) {
  const session = useGuestSession();
  const handleTerms = onOpenTerms ?? session.onOpenTerms;
  const handlePrivacy = onOpenPrivacy ?? session.onOpenPrivacy;

  const formattedPartners = partnerNames
    ? formatPersonName(partnerNames, language, 'formal')
    : '';
  const initials = formattedPartners
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');

  const links: Array<{
    key: FooterRouteKey;
    label: string;
    onClick?: () => void;
  }> = [
    { key: 'logs', label: 'Logs', onClick: onOpenLogs },
    { key: 'credits', label: 'Credits', onClick: onOpenCredits },
    { key: 'terms', label: 'Terms of Service', onClick: handleTerms },
    { key: 'privacy', label: 'Privacy Policy', onClick: handlePrivacy },
  ];

  return (
    <footer className="rk-footer px-6 py-7 sm:px-9 sm:py-8">
      <div
        className="pointer-events-none absolute -top-24 -right-16 h-60 w-60 rounded-full border border-[color:var(--rk-gold)]/20"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-28 -left-16 h-64 w-64 rounded-full border border-[color:var(--rk-gold)]/15"
        aria-hidden="true"
      />

      <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-4">
          <span className="rk-monogram h-12 w-12 text-base" aria-hidden="true">
            {initials ? (
              <>
                {initials.charAt(0)}
                <span className="rk-amp mx-[0.02em] text-[1.2rem]">&amp;</span>
                {initials.charAt(1)}
              </>
            ) : (
              <span className="rk-amp text-[1.3rem]">&amp;</span>
            )}
          </span>
          <div className="min-w-0">
            {formattedPartners && (
              <p className="font-serif text-xl leading-tight font-medium text-[color:var(--rk-cream)]">
                {formattedPartners}
              </p>
            )}
            <p className="mt-0.5 flex items-center gap-2 text-[11px] leading-relaxed tracking-[0.08em] text-[color:var(--rk-cream-soft)]">
              <span
                className="inline-block h-1 w-1 shrink-0 rounded-full bg-[color:var(--rk-gold-bright)]"
                aria-hidden="true"
              />
              <span>{venueLine}</span>
            </p>
          </div>
        </div>

        <nav aria-label="Footer links" className="flex flex-wrap items-center gap-x-5 gap-y-0.5">
          {links
            .filter((link) => Boolean(link.onClick))
            .map((link) => {
              const isActive = activeRoute === link.key;
              return (
                <button
                  key={link.key}
                  type="button"
                  onClick={link.onClick}
                  aria-current={isActive ? 'page' : undefined}
                  className="rk-footer-link inline-flex min-h-[2.5rem] items-center whitespace-nowrap"
                >
                  {link.label}
                </button>
              );
            })}
        </nav>
      </div>

      <div className="relative mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[color:rgba(255,247,236,0.14)] pt-4 text-[10px] tracking-[0.2em] text-[color:var(--rk-cream-soft)] uppercase">
        <span>With love, and a toast to you</span>
        <span className="rk-kicker rk-kicker-on-dark">
          <span className="rk-kicker-line rk-kicker-line-sm" aria-hidden="true" />
          Save us a dance
        </span>
      </div>
    </footer>
  );
}
