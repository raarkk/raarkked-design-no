import { ArrowLeft } from 'lucide-react';
import { motion } from 'motion/react';

interface JustMonikaPageProps {
  onReturnHome: () => void;
}

export function JustMonikaPage({ onReturnHome }: JustMonikaPageProps) {
  return (
    <div className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-[#000000] px-6 py-12 text-white select-none">
      {/* Return action tucked cleanly in the upper-left */}
      <button
        type="button"
        onClick={onReturnHome}
        className="fixed top-5 left-5 z-20 inline-flex h-9 items-center gap-2 rounded-lg border border-[#FF1E2D]/35 bg-black/80 px-3.5 text-xs font-medium tracking-wider text-white/80 transition-colors hover:border-[#FF1E2D]/70 hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5 text-[#FF1E2D]" />
        <span>Return</span>
      </button>

      {/* Subtle centered crimson ambient aura behind the diamond */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-80 w-80 rounded-full bg-[#FF1E2D]/20 blur-[95px]"
      />

      <div className="relative z-10 flex flex-col items-center text-center">
        {/* Glowing & Spinning Red Diamond */}
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 8, repeat: Infinity, ease: 'linear' }}
          className="relative flex h-44 w-44 items-center justify-center sm:h-52 sm:w-52"
          style={{
            filter:
              'drop-shadow(0 0 18px rgba(255, 30, 45, 0.9)) drop-shadow(0 0 44px rgba(255, 30, 45, 0.6))',
          }}
        >
          <svg
            viewBox="0 0 160 160"
            className="h-full w-full"
            aria-label="Glowing spinning red diamond"
          >
            <defs>
              <linearGradient id="justMonikaDiamondCore" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FF7A85" />
                <stop offset="45%" stopColor="#FF1E2D" />
                <stop offset="100%" stopColor="#7A000B" />
              </linearGradient>
              <linearGradient id="justMonikaDiamondFacet" x1="100%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#FFB3B8" stopOpacity="0.65" />
                <stop offset="55%" stopColor="#FF1E2D" stopOpacity="0.25" />
                <stop offset="100%" stopColor="#3B0005" stopOpacity="0.85" />
              </linearGradient>
            </defs>
            <polygon
              points="80,8 148,80 80,152 12,80"
              fill="url(#justMonikaDiamondCore)"
              stroke="#FF5C67"
              strokeWidth="2.5"
            />
            <polygon
              points="80,8 148,80 80,80"
              fill="url(#justMonikaDiamondFacet)"
            />
            <polygon
              points="80,24 132,80 80,136 28,80"
              fill="none"
              stroke="#FFE3E6"
              strokeOpacity="0.45"
              strokeWidth="1.2"
            />
            <line
              x1="80"
              y1="8"
              x2="80"
              y2="152"
              stroke="#FF9AA2"
              strokeOpacity="0.35"
              strokeWidth="1"
            />
            <line
              x1="12"
              y1="80"
              x2="148"
              y2="80"
              stroke="#FF9AA2"
              strokeOpacity="0.35"
              strokeWidth="1"
            />
          </svg>
        </motion.div>

        <div className="mt-10">
          <h1
            className="font-mono text-2xl font-bold tracking-[0.18em] text-white sm:text-3xl"
            style={{ textShadow: '0 0 18px rgba(255, 30, 45, 0.55)' }}
          >
            Just.Monika
          </h1>
        </div>
      </div>
    </div>
  );
}
