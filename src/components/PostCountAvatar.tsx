import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, FileText, X } from 'lucide-react';

interface PostCountAvatarProps {
  name: string;
  avatarData?: string | null;
  postCount?: number;
  roleLabel?: string;
  size?: 'sm' | 'md' | 'lg';
  postsLabel?: string;
  postsEmptyLabel?: string;
  onEditPfp?: () => void;
  editPfpLabel?: string;
}

export function PostCountAvatar({
  name,
  avatarData,
  postCount = 0,
  roleLabel,
  size = 'md',
  postsLabel = 'posts made',
  postsEmptyLabel = 'No posts made yet',
  onEditPfp,
  editPfpLabel = 'Change Photo',
}: PostCountAvatarProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      if (!btnRef.current) return;
      const rect = btnRef.current.getBoundingClientRect();
      const popWidth = 240;
      const clampedLeft = Math.max(12, Math.min(window.innerWidth - popWidth - 12, rect.left));
      const approxHeight = onEditPfp ? 172 : 128;
      const top =
        rect.bottom + 8 + approxHeight > window.innerHeight - 12
          ? Math.max(12, rect.top - approxHeight - 8)
          : rect.bottom + 8;
      setCoords({ top, left: clampedLeft });
    };

    updatePosition();

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        btnRef.current &&
        !btnRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open, onEditPfp]);

  const sizeClass =
    size === 'lg'
      ? 'h-20 w-20 text-2xl'
      : size === 'sm'
        ? 'h-8 w-8 text-xs'
        : 'h-11 w-11 text-sm';

  const initial = (name.trim().charAt(0) || 'G').toUpperCase();
  const countNum = Math.max(0, Number(postCount || 0));

  const popoverNode =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={`${name} activity`}
            style={{ top: coords.top, left: coords.left }}
            className="fixed z-[110] w-60 rounded-xl border border-[#E5C28E]/65 bg-white p-3.5 text-left shadow-xl dark:border-[#3B1E23] dark:bg-[#1C0D11]"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#6B0F1A]/30 bg-[#FCE7E5] font-serif text-sm font-semibold text-[#6B0F1A] dark:border-[#F3B6BE]/30 dark:bg-[#261116] dark:text-[#F3B6BE]">
                  {avatarData ? (
                    <img src={avatarData} alt={name} className="h-full w-full object-cover" />
                  ) : (
                    initial
                  )}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[#2A080C] dark:text-[#FAF2F2]">
                    {name}
                  </p>
                  {roleLabel && (
                    <p className="truncate text-[10px] font-medium uppercase tracking-wider text-[#6B0F1A] dark:text-[#F3B6BE]">
                      {roleLabel}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close avatar details"
                className="rounded-md p-1 text-[#6D3840] hover:bg-[#FFF5F5] dark:text-[#CBB0B4] dark:hover:bg-[#261116]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#E5C28E]/45 bg-[#FFF5F5] px-3 py-2 dark:border-[#3B1E23] dark:bg-[#110709]">
              <FileText className="h-3.5 w-3.5 shrink-0 text-[#6B0F1A] dark:text-[#F3B6BE]" />
              <p className="text-xs font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                {countNum > 0 ? (
                  <>
                    <span className="font-mono font-bold tabular-nums">{countNum}</span>{' '}
                    {countNum === 1 ? postsLabel.replace(/posts/i, 'post') : postsLabel}
                  </>
                ) : (
                  postsEmptyLabel
                )}
              </p>
            </div>

            {onEditPfp && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onEditPfp();
                }}
                className="mt-2.5 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-[#6B0F1A] px-3 text-[11px] font-semibold text-white transition-opacity hover:opacity-90 dark:bg-[#D47A84] dark:text-[#110709]"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>{editPfpLabel}</span>
              </button>
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <div className="relative inline-flex shrink-0">
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={`${name} — ${countNum} ${postsLabel}`}
        title={`${name} · ${countNum} ${postsLabel}`}
        className={`group relative flex ${sizeClass} items-center justify-center overflow-hidden rounded-full border-2 border-[#C49243]/60 bg-[#FCE7E5] font-serif font-semibold text-[#6B0F1A] transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-[#6B0F1A] dark:border-[#F3B6BE]/40 dark:bg-[#261116] dark:text-[#F3B6BE]`}
      >
        {avatarData ? (
          <img src={avatarData} alt={name} className="h-full w-full object-cover" />
        ) : (
          <span>{initial}</span>
        )}
      </button>
      {popoverNode}
    </div>
  );
}

