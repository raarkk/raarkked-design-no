import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ImagePlus,
  Link2,
  Palette,
  RotateCcw,
  Save,
  Sparkles,
  Upload,
  UserCheck,
} from 'lucide-react';
import { WEDDING_PALETTE_PRESETS } from '../lib/default-settings';
import { compressImageFileToDataUrl } from '../lib/image-upload';
import type { WeddingSettingsDTO } from '../types/wedding';
import floralCrestImg from '../assets/images/wedding_floral_crest_1794661586602.jpg';
import vineyardEstateImg from '../assets/images/wedding_vineyard_estate_1794661586460.jpg';

interface FrontPageEditorProps {
  token: string;
  settings: WeddingSettingsDTO;
  isDark: boolean;
  onSettingsChange: (next: WeddingSettingsDTO) => void;
}

export function FrontPageEditor({
  token,
  settings,
  isDark,
  onSettingsChange,
}: FrontPageEditorProps) {
  const [draft, setDraft] = useState<WeddingSettingsDTO>(settings);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [photoUrlInput, setPhotoUrlInput] = useState('');
  const [venuePhotoUrlInput, setVenuePhotoUrlInput] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const frontFileInputRef = useRef<HTMLInputElement | null>(null);
  const venueFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const updateField = <K extends keyof WeddingSettingsDTO>(
    key: K,
    value: WeddingSettingsDTO[K]
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    if (savedNotice) setSavedNotice(null);
  };

  const handleFrontPhotoUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingPhoto(true);
    setError(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      updateField('frontPhotoData', dataUrl);
    } catch (err: any) {
      setError(err?.message || 'Unable to process selected photo.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleVenuePhotoUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingPhoto(true);
    setError(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      updateField('venuePhotoData', dataUrl);
    } catch (err: any) {
      setError(err?.message || 'Unable to process selected venue photo.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSavedNotice(null);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(draft),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not save front-page changes.');
        return;
      }
      onSettingsChange(data.settings);
      setSavedNotice('Front page published live to all visitors.');
    } catch {
      setError('Connection error while saving front page changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    setError(null);
    setSavedNotice(null);
    try {
      const res = await fetch('/api/admin/settings/reset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not reset front-page defaults.');
        return;
      }
      setDraft(data.settings);
      onSettingsChange(data.settings);
      setSavedNotice('Restored default invitation design.');
    } catch {
      setError('Connection error while resetting defaults.');
    } finally {
      setResetting(false);
    }
  };

  const activeFrontPhoto = draft.frontPhotoData || floralCrestImg;

  return (
    <section className="space-y-6">
      {/* Studio Action Header */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#E5C28E]/55 bg-white p-5 sm:flex-row sm:items-center dark:border-[#3B1E23] dark:bg-[#1C0D11]">
        <div>
          <h2 className="font-serif text-2xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
            Interactive Front Page Studio
          </h2>
          <p className="mt-0.5 text-xs text-[#6D3840] dark:text-[#CBB0B4]">
            Click any text directly on the invitation preview below to rewrite it, swap photos, or
            customize every color.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={resetting || saving}
            onClick={handleReset}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5] px-3.5 text-xs font-medium text-[#6B0F1A] transition-colors hover:bg-[#FCE7E5] disabled:opacity-60 dark:border-[#47242A] dark:bg-[#261116] dark:text-[#F3B6BE] dark:hover:bg-[#35181F] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {resetting ? 'Resetting...' : 'Reset Defaults'}
          </button>

          <button
            type="button"
            disabled={saving || resetting}
            onClick={handleSave}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#6B0F1A] px-5 text-xs font-medium text-white transition-colors hover:bg-[#520B13] disabled:opacity-60 dark:bg-[#D47A84] dark:text-[#110709] dark:hover:bg-[#E598A0] whitespace-nowrap shrink-0"
          >
            {saving ? (
              <>Save &amp; Publish...</>
            ) : (
              <>
                <Save className="h-3.5 w-3.5" />
                Save &amp; Publish Live
              </>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#dc2626]/25 bg-[#dc2626]/5 px-4 py-3 text-sm text-[#991b1b] dark:border-[#f87171]/30 dark:bg-[#7f1d1d]/25 dark:text-[#fecaca]">
          {error}
        </div>
      )}

      {savedNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-[#2f6f4e]/25 bg-[#eef6f1] px-4 py-3 text-sm text-[#1f5137] dark:border-[#4ade80]/25 dark:bg-[#143322]/40 dark:text-[#bbf7d0]">
          <Check className="h-4 w-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Live WYSIWYG Editable Front Page Canvas */}
        <div
          className="rounded-2xl border border-[#E5C28E]/55 p-5 transition-colors sm:p-7 xl:col-span-8 dark:border-[#3B1E23]"
          style={{
            backgroundColor: isDark ? '#110709' : draft.backgroundColor,
          }}
        >
          <div className="mb-3 flex items-center justify-between text-xs text-[#6D3840] dark:text-[#CBB0B4]">
            <span>Live Editable Front Page — click any text or photo to customize</span>
            <span>{isDark ? 'Dark Mode Preview' : 'White Mode Preview'}</span>
          </div>

          <div
            className="grid w-full grid-cols-1 overflow-hidden rounded-2xl border border-[#E5C28E]/60 shadow-lg lg:grid-cols-12 lg:items-stretch dark:border-[#3B1E23]"
            style={{
              backgroundColor: isDark ? '#1C0D11' : draft.backgroundColor,
              color: isDark ? '#FAF2F2' : draft.textColor,
            }}
          >
            {/* Editable Left Stationery Panel */}
            <div
              className="flex flex-col justify-between border-b border-[#E5C28E]/50 p-6 sm:p-8 lg:col-span-5 lg:border-r lg:border-b-0 dark:border-[#3B1E23]"
              style={{
                backgroundColor: isDark ? '#261116' : draft.cardColor,
              }}
            >
              <div className="space-y-2">
                <input
                  type="text"
                  aria-label="Edit eyebrow text"
                  value={draft.eyebrowText}
                  onChange={(e) => updateField('eyebrowText', e.target.value)}
                  style={{ color: isDark ? '#D47A84' : draft.accentColor }}
                  className="w-full rounded border border-dashed border-transparent bg-transparent px-1 py-0.5 text-xs font-medium tracking-[0.2em] uppercase transition-colors hover:border-[#C49243]/60 focus:border-[#6B0F1A] focus:bg-white/60 focus:outline-none dark:focus:bg-black/25"
                />

                <input
                  type="text"
                  aria-label="Edit partner names"
                  value={draft.partnerNames}
                  onChange={(e) => updateField('partnerNames', e.target.value)}
                  style={{ color: isDark ? '#FAF2F2' : draft.textColor }}
                  className="w-full rounded border border-dashed border-transparent bg-transparent px-1 py-0.5 font-serif text-3xl font-medium tracking-tight transition-colors hover:border-[#C49243]/60 focus:border-[#6B0F1A] focus:bg-white/60 focus:outline-none sm:text-4xl dark:focus:bg-black/25"
                />

                <div className="flex flex-wrap items-center gap-1.5 text-xs opacity-80">
                  <input
                    type="text"
                    aria-label="Edit wedding date"
                    value={draft.eventDate}
                    onChange={(e) => updateField('eventDate', e.target.value)}
                    className="w-32 rounded border border-dashed border-transparent bg-transparent px-1 py-0.5 transition-colors hover:border-[#C49243]/60 focus:border-[#6B0F1A] focus:bg-white/60 focus:outline-none dark:focus:bg-black/25"
                  />
                  <span aria-hidden="true">·</span>
                  <input
                    type="text"
                    aria-label="Edit venue name"
                    value={draft.venueName}
                    onChange={(e) => updateField('venueName', e.target.value)}
                    className="w-32 rounded border border-dashed border-transparent bg-transparent px-1 py-0.5 transition-colors hover:border-[#C49243]/60 focus:border-[#6B0F1A] focus:bg-white/60 focus:outline-none dark:focus:bg-black/25"
                  />
                  <span aria-hidden="true">·</span>
                  <input
                    type="text"
                    aria-label="Edit venue location"
                    value={draft.venueLocation}
                    onChange={(e) => updateField('venueLocation', e.target.value)}
                    className="w-28 rounded border border-dashed border-transparent bg-transparent px-1 py-0.5 transition-colors hover:border-[#C49243]/60 focus:border-[#6B0F1A] focus:bg-white/60 focus:outline-none dark:focus:bg-black/25"
                  />
                </div>
              </div>

              {/* Editable Photo Frame */}
              <div className="group relative my-6 overflow-hidden rounded-xl border border-[#E5C28E]/55 bg-[#FCE7E5] dark:border-[#47242A] dark:bg-[#261116]">
                <img
                  src={activeFrontPhoto}
                  alt="Front page wedding invitation photograph"
                  referrerPolicy="no-referrer"
                  className="aspect-[4/3] w-full object-cover lg:aspect-[3/4]"
                />
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
                  <button
                    type="button"
                    onClick={() => frontFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-medium text-[#2A080C] shadow-sm hover:bg-[#FFF5F5] whitespace-nowrap shrink-0"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Change Photo
                  </button>
                  {draft.frontPhotoData && (
                    <button
                      type="button"
                      onClick={() => updateField('frontPhotoData', null)}
                      className="rounded-lg bg-black/60 px-3 py-1.5 text-xs text-white hover:bg-black/80 whitespace-nowrap shrink-0"
                    >
                      Restore Default Photo
                    </button>
                  )}
                </div>
              </div>

              <textarea
                aria-label="Edit invitation quote"
                rows={3}
                value={draft.invitationQuote}
                onChange={(e) => updateField('invitationQuote', e.target.value)}
                className="w-full resize-none rounded border border-dashed border-transparent bg-transparent p-1 font-serif text-sm italic leading-relaxed opacity-85 transition-colors hover:border-[#C49243]/60 focus:border-[#6B0F1A] focus:bg-white/60 focus:outline-none dark:focus:bg-black/25"
              />
            </div>

            {/* Editable Right Verification Card */}
            <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7">
              <div className="my-auto space-y-4">
                <input
                  type="text"
                  aria-label="Edit login kicker"
                  value={draft.loginKicker}
                  onChange={(e) => updateField('loginKicker', e.target.value)}
                  style={{ color: isDark ? '#D47A84' : draft.accentColor }}
                  className="w-full rounded border border-dashed border-transparent bg-transparent px-1 py-0.5 text-xs font-medium tracking-[0.18em] uppercase transition-colors hover:border-[#C49243]/60 focus:border-[#6B0F1A] focus:bg-white/60 focus:outline-none dark:focus:bg-black/25"
                />

                <textarea
                  aria-label="Edit login heading"
                  rows={2}
                  value={draft.loginHeading}
                  onChange={(e) => updateField('loginHeading', e.target.value)}
                  style={{ color: isDark ? '#FAF2F2' : draft.textColor }}
                  className="w-full resize-none rounded border border-dashed border-transparent bg-transparent p-1 font-serif text-3xl font-medium leading-tight transition-colors hover:border-[#C49243]/60 focus:border-[#6B0F1A] focus:bg-white/60 focus:outline-none dark:focus:bg-black/25"
                />

                <textarea
                  aria-label="Edit login subtext"
                  rows={2}
                  value={draft.loginSubtext}
                  onChange={(e) => updateField('loginSubtext', e.target.value)}
                  className="w-full resize-none rounded border border-dashed border-transparent bg-transparent p-1 text-sm leading-relaxed opacity-80 transition-colors hover:border-[#C49243]/60 focus:border-[#6B0F1A] focus:bg-white/60 focus:outline-none dark:focus:bg-black/25"
                />

                <div className="space-y-4 pt-2">
                  <div>
                    <span className="mb-1.5 block text-xs font-medium opacity-75">
                      6-Digit Invitation Code or First / Last Name (Guest Input Preview)
                    </span>
                    <div className="flex h-11 items-center rounded-lg border border-[#E5C28E]/70 bg-white/90 px-4 text-sm text-[#9D7076] dark:border-[#47242A] dark:bg-[#110709] dark:text-[#9E7C82]">
                      Enter 6-digit code or First / Last Name
                    </div>
                  </div>

                  <div
                    className="flex h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium text-white shadow-xs"
                    style={{ backgroundColor: draft.accentColor }}
                  >
                    <UserCheck className="h-4 w-4 shrink-0" />
                    <input
                      type="text"
                      aria-label="Edit continue button label"
                      value={draft.loginCtaLabel}
                      onChange={(e) => updateField('loginCtaLabel', e.target.value)}
                      className="w-full max-w-[220px] bg-transparent text-center text-sm font-medium text-white focus:underline focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="mt-8 border-t border-[#E5C28E]/50 pt-4 text-xs opacity-75 dark:border-[#3B1E23]">
                <input
                  type="text"
                  aria-label="Edit footer venue line"
                  value={draft.footerVenueLine}
                  onChange={(e) => updateField('footerVenueLine', e.target.value)}
                  className="w-full rounded border border-dashed border-transparent bg-transparent px-1 py-0.5 transition-colors hover:border-[#C49243]/60 focus:border-[#6B0F1A] focus:bg-white/60 focus:outline-none dark:focus:bg-black/25"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Color Everything & Photo Uploader Inspector */}
        <aside className="space-y-5 xl:col-span-4">
          {/* Palette Controls */}
          <div className="rounded-xl border border-[#E5C28E]/55 bg-white p-5 dark:border-[#3B1E23] dark:bg-[#1C0D11]">
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-[#6B0F1A] dark:text-[#D47A84]" />
              <h3 className="font-serif text-xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                Colors &amp; Theme
              </h3>
            </div>

            <div className="mt-4">
              <p className="mb-2 text-xs font-medium text-[#6D3840] dark:text-[#CBB0B4]">
                Quick Palette Presets
              </p>
              <div className="grid grid-cols-2 gap-2">
                {WEDDING_PALETTE_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        backgroundColor: preset.backgroundColor,
                        cardColor: preset.cardColor,
                        accentColor: preset.accentColor,
                        textColor: preset.textColor,
                        petalColor: preset.petalColor,
                      }))
                    }
                    className="flex items-center gap-2 rounded-lg border border-[#E5C28E]/60 bg-[#FFF5F5]/60 px-2.5 py-2 text-left text-xs font-medium text-[#2A080C] transition-colors hover:border-[#6B0F1A] dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                  >
                    <span
                      className="h-4 w-4 shrink-0 rounded-full border border-black/10"
                      style={{ backgroundColor: preset.accentColor }}
                    />
                    <span className="truncate">{preset.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 space-y-3 border-t border-[#F2DCDC] pt-4 dark:border-[#3B1E23]">
              {(
                [
                  { key: 'backgroundColor', label: 'Page Background' },
                  { key: 'cardColor', label: 'Stationery Panel' },
                  { key: 'accentColor', label: 'Accent & Buttons' },
                  { key: 'textColor', label: 'Typography Ink' },
                  { key: 'petalColor', label: 'Falling Petals' },
                ] as const
              ).map((item) => (
                <div key={item.key} className="flex items-center justify-between gap-3">
                  <label
                    htmlFor={`color-${item.key}`}
                    className="text-xs font-medium text-[#4A1C23] dark:text-[#E7D4D7]"
                  >
                    {item.label}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id={`color-${item.key}`}
                      type="color"
                      value={draft[item.key]}
                      onChange={(e) => updateField(item.key, e.target.value)}
                      className="h-8 w-10 cursor-pointer rounded border border-[#E5C28E]/70 bg-transparent p-0.5 dark:border-[#47242A]"
                    />
                    <input
                      type="text"
                      aria-label={`${item.label} hex code`}
                      value={draft[item.key]}
                      onChange={(e) => updateField(item.key, e.target.value)}
                      className="h-8 w-20 rounded border border-[#E5C28E]/70 bg-[#FFF5F5]/50 px-2 font-mono text-xs text-[#2A080C] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Photo Customizer */}
          <div className="rounded-xl border border-[#E5C28E]/55 bg-white p-5 dark:border-[#3B1E23] dark:bg-[#1C0D11]">
            <div className="flex items-center gap-2">
              <ImagePlus className="h-4 w-4 text-[#6B0F1A] dark:text-[#D47A84]" />
              <h3 className="font-serif text-xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                Invitation Photos
              </h3>
            </div>
            <p className="mt-1 text-xs text-[#6D3840] dark:text-[#CBB0B4]">
              Upload any photo from your device, paste an image link, or choose a built-in scene.
            </p>

            {/* Front Page Photo Controls */}
            <div className="mt-4 space-y-2.5">
              <p className="text-xs font-medium text-[#4A1C23] dark:text-[#E7D4D7]">
                Front Page Photo
              </p>
              <input
                ref={frontFileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  handleFrontPhotoUpload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => frontFileInputRef.current?.click()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#6B0F1A] px-3 text-xs font-medium text-white hover:bg-[#520B13] disabled:opacity-60 dark:bg-[#D47A84] dark:text-[#110709] dark:hover:bg-[#E598A0] whitespace-nowrap shrink-0"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingPhoto ? 'Processing...' : 'Upload Photo'}
                </button>
                <button
                  type="button"
                  onClick={() => updateField('frontPhotoData', vineyardEstateImg)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5] px-3 text-xs font-medium text-[#6B0F1A] hover:bg-[#FCE7E5] dark:border-[#47242A] dark:bg-[#261116] dark:text-[#F3B6BE] whitespace-nowrap shrink-0"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Use Courtyard Scene
                </button>
                {draft.frontPhotoData && (
                  <button
                    type="button"
                    onClick={() => updateField('frontPhotoData', null)}
                    className="inline-flex h-9 items-center rounded-lg border border-[#E5C28E]/70 px-3 text-xs text-[#6D3840] hover:text-[#2A080C] dark:border-[#47242A] dark:text-[#CBB0B4] whitespace-nowrap shrink-0"
                  >
                    Default
                  </button>
                )}
              </div>

              <div className="flex gap-2 pt-1">
                <div className="relative flex-1">
                  <Link2 className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#9D7076]" />
                  <input
                    type="url"
                    value={photoUrlInput}
                    onChange={(e) => setPhotoUrlInput(e.target.value)}
                    placeholder="Or paste photo URL (https://...)"
                    className="h-9 w-full rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5]/50 pr-2.5 pl-8 text-xs text-[#2A080C] placeholder:text-[#9D7076] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (photoUrlInput.trim()) {
                      updateField('frontPhotoData', photoUrlInput.trim());
                      setPhotoUrlInput('');
                    }
                  }}
                  className="h-9 rounded-lg border border-[#E5C28E]/70 bg-white px-3 text-xs font-medium text-[#2A080C] hover:bg-[#FFF5F5] dark:border-[#47242A] dark:bg-[#261116] dark:text-[#FAF2F2] whitespace-nowrap shrink-0"
                >
                  Apply
                </button>
              </div>
            </div>

            {/* Admin Venue Header Photo Controls */}
            <div className="mt-5 space-y-2.5 border-t border-[#F2DCDC] pt-4 dark:border-[#3B1E23]">
              <p className="text-xs font-medium text-[#4A1C23] dark:text-[#E7D4D7]">
                Venue Banner Photo (Dashboard)
              </p>
              <input
                ref={venueFileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  handleVenuePhotoUpload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => venueFileInputRef.current?.click()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5] px-3 text-xs font-medium text-[#2A080C] hover:bg-[#FCE7E5] dark:border-[#47242A] dark:bg-[#261116] dark:text-[#FAF2F2] whitespace-nowrap shrink-0"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload Venue Photo
                </button>
                {draft.venuePhotoData && (
                  <button
                    type="button"
                    onClick={() => updateField('venuePhotoData', null)}
                    className="inline-flex h-9 items-center rounded-lg border border-[#E5C28E]/70 px-3 text-xs text-[#6D3840] hover:text-[#2A080C] dark:border-[#47242A] dark:text-[#CBB0B4] whitespace-nowrap shrink-0"
                  >
                    Default
                  </button>
                )}
              </div>

              <div className="flex gap-2">
                <input
                  type="url"
                  value={venuePhotoUrlInput}
                  onChange={(e) => setVenuePhotoUrlInput(e.target.value)}
                  placeholder="Or paste venue photo URL..."
                  className="h-9 flex-1 rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5]/50 px-3 text-xs text-[#2A080C] placeholder:text-[#9D7076] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (venuePhotoUrlInput.trim()) {
                      updateField('venuePhotoData', venuePhotoUrlInput.trim());
                      setVenuePhotoUrlInput('');
                    }
                  }}
                  className="h-9 rounded-lg border border-[#E5C28E]/70 bg-white px-3 text-xs font-medium text-[#2A080C] hover:bg-[#FFF5F5] dark:border-[#47242A] dark:bg-[#261116] dark:text-[#FAF2F2] whitespace-nowrap shrink-0"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>

          {/* All Text Fields Quick Form */}
          <div className="rounded-xl border border-[#E5C28E]/55 bg-white p-5 dark:border-[#3B1E23] dark:bg-[#1C0D11]">
            <h3 className="font-serif text-xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
              Details Summary
            </h3>
            <div className="mt-3 space-y-2.5 text-xs">
              <div>
                <label className="mb-1 block text-[#6D3840] dark:text-[#CBB0B4]">Partners</label>
                <input
                  type="text"
                  value={draft.partnerNames}
                  onChange={(e) => updateField('partnerNames', e.target.value)}
                  className="h-9 w-full rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5]/50 px-3 text-xs text-[#2A080C] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[#6D3840] dark:text-[#CBB0B4]">When</label>
                  <input
                    type="text"
                    value={draft.eventDate}
                    onChange={(e) => updateField('eventDate', e.target.value)}
                    className="h-9 w-full rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5]/50 px-3 text-xs text-[#2A080C] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[#6D3840] dark:text-[#CBB0B4]">Where</label>
                  <input
                    type="text"
                    value={draft.venueName}
                    onChange={(e) => updateField('venueName', e.target.value)}
                    className="h-9 w-full rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5]/50 px-3 text-xs text-[#2A080C] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[#6D3840] dark:text-[#CBB0B4]">
                  City / Region
                </label>
                <input
                  type="text"
                  value={draft.venueLocation}
                  onChange={(e) => updateField('venueLocation', e.target.value)}
                  className="h-9 w-full rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5]/50 px-3 text-xs text-[#2A080C] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                />
              </div>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
