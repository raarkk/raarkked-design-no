import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Award,
  ChevronRight,
  History,
  Home,
  Image as ImageIcon,
  Lock,
  MessageCircle,
  ShieldAlert,
  SlidersHorizontal,
  UserCog,
  X,
} from 'lucide-react';
import { CURRENT_EDITION_LABEL } from '../data/updateLogs';
import { useGuestSession } from '../lib/guest-session-context';
import { formatPersonName, getUiCopy, type AppLanguage } from '../lib/i18n';
import { acquireScrollLock, releaseScrollLock } from '../lib/scroll-lock';
import {
  VISUAL_INTENSITY_LEVELS,
  visualIntensityFromIndex,
  visualIntensityIndex,
} from '../lib/visual-intensity';

export type MenuRouteKey =
  | 'home'
  | 'picture'
  | 'chat'
  | 'account'
  | 'logs'
  | 'report'
  | 'server'
  | 'credits'
  | 'admin';

interface HamburgerMenuProps {
  language: AppLanguage;
  partnerNames: string;
  activeRoute?: MenuRouteKey;
  /** Use light-on-wine styling when the trigger sits on a dark burgundy header. */
  inverted?: boolean;
  onOpenHome: () => void;
  onOpenLogs: () => void;
  onOpenCredits: () => void;
  onOpenAdmin: () => void;
}

interface MenuItemDef {
  key: MenuRouteKey;
  label: string;
  sublabel: string;
  icon: ReactNode;
  onClick: () => void;
}

export function HamburgerMenu({
  language,
  partnerNames,
  activeRoute,
  inverted = false,
  onOpenHome,
  onOpenLogs,
  onOpenCredits,
  onOpenAdmin,
}: HamburgerMenuProps) {
  const [open, setOpen] = useState(false);
  const {
    guestProfile,
    guestToken,
    onOpenAccount,
    onOpenPictures,
    onOpenChat,
    onOpenReport,
    onOpenServer,
    onOpenTerms,
    onOpenPrivacy,
    visualIntensity,
    onChangeVisualIntensity,
  } = useGuestSession();

  const copy = getUiCopy(language);
  const menuCopy = copy.menu;
  const visualsCopy = copy.visuals;
  const visualIndex = visualIntensityIndex(visualIntensity);
  const visualLevel =
    VISUAL_INTENSITY_LEVELS[visualIndex] ?? VISUAL_INTENSITY_LEVELS[VISUAL_INTENSITY_LEVELS.length - 1];
  const visualProgress = `${(visualIndex / (VISUAL_INTENSITY_LEVELS.length - 1)) * 100}%`;

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    acquireScrollLock('hamburger-menu');

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      releaseScrollLock('hamburger-menu');
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const items: MenuItemDef[] = [
    {
      key: 'home',
      label: menuCopy.items.home.label,
      sublabel: menuCopy.items.home.sub,
      icon: <Home className="h-[18px] w-[18px]" aria-hidden="true" />,
      onClick: onOpenHome,
    },
    {
      key: 'picture',
      label: menuCopy.items.picture.label,
      sublabel: menuCopy.items.picture.sub,
      icon: <ImageIcon className="h-[18px] w-[18px]" aria-hidden="true" />,
      onClick: onOpenPictures,
    },
    {
      key: 'chat',
      label: menuCopy.items.chat.label,
      sublabel: menuCopy.items.chat.sub,
      icon: <MessageCircle className="h-[18px] w-[18px]" aria-hidden="true" />,
      onClick: onOpenChat,
    },
    {
      key: 'account',
      label: menuCopy.items.account.label,
      sublabel: menuCopy.items.account.sub,
      icon: <UserCog className="h-[18px] w-[18px]" aria-hidden="true" />,
      onClick: onOpenAccount,
    },
    {
      key: 'report',
      label: menuCopy.items.report.label,
      sublabel: menuCopy.items.report.sub,
      icon: <ShieldAlert className="h-[18px] w-[18px]" aria-hidden="true" />,
      onClick: onOpenReport,
    },
    {
      key: 'server',
      label: menuCopy.items.server.label,
      sublabel: menuCopy.items.server.sub,
      icon: <Activity className="h-[18px] w-[18px]" aria-hidden="true" />,
      onClick: onOpenServer,
    },
    {
      key: 'logs',
      label: menuCopy.items.logs.label,
      sublabel: menuCopy.items.logs.sub || CURRENT_EDITION_LABEL,
      icon: <History className="h-[18px] w-[18px]" aria-hidden="true" />,
      onClick: onOpenLogs,
    },
    {
      key: 'credits',
      label: menuCopy.items.credits.label,
      sublabel: menuCopy.items.credits.sub,
      icon: <Award className="h-[18px] w-[18px]" aria-hidden="true" />,
      onClick: onOpenCredits,
    },
    {
      key: 'admin',
      label: menuCopy.items.admin.label,
      sublabel: menuCopy.items.admin.sub,
      icon: <Lock className="h-[18px] w-[18px]" aria-hidden="true" />,
      onClick: onOpenAdmin,
    },
  ];

  const handleNavigate = (cb: () => void) => {
    releaseScrollLock('hamburger-menu');
    setOpen(false);
    cb();
  };

  const displayGuestName = guestProfile
    ? guestProfile.isDeveloper
      ? copy.common.developerLabel
      : formatPersonName(guestProfile.fullName, language)
    : null;

  const formattedPartners = formatPersonName(partnerNames, language, 'formal');
  const shortRoles: Record<string, string> = copy.roles.short;
  const postCount = guestProfile?.postCount ?? 0;

  const initials = formattedPartners
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');

  const drawerOverlay = (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.24 }}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex h-[100dvh] w-screen bg-[#1b0509]/60 backdrop-blur-[3px]"
        >
          <motion.aside
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={menuCopy.title}
            className="rk-drawer flex h-full w-full max-w-[21rem] flex-col justify-between overflow-hidden"
          >
            <div className="flex min-h-0 flex-1 flex-col">
              {/* Wine invitation-plate header */}
              <div className="rk-drawer-head shrink-0 px-5 pt-5 pb-5">
                <div className="pointer-events-none absolute -top-24 -right-16 h-56 w-56 rounded-full border border-[color:var(--rk-gold)]/20" />
                <div className="pointer-events-none absolute -top-10 -right-2 h-36 w-36 rounded-full border border-[color:var(--rk-gold)]/15" />
                <div className="relative flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="rk-monogram" aria-hidden="true">
                      {initials || 'RK'}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold tracking-[0.26em] text-[color:var(--rk-gold-bright)] uppercase">
                        {menuCopy.title}
                      </p>
                      <p className="mt-0.5 truncate font-serif text-[1.35rem] leading-tight font-medium text-[color:var(--rk-cream)]">
                        {formattedPartners}
                      </p>
                    </div>
                  </div>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    onClick={() => setOpen(false)}
                    aria-label={copy.common.closeMenu}
                    className="rk-icon-btn rk-icon-btn-on-dark relative"
                  >
                    <X className="h-[18px] w-[18px]" aria-hidden="true" />
                  </motion.button>
                </div>

                {/* Guest account card — renders inside wine band */}
                {guestToken && guestProfile && displayGuestName ? (
                  <button
                    type="button"
                    onClick={() => handleNavigate(onOpenAccount)}
                    title={menuCopy.tapToChangePfp}
                    className="relative mt-4 flex w-full items-center gap-3 rounded-2xl border border-[color:var(--rk-gold)]/35 bg-[#1c0508]/35 px-3 py-3 text-left transition-colors hover:border-[color:var(--rk-gold-bright)]/60 hover:bg-[#1c0508]/55"
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[color:var(--rk-gold)]/70 bg-[color:var(--rk-wine)] font-serif text-base font-semibold text-[color:var(--rk-gold-bright)]">
                      {guestProfile.avatarData ? (
                        <img
                          src={guestProfile.avatarData}
                          alt={displayGuestName}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        displayGuestName.charAt(0).toUpperCase()
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[color:var(--rk-cream)]">
                        {displayGuestName}
                      </p>
                      <p className="truncate text-[11px] text-[color:var(--rk-cream-soft)]">
                        {shortRoles[guestProfile.role] || copy.roles.short.normal} · {postCount}{' '}
                        {postCount === 1 ? 'post' : 'posts'} · {menuCopy.tapToChangePfp}
                      </p>
                    </div>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-[color:var(--rk-gold-bright)]"
                      aria-hidden="true"
                    />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleNavigate(onOpenAccount)}
                    className="relative mt-4 flex w-full items-center gap-3 rounded-2xl border border-dashed border-[color:var(--rk-gold)]/40 bg-[#1c0508]/25 px-3 py-3 text-left transition-colors hover:border-[color:var(--rk-gold-bright)]/65 hover:bg-[#1c0508]/45"
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[color:var(--rk-gold)]/45 bg-[#1c0508]/40 text-[color:var(--rk-gold-bright)]">
                      <Lock className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[color:var(--rk-cream)]">
                        {menuCopy.guestAccount}
                      </p>
                      <p className="truncate text-[11px] text-[color:var(--rk-cream-soft)]">
                        {menuCopy.loginFirstPfp}
                      </p>
                    </div>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-[color:var(--rk-gold-bright)]"
                      aria-hidden="true"
                    />
                  </button>
                )}
              </div>

              {/* Programme index */}
              <div className="flex items-center justify-between px-6 pt-4 pb-1.5">
                <span className="text-[10px] font-semibold tracking-[0.24em] text-[color:var(--rk-gold-ink)] uppercase">
                  Programme
                </span>
                <span className="text-[10px] tracking-[0.14em] text-[color:var(--rk-ink-soft)] uppercase">
                  {String(items.length).padStart(2, '0')} pages
                </span>
              </div>

              <nav
                className="flex-1 space-y-1 overflow-y-auto px-4 pb-4"
                aria-label="Primary drawer menu"
              >
                {items.map((item, idx) => {
                  const isActive = activeRoute === item.key;
                  return (
                    <motion.button
                      key={item.key}
                      type="button"
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{
                        duration: 0.26,
                        delay: 0.03 + idx * 0.022,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      onClick={() => handleNavigate(item.onClick)}
                      className="rk-drawer-item group min-h-[3.25rem]"
                      data-active={isActive ? 'true' : 'false'}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span className="w-5 shrink-0 font-mono text-[10px] font-medium tracking-wider opacity-55 tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="rk-drawer-icon">{item.icon}</span>
                        <span className="min-w-0">
                          <span className="block truncate text-[0.84rem] font-semibold">
                            {item.label}
                          </span>
                          <span
                            className={`rk-drawer-sub block truncate text-[11px] ${
                              item.key === 'logs'
                                ? 'font-semibold text-[color:var(--rk-gold-ink)]'
                                : 'text-[color:var(--rk-ink-soft)]'
                            }`}
                          >
                            {item.sublabel}
                          </span>
                        </span>
                      </span>

                      <ChevronRight
                        className="h-4 w-4 shrink-0 opacity-45 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:opacity-100"
                        aria-hidden="true"
                      />
                    </motion.button>
                  );
                })}
              </nav>
            </div>

            {/* Drawer footer — visual intensity slider + legal links */}
            <div className="shrink-0 border-t border-[color:var(--rk-line)] bg-[color:color-mix(in_srgb,var(--rk-card)_55%,var(--rk-paper))]">
              <div className="rk-visual-panel px-5 pt-3.5 pb-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.22em] text-[color:var(--rk-gold-ink)] uppercase">
                    <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    {visualsCopy.title}
                  </span>
                  <span className="rk-chip rk-chip-gold rk-chip-xs font-semibold tracking-[0.14em] uppercase">
                    {visualsCopy.levels[visualLevel.id].label}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-[color:var(--rk-ink-soft)]">
                  {visualsCopy.levels[visualLevel.id].detail}
                </p>

                <div
                  className="rk-visual-range-wrap mt-2.5"
                  style={{ ['--rk-range-progress' as string]: visualProgress }}
                >
                  <div className="rk-visual-track" aria-hidden="true">
                    <span className="rk-visual-fill" />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={VISUAL_INTENSITY_LEVELS.length - 1}
                    step={1}
                    value={visualIndex}
                    onChange={(e) =>
                      onChangeVisualIntensity(visualIntensityFromIndex(Number(e.target.value)))
                    }
                    aria-label={visualsCopy.ariaLabel}
                    aria-valuetext={visualsCopy.levels[visualLevel.id].label}
                    className="rk-visual-range"
                  />
                </div>

                <div className="mt-1 flex items-center justify-between gap-1">
                  {VISUAL_INTENSITY_LEVELS.map((level) => {
                    const active = level.id === visualIntensity;
                    return (
                      <button
                        key={level.id}
                        type="button"
                        onClick={() => onChangeVisualIntensity(level.id)}
                        aria-pressed={active}
                        className="rk-visual-stop"
                        data-active={active ? 'true' : 'false'}
                      >
                        {visualsCopy.levels[level.id].label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-[color:var(--rk-line)] px-6 py-3 text-[11px] text-[color:var(--rk-ink-soft)]">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleNavigate(onOpenTerms)}
                    className="rk-link text-[11px] font-medium"
                  >
                    Terms
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => handleNavigate(onOpenPrivacy)}
                    className="rk-link text-[11px] font-medium"
                  >
                    Privacy
                  </button>
                </div>
                <span className="font-mono text-[10px] font-semibold tracking-[0.1em] text-[color:var(--rk-gold-ink)]">
                  {CURRENT_EDITION_LABEL}
                </span>
              </div>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={open ? copy.common.closeMenu : copy.common.openMenu}
        aria-expanded={open}
        className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors ${
          inverted
            ? 'border-[color:rgba(255,247,236,0.28)] bg-[color:rgba(255,247,236,0.06)] text-[color:var(--rk-cream)] hover:border-[color:var(--rk-gold-bright)] hover:bg-[color:rgba(255,247,236,0.14)]'
            : 'border-[color:var(--rk-line-strong)] bg-transparent text-[color:var(--rk-ink)] hover:border-[color:var(--rk-wine)] hover:bg-[color:var(--rk-card)]'
        }`}
      >
        <div className="flex w-4 flex-col items-center justify-center gap-1">
          <motion.span
            animate={open ? { rotate: 45, y: 5 } : { rotate: 0, y: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="block h-[1.5px] w-4 rounded-full bg-current"
          />
          <motion.span
            animate={open ? { opacity: 0, scaleX: 0 } : { opacity: 1, scaleX: 1 }}
            transition={{ duration: 0.16 }}
            className="block h-[1.5px] w-4 rounded-full bg-current"
          />
          <motion.span
            animate={open ? { rotate: -45, y: -5 } : { rotate: 0, y: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="block h-[1.5px] w-4 rounded-full bg-current"
          />
        </div>
      </button>

      {typeof document !== 'undefined' ? createPortal(drawerOverlay, document.body) : drawerOverlay}
    </>
  );
}
