import { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Sparkles, X } from 'lucide-react';
import { CURRENT_APP_VERSION, CURRENT_EDITION_LABEL, UPDATE_LOGS } from '../data/updateLogs';
import { acquireScrollLock, releaseScrollLock } from '../lib/scroll-lock';

interface AppUpdatePopupModalProps {
  open: boolean;
  onDismiss: () => void;
}

export function AppUpdatePopupModal({ open, onDismiss }: AppUpdatePopupModalProps) {
  const latestLog = UPDATE_LOGS[0];

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    acquireScrollLock('app-update-popup');
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      releaseScrollLock('app-update-popup');
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onDismiss]);

  if (!latestLog) return null;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          onClick={onDismiss}
          role="dialog"
          aria-modal="true"
          aria-labelledby="app-update-popup-title"
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#2A080C]/55 px-4 py-6 backdrop-blur-xs dark:bg-black/75"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="my-auto w-full max-w-lg overflow-hidden rounded-2xl border border-[#C49243]/55 bg-[#FFFFFF] shadow-2xl dark:border-[#C49243]/40 dark:bg-[#1C0D11]"
          >
            <div className="h-1 w-full bg-gradient-to-r from-[#6B0F1A] via-[#C49243] to-[#6B0F1A]" />

            <div className="p-6 sm:p-7">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.18em] uppercase text-[#8A6110] dark:text-[#E5B84B]">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>New App Update · v{CURRENT_APP_VERSION}</span>
                  </div>
                  <h2
                    id="app-update-popup-title"
                    className="mt-1.5 font-serif text-2xl font-semibold tracking-tight text-[#2A080C] sm:text-3xl dark:text-[#FAF2F2]"
                  >
                    {CURRENT_EDITION_LABEL}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onDismiss}
                  aria-label="Close update notice"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5C28E]/60 bg-white text-[#6D3840] transition-colors hover:bg-[#FCE7E5] dark:border-[#47242A] dark:bg-[#160A0D] dark:text-[#D6B8BC] dark:hover:bg-[#261116]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mt-2 text-sm font-medium text-[#6B0F1A] dark:text-[#F3B6BE]">
                {latestLog.title}
              </p>

              <p className="mt-2.5 text-xs leading-relaxed text-[#6D3840] sm:text-sm dark:text-[#CBB0B4]">
                {latestLog.summary}
              </p>

              <div className="mt-4 max-h-56 space-y-2 overflow-y-auto rounded-xl border border-[#E5C28E]/55 bg-[#FFF5F5] p-4 dark:border-[#3B1E23] dark:bg-[#110709]">
                <p className="text-[11px] font-semibold tracking-wider uppercase text-[#6B0F1A] dark:text-[#C49243]">
                  What&apos;s New in v{CURRENT_APP_VERSION}
                </p>
                <ul className="space-y-2 text-xs leading-relaxed text-[#2A080C] dark:text-[#FAF2F2]">
                  {latestLog.changes.map((change, idx) => (
                    <li key={idx} className="flex items-baseline gap-2">
                      <span
                        aria-hidden="true"
                        className="font-mono text-[11px] font-bold text-[#C49243] shrink-0"
                      >
                        —
                      </span>
                      <span>{change}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <span className="text-[11px] text-[#6D3840] dark:text-[#CBB0B4]">
                  View full history anytime via the Hamburger Menu.
                </span>
                <button
                  type="button"
                  onClick={onDismiss}
                  className="inline-flex h-10 items-center justify-center rounded-lg bg-[#6B0F1A] px-5 text-xs font-semibold text-white transition-opacity hover:opacity-90 dark:bg-[#D47A84] dark:text-[#110709] whitespace-nowrap shrink-0"
                >
                  Got It
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
