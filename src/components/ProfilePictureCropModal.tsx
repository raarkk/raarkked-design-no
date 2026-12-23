import { useState, useRef } from 'react';
import { X, Check, ZoomIn, ZoomOut, Upload, Loader2 } from 'lucide-react';

interface ProfilePictureCropModalProps {
  isOpen: boolean;
  saving?: boolean;
  error?: string | null;
  onClose: () => void;
  onSave: (croppedDataUrl: string) => void | Promise<void>;
}

const PREVIEW_DIAMETER = 256;
const OUTPUT_SIZE = 320;

export function ProfilePictureCropModal({
  isOpen,
  saving = false,
  error = null,
  onClose,
  onSave,
}: ProfilePictureCropModalProps) {
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const [zoom, setZoom] = useState<number>(1);
  const [offsetX, setOffsetX] = useState<number>(0);
  const [offsetY, setOffsetY] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      if (typeof event.target?.result === 'string') {
        const raw = event.target.result;
        const probe = new Image();
        probe.onload = () => {
          setNaturalSize({ w: probe.naturalWidth || 1, h: probe.naturalHeight || 1 });
          setSelectedImage(raw);
          setZoom(1);
          setOffsetX(0);
          setOffsetY(0);
        };
        probe.src = raw;
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePointerDown = (clientX: number, clientY: number) => {
    setIsDragging(true);
    setDragStart({ x: clientX - offsetX, y: clientY - offsetY });
  };

  const handlePointerMove = (clientX: number, clientY: number) => {
    if (!isDragging) return;
    setOffsetX(clientX - dragStart.x);
    setOffsetY(clientY - dragStart.y);
  };

  const handlePointerUp = () => {
    setIsDragging(false);
  };

  // Compute exact cover dimensions matching the 256px preview circle
  const baseCoverScale = Math.max(
    PREVIEW_DIAMETER / Math.max(1, naturalSize.w),
    PREVIEW_DIAMETER / Math.max(1, naturalSize.h)
  );
  const previewImgW = naturalSize.w * baseCoverScale;
  const previewImgH = naturalSize.h * baseCoverScale;

  const handleCropAndSave = () => {
    if (!selectedImage || saving) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;

      ctx.clearRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      ctx.save();
      ctx.beginPath();
      ctx.arc(OUTPUT_SIZE / 2, OUTPUT_SIZE / 2, OUTPUT_SIZE / 2, 0, Math.PI * 2);
      ctx.clip();

      ctx.fillStyle = '#f4ece0';
      ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

      const ratioToOutput = OUTPUT_SIZE / PREVIEW_DIAMETER;
      const coverScaleOut = Math.max(OUTPUT_SIZE / img.width, OUTPUT_SIZE / img.height);
      const drawWidth = img.width * coverScaleOut * zoom;
      const drawHeight = img.height * coverScaleOut * zoom;
      const drawX = (OUTPUT_SIZE - drawWidth) / 2 + offsetX * ratioToOutput;
      const drawY = (OUTPUT_SIZE - drawHeight) / 2 + offsetY * ratioToOutput;

      ctx.drawImage(img, drawX, drawY, drawWidth, drawHeight);
      ctx.restore();

      const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
      void onSave(dataUrl);
    };
    img.src = selectedImage;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/60 backdrop-blur-xs" onClick={onClose} aria-hidden="true" />
      <div className="relative w-full max-w-md rounded-3xl border border-[#E5C28E]/60 bg-white p-6 shadow-2xl dark:border-[#3B1E23] dark:bg-[#1C0D11] dark:text-[#FAF2F2]">
        <div className="flex items-center justify-between border-b border-[#E5C28E]/45 pb-4 dark:border-[#3B1E23]">
          <h2 className="font-serif text-xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
            Adjust Circular Profile Picture
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-[#6D3840] hover:bg-[#FFF5F5] dark:text-[#CBB0B4] dark:hover:bg-[#261116]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="my-6 space-y-4">
          {!selectedImage ? (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#E5C28E]/70 bg-[#FFF5F5] p-8 text-center transition-colors hover:bg-[#FCE7E5]/70 dark:border-[#47242A] dark:bg-[#261116]/60 dark:hover:bg-[#261116]"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#6B0F1A]/10 text-[#6B0F1A] dark:bg-[#F3B6BE]/10 dark:text-[#F3B6BE]">
                <Upload className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-bold text-[#2A080C] dark:text-[#FAF2F2]">
                Choose a photo to fit the circle
              </p>
              <p className="mt-1 text-xs text-[#6D3840] dark:text-[#CBB0B4]">
                JPEG, PNG or WebP · Drag &amp; zoom inside the circle preview
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div
                className="relative mx-auto h-64 w-64 touch-none overflow-hidden rounded-full border-4 border-[#6B0F1A] bg-black shadow-inner cursor-grab active:cursor-grabbing dark:border-[#F3B6BE]"
                onMouseDown={(e) => handlePointerDown(e.clientX, e.clientY)}
                onMouseMove={(e) => handlePointerMove(e.clientX, e.clientY)}
                onMouseUp={handlePointerUp}
                onMouseLeave={handlePointerUp}
                onTouchStart={(e) => {
                  const t = e.touches[0];
                  if (t) handlePointerDown(t.clientX, t.clientY);
                }}
                onTouchMove={(e) => {
                  const t = e.touches[0];
                  if (t) handlePointerMove(t.clientX, t.clientY);
                }}
                onTouchEnd={handlePointerUp}
              >
                <img
                  src={selectedImage}
                  alt="Crop preview"
                  style={{
                    width: `${previewImgW}px`,
                    height: `${previewImgH}px`,
                    left: `${(PREVIEW_DIAMETER - previewImgW) / 2}px`,
                    top: `${(PREVIEW_DIAMETER - previewImgH) / 2}px`,
                    transform: `translate(${offsetX}px, ${offsetY}px) scale(${zoom})`,
                    transformOrigin: 'center',
                    transition: isDragging ? 'none' : 'transform 0.08s ease-out',
                  }}
                  className="pointer-events-none absolute max-w-none select-none"
                />
                <div className="pointer-events-none absolute inset-0 rounded-full border border-white/35" />
              </div>

              <div className="flex items-center gap-3 px-4">
                <ZoomOut className="h-4 w-4 text-[#6D3840]" />
                <input
                  type="range"
                  min="1"
                  max="3"
                  step="0.05"
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  aria-label="Zoom profile picture"
                  className="w-full accent-[#6B0F1A] dark:accent-[#F3B6BE]"
                />
                <ZoomIn className="h-4 w-4 text-[#6D3840]" />
              </div>

              <p className="text-center text-xs text-[#6D3840] dark:text-[#CBB0B4]">
                Drag photo and adjust zoom to center inside the circle.
              </p>
            </div>
          )}

          {error && (
            <p className="rounded-lg border border-[#dc2626]/25 bg-[#dc2626]/5 px-3 py-2 text-xs text-[#991b1b] dark:border-[#f87171]/30 dark:bg-[#7f1d1d]/25 dark:text-[#fecaca]">
              {error}
            </p>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-[#E5C28E]/45 pt-4 dark:border-[#3B1E23]">
          {selectedImage && (
            <button
              type="button"
              disabled={saving}
              onClick={() => setSelectedImage(null)}
              className="rounded-xl px-4 py-2 text-xs font-semibold text-[#6D3840] hover:bg-[#FFF5F5] disabled:opacity-50 dark:text-[#CBB0B4] dark:hover:bg-[#261116]"
            >
              Choose Different
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-xl border border-[#E5C28E]/60 bg-white px-4 py-2 text-xs font-semibold text-[#6D3840] hover:bg-[#FFF5F5] disabled:opacity-50 dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#CBB0B4]"
          >
            Cancel
          </button>
          {selectedImage && (
            <button
              type="button"
              disabled={saving}
              onClick={handleCropAndSave}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#6B0F1A] px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#520B13] disabled:opacity-60 dark:bg-[#D47A84] dark:text-[#110709]"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              <span>{saving ? 'Saving...' : 'Save Avatar'}</span>
            </button>
          )}
        </div>

        <canvas ref={canvasRef} className="hidden" />
      </div>
    </div>
  );
}
