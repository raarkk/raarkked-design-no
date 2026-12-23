import type { CSSProperties } from 'react';
import { useGuestSession } from '../lib/guest-session-context';

interface ForegroundAtmosphereProps {
  petalColor?: string;
  isDark?: boolean;
}

type MoteKind = 'orb' | 'petal' | 'glint';
type MotionKind = 'rise' | 'float';

interface AmbientMote {
  id: number;
  kind: MoteKind;
  motion: MotionKind;
  left: string;
  top?: string;
  width: number;
  height: number;
  duration: string;
  delay: string;
  sway: string;
  opacity: number;
  shade: 'gold' | 'rose' | 'petal';
}

// Sparse, slow-drifting golden motes and rose petals. These sit BEHIND the
// content layer (z-1) so the editorial typography always stays crisp.
const AMBIENT_MOTES: AmbientMote[] = Array.from({ length: 16 }, (_, idx) => {
  const motion: MotionKind = idx % 5 === 0 ? 'float' : 'rise';
  const kind: MoteKind =
    idx % 4 === 0 ? 'petal' : idx % 3 === 0 ? 'glint' : 'orb';
  const edgeOffset = idx % 2 === 0 ? 2 + ((idx * 4.3) % 22) : 74 + ((idx * 3.1) % 22);
  const spread = 4 + ((idx * 11.7) % 90);

  return {
    id: idx,
    kind,
    motion,
    left: motion === 'float' ? `${edgeOffset}%` : `${spread}%`,
    top: motion === 'float' ? `${12 + ((idx * 19) % 74)}%` : undefined,
    width: kind === 'petal' ? 11 + (idx % 3) * 4 : kind === 'glint' ? 5 + (idx % 2) * 2 : 8 + (idx % 3) * 5,
    height: kind === 'petal' ? 7 + (idx % 3) * 3 : kind === 'glint' ? 5 + (idx % 2) * 2 : 8 + (idx % 3) * 5,
    duration:
      motion === 'float' ? `${9 + (idx % 4) * 2.5}s` : `${18 + (idx % 5) * 3.5}s`,
    delay: `${-((idx * 2.3) % 18)}s`,
    sway: `${(idx % 2 === 0 ? 1 : -1) * (16 + (idx % 4) * 12)}px`,
    opacity: kind === 'petal' ? 0.4 : 0.5 + (idx % 3) * 0.08,
    shade: idx % 3 === 0 ? 'gold' : idx % 3 === 1 ? 'rose' : 'petal',
  };
});

export function ForegroundAtmosphere({
  petalColor = '#E5B0B4',
  isDark = false,
}: ForegroundAtmosphereProps) {
  const { visualIntensity } = useGuestSession();

  // Visuals slider: Lowest removes the atmosphere entirely, Medium keeps a
  // sparse handful of motes and softer washes, Full shows the whole scene.
  if (visualIntensity === 'lowest') {
    return null;
  }

  const isFull = visualIntensity === 'full';
  const activeMotes = isFull ? AMBIENT_MOTES : AMBIENT_MOTES.filter((_, idx) => idx % 2 === 1).slice(0, 7);
  const washOpacity = isFull ? 1 : 0.55;

  const shadeColor = (shade: AmbientMote['shade']) => {
    if (shade === 'gold') return isDark ? '#E3BF84' : '#C49A5C';
    if (shade === 'rose') return isDark ? '#E9B6BD' : '#B4576A';
    return petalColor;
  };

  return (
    <div
      className="rk-ambient pointer-events-none fixed inset-0 z-[1] overflow-hidden"
      aria-hidden="true"
      data-visual-level={visualIntensity}
    >
      {/* Soft corner light washes */}
      <div
        className="absolute -top-40 -left-28 h-[30rem] w-[30rem] rounded-full blur-3xl"
        style={{
          opacity: washOpacity,
          background: isDark
            ? 'radial-gradient(circle, rgba(215, 178, 116, 0.10) 0%, transparent 70%)'
            : 'radial-gradient(circle, rgba(196, 154, 92, 0.18) 0%, transparent 70%)',
        }}
      />
      <div
        className="absolute -right-28 -bottom-40 h-[30rem] w-[30rem] rounded-full blur-3xl"
        style={{
          opacity: washOpacity,
          background: isDark
            ? 'radial-gradient(circle, rgba(233, 182, 189, 0.08) 0%, transparent 70%)'
            : 'radial-gradient(circle, rgba(124, 22, 39, 0.10) 0%, transparent 70%)',
        }}
      />

      {activeMotes.map((mote) => {
        const color = shadeColor(mote.shade);
        const style: CSSProperties & Record<string, string | number> = {
          left: mote.left,
          width: `${mote.width}px`,
          height: `${mote.height}px`,
          backgroundColor: color,
          borderRadius: mote.kind === 'petal' ? '80% 20% 70% 30% / 60% 60% 40% 40%' : '999px',
          filter: mote.kind === 'orb' ? 'blur(0.6px)' : 'none',
          boxShadow: mote.kind === 'glint' ? `0 0 10px ${color}` : 'none',
          color,
          '--ambient-duration': mote.duration,
          '--ambient-delay': mote.delay,
          '--ambient-sway': mote.sway,
          '--ambient-opacity': isDark ? mote.opacity * 0.72 : mote.opacity * 0.78,
        };

        if (mote.motion === 'rise') {
          style.bottom = '-2.5rem';
        } else if (mote.top) {
          style.top = mote.top;
        }

        return (
          <span
            key={mote.id}
            style={style}
            className={`absolute block select-none ${
              mote.motion === 'float' ? 'animate-icon-float' : 'animate-ember-rise'
            }`}
          />
        );
      })}
    </div>
  );
}
