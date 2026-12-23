import type { CSSProperties } from 'react';
import type { DesignPreset, WeddingSettingsDTO } from '../types/wedding';

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function parseHexColor(hex: string | null | undefined, fallback: string): RgbColor {
  const clean = (hex || '').trim().replace(/^#/, '');
  let normalized = clean;
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    normalized = clean
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    const fb = fallback.replace(/^#/, '');
    return {
      r: parseInt(fb.slice(0, 2), 16),
      g: parseInt(fb.slice(2, 4), 16),
      b: parseInt(fb.slice(4, 6), 16),
    };
  }
  return {
    r: parseInt(normalized.slice(0, 2), 16),
    g: parseInt(normalized.slice(2, 4), 16),
    b: parseInt(normalized.slice(4, 6), 16),
  };
}

function toHex(rgb: RgbColor): string {
  return `#${[rgb.r, rgb.g, rgb.b]
    .map((v) => clampByte(v).toString(16).padStart(2, '0'))
    .join('')}`;
}

function toRgba(rgb: RgbColor, alpha: number): string {
  return `rgba(${clampByte(rgb.r)}, ${clampByte(rgb.g)}, ${clampByte(rgb.b)}, ${alpha})`;
}

function mixRgb(a: RgbColor, b: RgbColor, weightA: number): RgbColor {
  const w = Math.max(0, Math.min(1, weightA));
  return {
    r: a.r * w + b.r * (1 - w),
    g: a.g * w + b.g * (1 - w),
    b: a.b * w + b.b * (1 - w),
  };
}

function relativeLuminance(rgb: RgbColor): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

function ensureDarkAccent(accent: RgbColor): RgbColor {
  const lum = relativeLuminance(accent);
  if (lum >= 0.12) return accent;
  return mixRgb(accent, { r: 235, g: 210, b: 216 }, 0.7);
}

function ensureDarkAccentInk(accent: RgbColor): RgbColor {
  const lum = relativeLuminance(accent);
  if (lum >= 0.48) return accent;
  return mixRgb(accent, { r: 248, g: 232, b: 236 }, 0.32);
}

export function buildAdaptiveThemeVars(
  settings: Pick<
    WeddingSettingsDTO,
    'backgroundColor' | 'cardColor' | 'accentColor' | 'textColor' | 'petalColor'
  >,
  isDark: boolean,
  designPreset: DesignPreset
): CSSProperties {
  const bgRaw = parseHexColor(settings.backgroundColor, '#F4E9DB');
  const cardRaw = parseHexColor(settings.cardColor, '#EDD8CA');
  const accentRaw = parseHexColor(settings.accentColor, '#6B0F1A');
  const textRaw = parseHexColor(settings.textColor, '#26110E');
  const petalRaw = parseHexColor(settings.petalColor, '#E5B0B4');

  if (designPreset === 'neon') {
    if (isDark) {
      return {
        '--portal-bg': '#070b18',
        '--portal-surface': '#0e1630',
        '--portal-card': '#101936',
        '--portal-card-alt': '#141f42',
        '--portal-accent': '#06b6d4',
        '--portal-accent-ink': '#67e8f9',
        '--portal-accent-contrast': '#04121f',
        '--portal-text': '#ecfeff',
        '--portal-muted': '#94a3b8',
        '--portal-border': 'rgba(34, 211, 238, 0.28)',
        '--portal-header-bg': 'rgba(7, 11, 24, 0.94)',
        '--portal-input-bg': '#080e20',
        '--portal-gold': '#22d3ee',
      } as CSSProperties;
    }
    return {
      '--portal-bg': '#ecfeff',
      '--portal-surface': '#f5fdff',
      '--portal-card': '#ffffff',
      '--portal-card-alt': '#cffafe',
      '--portal-accent': '#0891b2',
      '--portal-accent-ink': '#0e7490',
      '--portal-accent-contrast': '#ffffff',
      '--portal-text': '#0f172a',
      '--portal-muted': '#475569',
      '--portal-border': 'rgba(8, 145, 178, 0.25)',
      '--portal-header-bg': 'rgba(236, 254, 255, 0.94)',
      '--portal-input-bg': '#ffffff',
      '--portal-gold': '#0891b2',
    } as CSSProperties;
  }

  if (designPreset === 'cinematic') {
    if (isDark) {
      return {
        '--portal-bg': '#090807',
        '--portal-surface': '#14110d',
        '--portal-card': '#17140f',
        '--portal-card-alt': '#1f1a12',
        '--portal-accent': '#b8861b',
        '--portal-accent-ink': '#e5b84b',
        '--portal-accent-contrast': '#ffffff',
        '--portal-text': '#f8f2e4',
        '--portal-muted': '#c4b69a',
        '--portal-border': 'rgba(229, 184, 75, 0.28)',
        '--portal-header-bg': 'rgba(9, 8, 7, 0.94)',
        '--portal-input-bg': '#100d0a',
        '--portal-gold': '#e5b84b',
      } as CSSProperties;
    }
    return {
      '--portal-bg': '#f6f1e6',
      '--portal-surface': '#fbf7ee',
      '--portal-card': '#ffffff',
      '--portal-card-alt': '#efe5cf',
      '--portal-accent': '#9a6b13',
      '--portal-accent-ink': '#8a5d0d',
      '--portal-accent-contrast': '#ffffff',
      '--portal-text': '#1c1810',
      '--portal-muted': '#5b5241',
      '--portal-border': 'rgba(154, 107, 19, 0.24)',
      '--portal-header-bg': 'rgba(246, 241, 230, 0.94)',
      '--portal-input-bg': '#ffffff',
      '--portal-gold': '#9a6b13',
    } as CSSProperties;
  }

  if (designPreset === 'plain') {
    if (isDark) {
      return {
        '--portal-bg': '#0f172a',
        '--portal-surface': '#162033',
        '--portal-card': '#1e293b',
        '--portal-card-alt': '#263449',
        '--portal-accent': '#475569',
        '--portal-accent-ink': '#cbd5e1',
        '--portal-accent-contrast': '#ffffff',
        '--portal-text': '#f8fafc',
        '--portal-muted': '#94a3b8',
        '--portal-border': '#334155',
        '--portal-header-bg': 'rgba(15, 23, 42, 0.94)',
        '--portal-input-bg': '#0f172a',
        '--portal-gold': '#94a3b8',
      } as CSSProperties;
    }
    return {
      '--portal-bg': '#f8fafc',
      '--portal-surface': '#f1f5f9',
      '--portal-card': '#ffffff',
      '--portal-card-alt': '#e2e8f0',
      '--portal-accent': '#1e293b',
      '--portal-accent-ink': '#1e293b',
      '--portal-accent-contrast': '#ffffff',
      '--portal-text': '#0f172a',
      '--portal-muted': '#475569',
      '--portal-border': '#cbd5e1',
      '--portal-header-bg': 'rgba(248, 250, 252, 0.94)',
      '--portal-input-bg': '#ffffff',
      '--portal-gold': '#64748b',
    } as CSSProperties;
  }

  if (designPreset === 'rose') {
    if (isDark) {
      return {
        '--portal-bg': '#1f0b14',
        '--portal-surface': '#2a101b',
        '--portal-card': '#2e121e',
        '--portal-card-alt': '#3c1828',
        '--portal-accent': '#be185d',
        '--portal-accent-ink': '#f9a8d4',
        '--portal-accent-contrast': '#ffffff',
        '--portal-text': '#fff1f5',
        '--portal-muted': '#e5b8ca',
        '--portal-border': 'rgba(244, 114, 182, 0.28)',
        '--portal-header-bg': 'rgba(31, 11, 20, 0.94)',
        '--portal-input-bg': '#190810',
        '--portal-gold': '#f9a8d4',
      } as CSSProperties;
    }
    return {
      '--portal-bg': '#fff5f7',
      '--portal-surface': '#fff0f3',
      '--portal-card': '#ffffff',
      '--portal-card-alt': '#fce7f3',
      '--portal-accent': '#be185d',
      '--portal-accent-ink': '#9d174d',
      '--portal-accent-contrast': '#ffffff',
      '--portal-text': '#3b0d1f',
      '--portal-muted': '#7b3e56',
      '--portal-border': '#f5c2d7',
      '--portal-header-bg': 'rgba(255, 245, 247, 0.94)',
      '--portal-input-bg': '#ffffff',
      '--portal-gold': '#be185d',
    } as CSSProperties;
  }

  if (designPreset === 'midnight') {
    if (isDark) {
      return {
        '--portal-bg': '#0c1222',
        '--portal-surface': '#121b33',
        '--portal-card': '#141d35',
        '--portal-card-alt': '#1b2645',
        '--portal-accent': '#4f46e5',
        '--portal-accent-ink': '#a5b4fc',
        '--portal-accent-contrast': '#ffffff',
        '--portal-text': '#eef2ff',
        '--portal-muted': '#a5b4fc',
        '--portal-border': 'rgba(129, 140, 248, 0.28)',
        '--portal-header-bg': 'rgba(12, 18, 34, 0.94)',
        '--portal-input-bg': '#0a0f1d',
        '--portal-gold': '#a5b4fc',
      } as CSSProperties;
    }
    return {
      '--portal-bg': '#eef2ff',
      '--portal-surface': '#e0e7ff',
      '--portal-card': '#ffffff',
      '--portal-card-alt': '#e0e7ff',
      '--portal-accent': '#4338ca',
      '--portal-accent-ink': '#3730a3',
      '--portal-accent-contrast': '#ffffff',
      '--portal-text': '#1e1b4b',
      '--portal-muted': '#4c468f',
      '--portal-border': '#c7d2fe',
      '--portal-header-bg': 'rgba(238, 242, 255, 0.94)',
      '--portal-input-bg': '#ffffff',
      '--portal-gold': '#4338ca',
    } as CSSProperties;
  }

  // 'classic' — Editorial Luxury: Warm Ivory Paper + Oxblood Velvet + Champagne Gold + Rosewater
  // Both the legacy --portal-* tokens (used across secondary pages) and the
  // editorial --rk-* tokens (used by the main guest experience) are derived here
  // so admin-customized palettes keep working inside the redesigned system.
  if (isDark) {
    const darkBg = mixRgb(bgRaw, { r: 17, g: 7, b: 8 }, 0.06);
    const darkSurface = mixRgb(cardRaw, { r: 26, g: 12, b: 15 }, 0.1);
    const darkCard = mixRgb(cardRaw, { r: 31, g: 15, b: 19 }, 0.12);
    const darkPaper2 = mixRgb(cardRaw, { r: 27, g: 12, b: 16 }, 0.16);
    const darkWine = mixRgb(accentRaw, { r: 28, g: 5, b: 8 }, 0.7);
    const darkWineDeep = mixRgb(accentRaw, { r: 14, g: 2, b: 5 }, 0.22);
    const darkWineBright = mixRgb(accentRaw, { r: 150, g: 45, b: 60 }, 0.62);
    const darkAccentBtn = ensureDarkAccent(accentRaw);
    const darkAccentInk = ensureDarkAccentInk(accentRaw);
    const darkText = mixRgb(bgRaw, { r: 251, g: 242, b: 230 }, 0.14);
    const darkMuted = mixRgb(cardRaw, { r: 208, g: 183, b: 174 }, 0.22);
    const darkInput = mixRgb(bgRaw, { r: 24, g: 11, b: 14 }, 0.05);
    const btnContrast = relativeLuminance(darkAccentBtn) > 0.5 ? '#1a0a0d' : '#fff7ec';
    const darkRose = mixRgb(petalRaw, { r: 233, g: 182, b: 189 }, 0.55);

    return {
      '--portal-bg': toHex(darkBg),
      '--portal-surface': toHex(darkSurface),
      '--portal-card': toHex(darkCard),
      '--portal-card-alt': toHex(darkPaper2),
      '--portal-accent': toHex(darkAccentBtn),
      '--portal-accent-ink': toHex(darkAccentInk),
      '--portal-accent-contrast': btnContrast,
      '--portal-text': toHex(darkText),
      '--portal-muted': toHex(darkMuted),
      '--portal-border': 'rgba(228, 194, 140, 0.24)',
      '--portal-header-bg': toRgba(darkBg, 0.95),
      '--portal-input-bg': toHex(darkInput),
      '--portal-petal': toHex(petalRaw),
      '--portal-gold': '#d7b274',
      // Editorial rk tokens
      '--rk-paper': toHex(darkBg),
      '--rk-paper-2': toHex(darkPaper2),
      '--rk-card': toHex(darkCard),
      '--rk-ink': toHex(darkText),
      '--rk-ink-soft': toHex(darkMuted),
      '--rk-wine': toHex(darkWine),
      '--rk-wine-deep': toHex(darkWineDeep),
      '--rk-wine-bright': toHex(darkWineBright),
      '--rk-gold': '#d7b274',
      '--rk-gold-bright': '#f0d8a6',
      '--rk-gold-ink': '#e3bf84',
      '--rk-rose': toHex(darkRose),
      '--rk-cream': '#fff6ea',
      '--rk-cream-soft': 'rgba(255, 239, 222, 0.78)',
      '--rk-line': 'rgba(228, 194, 140, 0.2)',
      '--rk-line-strong': 'rgba(228, 194, 140, 0.42)',
      '--rk-shadow': '0 36px 84px -42px rgba(0, 0, 0, 0.9), 0 1px 0 rgba(255, 255, 255, 0.04) inset',
      '--rk-shadow-soft': '0 22px 54px -30px rgba(0, 0, 0, 0.72)',
      '--rk-cta': '#e8c88e',
      '--rk-cta-ink': '#2a070d',
      '--rk-cta-text': '#e8c88e',
      '--rk-ring': '#e3bf84',
    } as CSSProperties;
  }

  // Warm parchment derived from the configured background colour.
  const lightPaper = mixRgb(bgRaw, { r: 244, g: 233, b: 219 }, 0.28);
  const lightPaper2 = mixRgb(cardRaw, { r: 233, g: 213, b: 195 }, 0.48);
  const lightCard = mixRgb({ r: 255, g: 250, b: 242 }, bgRaw, 0.9);
  const lightInk = mixRgb(textRaw, { r: 39, g: 17, b: 14 }, 0.72);
  const lightMuted = mixRgb(textRaw, { r: 90, g: 63, b: 55 }, 0.3);
  const lightInput = lightCard;

  const wine = mixRgb(accentRaw, { r: 38, g: 7, b: 15 }, 0.86);
  const wineDeep = mixRgb(accentRaw, { r: 22, g: 3, b: 8 }, 0.68);
  const wineBright = mixRgb(accentRaw, { r: 150, g: 40, b: 58 }, 0.72);
  const lightRose = mixRgb(petalRaw, { r: 231, g: 178, b: 184 }, 0.55);

  const accentInk =
    relativeLuminance(accentRaw) > 0.28
      ? mixRgb(accentRaw, { r: 42, g: 14, b: 16 }, 0.5)
      : accentRaw;
  const accentLum = relativeLuminance(accentRaw);
  const lightContrast = accentLum > 0.55 ? '#27110e' : '#fff7ec';

  return {
    '--portal-bg': toHex(lightPaper),
    '--portal-surface': toHex(mixRgb(lightPaper, lightCard, 0.55)),
    '--portal-card': toHex(lightCard),
    '--portal-card-alt': toHex(lightPaper2),
    '--portal-accent': toHex(accentRaw),
    '--portal-accent-ink': toHex(accentInk),
    '--portal-accent-contrast': lightContrast,
    '--portal-text': toHex(lightInk),
    '--portal-muted': toHex(lightMuted),
    '--portal-border': toRgba(wine, 0.2),
    '--portal-header-bg': toRgba(lightPaper, 0.94),
    '--portal-input-bg': toHex(lightInput),
    '--portal-petal': toHex(lightRose),
    '--portal-gold': '#c49a5c',
    // Editorial rk tokens
    '--rk-paper': toHex(lightPaper),
    '--rk-paper-2': toHex(lightPaper2),
    '--rk-card': toHex(lightCard),
    '--rk-ink': toHex(lightInk),
    '--rk-ink-soft': toHex(lightMuted),
    '--rk-wine': toHex(wine),
    '--rk-wine-deep': toHex(wineDeep),
    '--rk-wine-bright': toHex(wineBright),
    '--rk-gold': '#c49a5c',
    '--rk-gold-bright': '#ecd2a0',
    '--rk-gold-ink': '#7b5415',
    '--rk-rose': toHex(lightRose),
    '--rk-cream': '#fff7ec',
    '--rk-cream-soft': 'rgba(255, 240, 222, 0.8)',
    '--rk-line': toRgba(wineDeep, 0.15),
    '--rk-line-strong': toRgba(wine, 0.32),
    '--rk-shadow': `0 34px 80px -42px ${toRgba(wineDeep, 0.5)}, 0 1px 0 rgba(255, 255, 255, 0.65) inset`,
    '--rk-shadow-soft': `0 20px 50px -30px ${toRgba(wineDeep, 0.36)}`,
    '--rk-cta': toHex(accentRaw),
    '--rk-cta-ink': lightContrast,
    '--rk-cta-text': toHex(accentInk),
    '--rk-ring': '#b88a45',
  } as CSSProperties;
}
