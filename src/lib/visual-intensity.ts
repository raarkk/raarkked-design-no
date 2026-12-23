export type VisualIntensity = 'lowest' | 'medium' | 'full';

export interface VisualIntensityLevel {
  id: VisualIntensity;
  label: string;
  detail: string;
}

/** Ordered from calmest to richest — index 0 is the left end of the slider. */
export const VISUAL_INTENSITY_LEVELS: readonly VisualIntensityLevel[] = [
  {
    id: 'lowest',
    label: 'Lowest',
    detail: 'Quiet pages — still, clean, and free of ambient effects.',
  },
  {
    id: 'medium',
    label: 'Medium',
    detail: 'Gentle movement with a lighter touch of atmosphere.',
  },
  {
    id: 'full',
    label: 'Full',
    detail: 'The complete editorial experience — petals, shimmer, and motion.',
  },
] as const;

export const VISUAL_INTENSITY_STORAGE_KEY = 'wedding_visual_intensity';
export const DEFAULT_VISUAL_INTENSITY: VisualIntensity = 'full';

export function isVisualIntensity(value: unknown): value is VisualIntensity {
  return value === 'lowest' || value === 'medium' || value === 'full';
}

export function readStoredVisualIntensity(): VisualIntensity {
  try {
    const saved = window.localStorage.getItem(VISUAL_INTENSITY_STORAGE_KEY);
    if (isVisualIntensity(saved)) return saved;
  } catch {
    // Storage may be unavailable (private mode / embedded webviews).
  }
  return DEFAULT_VISUAL_INTENSITY;
}

export function visualIntensityIndex(level: VisualIntensity): number {
  const idx = VISUAL_INTENSITY_LEVELS.findIndex((item) => item.id === level);
  return idx < 0 ? VISUAL_INTENSITY_LEVELS.length - 1 : idx;
}

export function visualIntensityFromIndex(index: number): VisualIntensity {
  const clamped = Math.max(0, Math.min(VISUAL_INTENSITY_LEVELS.length - 1, Math.round(index)));
  return VISUAL_INTENSITY_LEVELS[clamped]?.id ?? DEFAULT_VISUAL_INTENSITY;
}
