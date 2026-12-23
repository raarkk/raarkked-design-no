import { useEffect, useMemo, useState } from 'react';
import { getUiCopy, type AppLanguage } from '../lib/i18n';

interface WeddingCountdownProps {
  eventDate: string;
  accentColor: string;
  isDark: boolean;
  language?: AppLanguage;
  variant?: 'default' | 'burgundy';
}

interface ParsedCountdown {
  targetDate: Date | null;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  status: 'upcoming' | 'today' | 'past' | 'unparsed';
}

const MONTH_MAP: Record<string, number> = {
  january: 0,
  jan: 0,
  february: 1,
  feb: 1,
  march: 2,
  mar: 2,
  april: 3,
  apr: 3,
  may: 4,
  june: 5,
  jun: 5,
  july: 6,
  jul: 6,
  august: 7,
  aug: 7,
  september: 8,
  sep: 8,
  sept: 8,
  october: 9,
  oct: 9,
  november: 10,
  nov: 10,
  december: 11,
  dec: 11,
};

export function parseWeddingDate(raw: string, referenceNow: Date): Date | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Check ISO YYYY-MM-DD directly as local calendar date
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    const dt = new Date(year, month, day, 0, 0, 0, 0);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  // Match "Month Day[, Year]" or "Day Month[, Year]"
  const monthDayYear = /^([a-zA-Z]+)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{4}))?$/i.exec(
    trimmed
  );
  if (monthDayYear) {
    const monthIdx = MONTH_MAP[monthDayYear[1].toLowerCase()];
    const day = Number(monthDayYear[2]);
    if (monthIdx !== undefined && day >= 1 && day <= 31) {
      let year = monthDayYear[3] ? Number(monthDayYear[3]) : referenceNow.getFullYear();
      const candidate = new Date(year, monthIdx, day, 0, 0, 0, 0);
      if (!monthDayYear[3]) {
        const todayStart = new Date(
          referenceNow.getFullYear(),
          referenceNow.getMonth(),
          referenceNow.getDate()
        );
        if (candidate.getTime() < todayStart.getTime()) {
          year += 1;
        }
      }
      return new Date(year, monthIdx, day, 0, 0, 0, 0);
    }
  }

  // Match "Day Month [Year]"
  const dayMonthYear = /^(\d{1,2})(?:st|nd|rd|th)?\s+([a-zA-Z]+)(?:\s*,?\s*(\d{4}))?$/i.exec(
    trimmed
  );
  if (dayMonthYear) {
    const day = Number(dayMonthYear[1]);
    const monthIdx = MONTH_MAP[dayMonthYear[2].toLowerCase()];
    if (monthIdx !== undefined && day >= 1 && day <= 31) {
      let year = dayMonthYear[3] ? Number(dayMonthYear[3]) : referenceNow.getFullYear();
      const candidate = new Date(year, monthIdx, day, 0, 0, 0, 0);
      if (!dayMonthYear[3]) {
        const todayStart = new Date(
          referenceNow.getFullYear(),
          referenceNow.getMonth(),
          referenceNow.getDate()
        );
        if (candidate.getTime() < todayStart.getTime()) {
          year += 1;
        }
      }
      return new Date(year, monthIdx, day, 0, 0, 0, 0);
    }
  }

  // Fallback native parser when explicit year is present
  if (/\d{4}/.test(trimmed)) {
    const parsedMs = Date.parse(trimmed);
    if (!Number.isNaN(parsedMs)) {
      const dt = new Date(parsedMs);
      return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 0, 0, 0, 0);
    }
  }

  return null;
}

function computeCountdown(eventDate: string, now: Date): ParsedCountdown {
  const target = parseWeddingDate(eventDate, now);
  if (!target) {
    return {
      targetDate: null,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      status: 'unparsed',
    };
  }

  const isSameDay =
    now.getFullYear() === target.getFullYear() &&
    now.getMonth() === target.getMonth() &&
    now.getDate() === target.getDate();

  if (isSameDay) {
    return {
      targetDate: target,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      status: 'today',
    };
  }

  const diffMs = target.getTime() - now.getTime();
  if (diffMs < 0) {
    return {
      targetDate: target,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      status: 'past',
    };
  }

  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return {
    targetDate: target,
    days,
    hours,
    minutes,
    seconds,
    status: 'upcoming',
  };
}

export function WeddingCountdown({
  eventDate,
  accentColor,
  isDark,
  language = 'en',
  variant = 'default',
}: WeddingCountdownProps) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const countdown = useMemo(() => computeCountdown(eventDate, now), [eventDate, now]);
  const activeAccent = isDark ? '#E8C1CA' : accentColor;
  const copy = getUiCopy(language).countdown;

  if (countdown.status === 'unparsed') {
    return null;
  }

  const pad2 = (n: number) => String(n).padStart(2, '0');
  const isBurgundy = variant === 'burgundy';

  const tiles =
    countdown.status === 'upcoming'
      ? [
          {
            key: 'days',
            value: String(countdown.days),
            label: countdown.days === 1 ? copy.daySingular : copy.dayPlural,
          },
          { key: 'hours', value: pad2(countdown.hours), label: copy.hours },
          { key: 'minutes', value: pad2(countdown.minutes), label: copy.minutes },
          { key: 'seconds', value: pad2(countdown.seconds), label: copy.seconds },
        ]
      : [];

  return (
    <div aria-label={copy.label} role="group" className={isBurgundy ? 'mt-6' : 'mt-5'}>
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <span
          className="text-[10px] font-semibold tracking-[0.24em] uppercase"
          style={{ color: isBurgundy ? 'var(--rk-gold-bright, #ecd2a0)' : activeAccent }}
        >
          {copy.label}
        </span>
        <span
          className="font-mono text-[10px] tracking-[0.08em] uppercase"
          style={{
            color: isBurgundy
              ? 'var(--rk-cream-soft, rgba(255, 240, 222, 0.8))'
              : 'var(--rk-ink-soft, #5a3f37)',
          }}
        >
          {eventDate}
        </span>
      </div>

      {countdown.status === 'today' ? (
        <p
          className={`font-serif text-2xl font-medium ${
            isBurgundy ? 'text-[color:var(--rk-cream,#fff7ec)]' : 'text-[color:var(--rk-ink,#27110e)]'
          }`}
        >
          {copy.today}
        </p>
      ) : countdown.status === 'past' ? (
        <p
          className={`font-serif text-xl font-medium ${
            isBurgundy ? 'text-[color:var(--rk-cream,#fff7ec)]' : 'text-[color:var(--rk-ink,#27110e)]'
          }`}
        >
          {copy.past}
        </p>
      ) : (
        <div className="rk-count-grid">
          {tiles.map((tile) => (
            <div
              key={tile.key}
              className={`rk-count-tile${isBurgundy ? ' rk-count-tile-on-dark' : ''}`}
            >
              <span className="rk-count-num">{tile.value}</span>
              <span className={`rk-count-unit${isBurgundy ? ' rk-count-unit-on-dark' : ''}`}>
                {tile.label}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
