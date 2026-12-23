import { motion, useReducedMotion } from 'motion/react';
import { Crown, Gem, Heart, Sparkles } from 'lucide-react';
import { DRESS_CODE_SWATCHES } from '../lib/default-settings';
import { getUiCopy, type AppLanguage } from '../lib/i18n';

interface ColorSliderLoaderProps {
  language?: AppLanguage;
  label?: string;
  stepLabel?: string;
  progress?: number;
  partnerNames?: string;
  variant?: 'overlay' | 'inline';
  closing?: boolean;
}

const EASE_EXPONENTIAL: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function ColorSliderLoader({
  language = 'en',
  label,
  stepLabel,
  progress,
  variant = 'inline',
  closing = false,
}: ColorSliderLoaderProps) {
  const prefersReducedMotion = useReducedMotion();
  const loaderCopy = getUiCopy(language).loader;

  const clampedProgress =
    typeof progress === 'number' ? Math.max(0, Math.min(100, Math.round(progress))) : null;

  const displayLabel = closing ? loaderCopy.opening : label ?? loaderCopy.preparing;

  const emblemCore = (
    <div className="relative flex flex-col items-center justify-center text-center">
      {/* Concentric Orbital Icon Emblem (Icon-Only, No Names) */}
      <motion.div
        animate={
          closing
            ? { scale: prefersReducedMotion ? 1 : 1.12, opacity: 0 }
            : { scale: 1, opacity: 1 }
        }
        transition={{ duration: closing ? 0.42 : 0.45, ease: EASE_EXPONENTIAL }}
        className="relative flex h-36 w-36 items-center justify-center"
      >
        {/* Expanding Champagne Light Ring on Reveal/Close */}
        {closing && !prefersReducedMotion && (
          <motion.span
            initial={{ scale: 0.72, opacity: 0.75 }}
            animate={{ scale: 2.15, opacity: 0 }}
            transition={{ duration: 0.7, ease: EASE_EXPONENTIAL }}
            className="pointer-events-none absolute inset-3 rounded-full border-2 border-[#C49243]"
          />
        )}

        {/* Outer Rotating Architectural Halo */}
        <motion.div
          animate={
            prefersReducedMotion
              ? undefined
              : { rotate: closing ? 90 : 360 }
          }
          transition={
            closing
              ? { duration: 0.55, ease: EASE_EXPONENTIAL }
              : { duration: 16, repeat: Infinity, ease: 'linear' }
          }
          className="absolute inset-0 flex items-center justify-center"
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 144 144"
            className="h-full w-full text-[#C49243]/60 dark:text-[#E5C28E]/55"
          >
            <circle
              cx="72"
              cy="72"
              r="66"
              fill="none"
              stroke="currentColor"
              strokeWidth="1"
              strokeDasharray="4 6"
            />
            <polygon
              points="72,10 134,72 72,134 10,72"
              fill="none"
              stroke="currentColor"
              strokeWidth="0.9"
              strokeOpacity="0.45"
            />
          </svg>
        </motion.div>

        {/* Orbiting Cardinal Icons Ring */}
        <motion.div
          animate={
            prefersReducedMotion
              ? undefined
              : { rotate: closing ? -60 : -360 }
          }
          transition={
            closing
              ? { duration: 0.55, ease: EASE_EXPONENTIAL }
              : { duration: 22, repeat: Infinity, ease: 'linear' }
          }
          className="pointer-events-none absolute inset-2"
          aria-hidden="true"
        >
          <span className="absolute top-0 left-1/2 -translate-x-1/2 rounded-full border border-[#E5C28E]/70 bg-white p-1 text-[#6B0F1A] shadow-xs dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#F3B6BE]">
            <Sparkles className="h-3 w-3" />
          </span>
          <span className="absolute bottom-0 left-1/2 -translate-x-1/2 rounded-full border border-[#E5C28E]/70 bg-white p-1 text-[#C49243] shadow-xs dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#E5C28E]">
            <Crown className="h-3 w-3" />
          </span>
          <span className="absolute top-1/2 left-0 -translate-y-1/2 rounded-full border border-[#E5C28E]/70 bg-white p-1 text-[#6B0F1A] shadow-xs dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#F3B6BE]">
            <Gem className="h-3 w-3" />
          </span>
          <span className="absolute top-1/2 right-0 -translate-y-1/2 rounded-full border border-[#E5C28E]/70 bg-white p-1 text-[#C49243] shadow-xs dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#E5C28E]">
            <Sparkles className="h-3 w-3" />
          </span>
        </motion.div>

        {/* Center Diamond Emblem */}
        <motion.div
          animate={
            prefersReducedMotion || closing
              ? undefined
              : { scale: [1, 1.05, 1] }
          }
          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
          className="relative flex h-16 w-16 rotate-45 items-center justify-center rounded-2xl border border-[#C49243]/80 bg-[#FFFFFF] shadow-lg dark:border-[#E5C28E]/55 dark:bg-[#1C0D11]"
        >
          <div className="-rotate-45 flex items-center justify-center text-[#6B0F1A] dark:text-[#F3B6BE]">
            <Heart className="h-6 w-6 fill-[#6B0F1A]/15 dark:fill-[#F3B6BE]/20" strokeWidth={1.9} />
          </div>
        </motion.div>
      </motion.div>

      {/* Palette Ribbon + Liquid Progress Track */}
      <motion.div
        animate={
          closing
            ? { y: prefersReducedMotion ? 0 : -10, opacity: 0 }
            : { y: 0, opacity: 1 }
        }
        transition={{ duration: closing ? 0.3 : 0.35, ease: EASE_EXPONENTIAL }}
        className="mt-5 flex w-full max-w-xs flex-col items-center"
      >
        <div className="relative h-2 w-56 overflow-hidden rounded-full border border-[#E5C28E] bg-[#FCE7E5] dark:border-[#47242A] dark:bg-[#261116]">
          <div className="grid h-full w-full grid-cols-5">
            {DRESS_CODE_SWATCHES.map((swatch, idx) => (
              <motion.div
                key={swatch.id}
                style={{ backgroundColor: swatch.hex }}
                animate={
                  closing
                    ? { opacity: 1 }
                    : { opacity: [0.55, 1, 0.55] }
                }
                transition={{
                  duration: 1.35,
                  repeat: closing ? 0 : Infinity,
                  delay: idx * 0.12,
                }}
                className="h-full w-full"
              />
            ))}
          </div>
          {!prefersReducedMotion && (
            <motion.div
              aria-hidden="true"
              animate={{ x: ['-45%', '145%'] }}
              transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/80 to-transparent"
            />
          )}
        </div>

        {clampedProgress !== null && (
          <div className="mt-4 w-64 space-y-1.5">
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={clampedProgress}
              aria-label={displayLabel}
              className="relative h-2 w-full overflow-hidden rounded-full border border-[#E9C9C6] bg-[#FCE7E5] dark:border-[#47242A] dark:bg-[#261116]"
            >
              <motion.div
                initial={false}
                animate={{ width: `${clampedProgress}%` }}
                transition={{ duration: 0.25, ease: EASE_EXPONENTIAL }}
                className="h-full rounded-full bg-gradient-to-r from-[#6B0F1A] via-[#A12334] to-[#C49243] dark:from-[#F3B6BE] dark:via-[#D47A84] dark:to-[#C49243]"
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#6D3840] dark:text-[#D6B8BC]">
              <span className="truncate">{stepLabel || displayLabel}</span>
              <span className="font-mono font-semibold tabular-nums text-[#6B0F1A] dark:text-[#C49243] shrink-0">
                {clampedProgress}%
              </span>
            </div>
          </div>
        )}

        <p className="mt-3 text-[11px] font-semibold tracking-[0.22em] uppercase text-[#6B0F1A] dark:text-[#F3B6BE]">
          {displayLabel}
        </p>
      </motion.div>
    </div>
  );

  if (variant === 'overlay') {
    return (
      <motion.div
        initial={{ opacity: 1 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.24 }}
        aria-live="polite"
        aria-busy={!closing}
        className={`fixed inset-0 z-50 flex items-center justify-center overflow-hidden ${
          closing ? 'pointer-events-none' : 'pointer-events-auto'
        }`}
      >
        {/* Redesigned Architectural Upper & Lower Gate Shutters with Champagne Gold Seam */}
        <motion.div
          aria-hidden="true"
          initial={{ y: '0%' }}
          animate={{ y: closing ? '-102%' : '0%' }}
          transition={{
            duration: prefersReducedMotion ? 0.25 : 0.86,
            delay: closing ? 0.14 : 0,
            ease: EASE_EXPONENTIAL,
          }}
          className="absolute inset-x-0 top-0 h-1/2 border-b border-[#C49243]/65 bg-[#FFFFFF] dark:border-[#C49243]/40 dark:bg-[#110709]"
        />
        <motion.div
          aria-hidden="true"
          initial={{ y: '0%' }}
          animate={{ y: closing ? '102%' : '0%' }}
          transition={{
            duration: prefersReducedMotion ? 0.25 : 0.86,
            delay: closing ? 0.14 : 0,
            ease: EASE_EXPONENTIAL,
          }}
          className="absolute inset-x-0 bottom-0 h-1/2 border-t border-[#C49243]/65 bg-[#FFFFFF] dark:border-[#C49243]/40 dark:bg-[#110709]"
        />

        {/* Center Golden Horizon Flash Seam During Reveal */}
        <motion.div
          aria-hidden="true"
          initial={{ scaleX: 0, opacity: 0 }}
          animate={
            closing && !prefersReducedMotion
              ? { scaleX: [0, 1, 1.2], opacity: [0, 0.9, 0] }
              : { scaleX: 0.15, opacity: 0.25 }
          }
          transition={{ duration: closing ? 0.72 : 0.4, ease: EASE_EXPONENTIAL }}
          className="pointer-events-none absolute top-1/2 right-0 left-0 h-[1.5px] -translate-y-1/2 bg-gradient-to-r from-transparent via-[#C49243] to-transparent"
        />

        {/* Center Emblem */}
        <div className="relative z-10 px-6">{emblemCore}</div>
      </motion.div>
    );
  }

  return <div className="w-full py-6">{emblemCore}</div>;
}
