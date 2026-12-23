import { motion } from 'motion/react';

interface BurstParticle {
  id: number;
  x: number;
  y: number;
  rotate: number;
  scale: number;
  color: string;
  delay: number;
}

const BURST_PARTICLES: BurstParticle[] = Array.from({ length: 28 }, (_, i) => {
  const angle = (i / 28) * Math.PI * 2;
  const distance = 90 + (i % 5) * 42;
  return {
    id: i,
    x: Math.cos(angle) * distance,
    y: Math.sin(angle) * distance - 30,
    rotate: (i * 57) % 360,
    scale: 0.75 + (i % 3) * 0.25,
    color:
      i % 4 === 0
        ? '#b06d63'
        : i % 4 === 1
          ? '#d6a79c'
          : i % 4 === 2
            ? '#e3c79e'
            : '#f3ddd7',
    delay: (i % 4) * 0.04,
  };
});

export function CelebrationBurst() {
  return (
    <div
      className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
      aria-hidden="true"
    >
      {BURST_PARTICLES.map((p) => (
        <motion.span
          key={p.id}
          initial={{ opacity: 0.95, x: 0, y: 0, scale: 0.3, rotate: 0 }}
          animate={{
            opacity: [0.95, 1, 0],
            x: p.x,
            y: p.y + 60,
            scale: p.scale,
            rotate: p.rotate,
          }}
          transition={{
            duration: 2.2,
            delay: p.delay * 1.4,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="absolute block h-3 w-2.5 rounded-full"
          style={{
            backgroundColor: p.color,
            borderRadius: '60% 40% 60% 40% / 70% 70% 30% 30%',
          }}
        />
      ))}
    </div>
  );
}
