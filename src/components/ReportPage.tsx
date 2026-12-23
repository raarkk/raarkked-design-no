import { useState, useEffect, useCallback, useRef } from 'react';
import {
  AlertCircle,
  Send,
  CheckCircle2,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
  Moon,
  Sun,
  ImagePlus,
  Film,
  X,
  Paperclip,
  Loader2,
} from 'lucide-react';
import { formatPersonName, getUiCopy, type AppLanguage } from '../lib/i18n';
import { useGuestSession } from '../lib/guest-session-context';
import type {
  ReportAttachmentDTO,
  UserReportDTO,
  WeddingSettingsDTO,
} from '../types/wedding';
import { HamburgerMenu } from './HamburgerMenu';

interface ReportPageProps {
  settings: WeddingSettingsDTO;
  isDark: boolean;
  language: AppLanguage;
  onToggleTheme: () => void;
  onOpenHome: () => void;
  onOpenLogs: () => void;
  onOpenCredits: () => void;
  onOpenAdmin: () => void;
  guestName?: string;
  isDeveloper?: boolean;
  isAdmin?: boolean;
  adminToken?: string | null;
}

const MAX_ATTACHMENTS = 4;
const REPORT_VIDEO_CHUNK_SIZE = 3 * 1024 * 1024;
const MAX_REPORT_VIDEO_BYTES = 60 * 1024 * 1024;

function resizeReportImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxSide = 1440;
        let width = img.width;
        let height = img.height;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function getSafeVideoExt(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.mov')) return '.mov';
  if (lower.endsWith('.webm')) return '.webm';
  if (lower.endsWith('.m4v')) return '.m4v';
  if (lower.endsWith('.ogg')) return '.ogg';
  if (lower.endsWith('.3gp')) return '.3gp';
  return '.mp4';
}

export function ReportPage({
  settings,
  isDark,
  language,
  onToggleTheme,
  onOpenHome,
  onOpenLogs,
  onOpenCredits,
  onOpenAdmin,
  guestName: defaultGuestName,
  isDeveloper = false,
  isAdmin = false,
  adminToken = null,
}: ReportPageProps) {
  const copy = getUiCopy(language);
  const rp = copy.report;
  const { runtimeState, guestProfile, guestToken } = useGuestSession();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const canAccessQna = Boolean(
    (isAdmin && adminToken) ||
      (guestToken &&
        (isDeveloper ||
          guestProfile?.isDeveloper ||
          guestProfile?.isMonika ||
          guestProfile?.role === 'developer'))
  );

  const [reports, setReports] = useState<UserReportDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [category, setCategory] = useState<'bug' | 'user' | 'other'>('bug');
  const [subject, setSubject] = useState('');
  const [targetRef, setTargetRef] = useState('');
  const [details, setDetails] = useState('');
  const [reporterLabel, setReporterLabel] = useState(defaultGuestName || 'Wedding Guest');
  const [attachments, setAttachments] = useState<ReportAttachmentDTO[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [mediaUploadPct, setMediaUploadPct] = useState<number>(0);

  // Admin & Developer Q&A reply + lightbox state
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<Record<number, UserReportDTO['status']>>({});
  const [replyingId, setReplyingId] = useState<number | null>(null);
  const [qnaError, setQnaError] = useState<string | null>(null);
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);

  const fetchQnaReports = useCallback(async () => {
    if (!canAccessQna) return;
    try {
      setLoading(true);
      setQnaError(null);
      const headers: Record<string, string> = {};
      if (isAdmin && adminToken) {
        headers.Authorization = `Bearer ${adminToken}`;
      } else if (guestToken) {
        headers['x-guest-token'] = guestToken;
      }
      const res = await fetch('/api/reports', {
        cache: 'no-store',
        headers,
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.reports)) {
        setReports(data.reports);
      } else if (!res.ok) {
        setQnaError(data?.error || 'Could not load Q&A reports.');
      }
    } catch {
      // Ignore network failures on background refresh
    } finally {
      setLoading(false);
    }
  }, [adminToken, canAccessQna, guestToken, isAdmin]);

  useEffect(() => {
    if (canAccessQna) {
      void fetchQnaReports();
    } else {
      setReports([]);
    }
  }, [canAccessQna, fetchQnaReports]);

  const uploadReportVideoChunked = async (file: File): Promise<ReportAttachmentDTO> => {
    if (file.size > MAX_REPORT_VIDEO_BYTES) {
      throw new Error('Video attachment must be 60 MB or smaller.');
    }
    const ext = getSafeVideoExt(file.name);
    const totalChunks = Math.max(1, Math.ceil(file.size / REPORT_VIDEO_CHUNK_SIZE));
    if (totalChunks > 20) {
      throw new Error('Video attachment exceeds the maximum 20 upload chunks.');
    }
    const fileId = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`;

    for (let idx = 0; idx < totalChunks; idx += 1) {
      const start = idx * REPORT_VIDEO_CHUNK_SIZE;
      const end = Math.min(file.size, start + REPORT_VIDEO_CHUNK_SIZE);
      const slice = file.slice(start, end);
      const chunkUrl = `/api/reports/video-upload/chunk?fileId=${encodeURIComponent(
        fileId
      )}&chunkIndex=${idx}&totalChunks=${totalChunks}`;
      const res = await fetch(chunkUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: slice,
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error || 'Failed while uploading video chunk.');
      }
      setMediaUploadPct(Math.round(((idx + 1) / totalChunks) * 90));
    }

    const completeRes = await fetch('/api/reports/video-upload/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileId, totalChunks }),
    });
    const completeData = await completeRes.json();
    if (!completeRes.ok || !completeData?.mediaUrl) {
      throw new Error(completeData?.error || 'Failed to finalize report video upload.');
    }
    setMediaUploadPct(100);
    return {
      id: fileId,
      mediaType: 'video',
      mediaUrl: completeData.mediaUrl,
      mimeType: completeData.mimeType || file.type || 'video/mp4',
      name: file.name,
    };
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    const remainingSlots = MAX_ATTACHMENTS - attachments.length;
    if (remainingSlots <= 0) {
      setError(rp.maxFilesError);
      return;
    }

    const chosen = Array.from(fileList).slice(0, remainingSlots);
    if (fileList.length > remainingSlots) {
      setError(rp.maxFilesError);
    }

    try {
      setUploadingMedia(true);
      setMediaUploadPct(5);
      const added: ReportAttachmentDTO[] = [];

      for (const file of chosen) {
        if (file.type.startsWith('video/')) {
          const uploaded = await uploadReportVideoChunked(file);
          added.push(uploaded);
        } else if (file.type.startsWith('image/')) {
          const dataUrl = await resizeReportImage(file);
          added.push({
            id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            mediaType: 'image',
            dataUrl,
            mimeType: 'image/jpeg',
            name: file.name,
          });
        }
      }

      if (added.length > 0) {
        setAttachments((prev) => [...prev, ...added].slice(0, MAX_ATTACHMENTS));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not attach selected file.');
    } finally {
      setUploadingMedia(false);
      setMediaUploadPct(0);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingMedia) return;
    if (!subject.trim() || !details.trim()) {
      setError('Please provide both a subject and details for your report.');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);
      setSuccessMsg(null);

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (adminToken) {
        headers.Authorization = `Bearer ${adminToken}`;
      } else if (guestToken) {
        headers['x-guest-token'] = guestToken;
      }

      const res = await fetch('/api/reports', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          category,
          subject: subject.trim(),
          targetRef: targetRef.trim() || null,
          details: details.trim(),
          reporterLabel: reporterLabel.trim() || 'Wedding Guest',
          attachments,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit report.');
      }

      const refCode = data?.report?.reportCode ? ` (${data.report.reportCode})` : '';
      setSuccessMsg(`${rp.submittedPrefix}${refCode}. ${rp.submittedSuffix}`);
      setSubject('');
      setTargetRef('');
      setDetails('');
      setAttachments([]);
      if (canAccessQna) {
        void fetchQnaReports();
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendQnaReply = async (reportId: number) => {
    const replyText = (replyDrafts[reportId] ?? '').trim();
    const status = statusDrafts[reportId] || 'resolved';
    if (!replyText) {
      setQnaError('Please write a Q&A response before sending.');
      return;
    }

    try {
      setReplyingId(reportId);
      setQnaError(null);

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (isAdmin && adminToken) {
        headers.Authorization = `Bearer ${adminToken}`;
      } else if (guestToken) {
        headers['x-guest-token'] = guestToken;
      }

      const res = await fetch(`/api/reports/${reportId}/reply`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ adminReply: replyText, status }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to send Q&A reply.');
      }
      setReplyDrafts((prev) => ({ ...prev, [reportId]: '' }));
      void fetchQnaReports();
    } catch (err: any) {
      setQnaError(err?.message || 'Failed to send Q&A reply.');
    } finally {
      setReplyingId(null);
    }
  };

  const buildReportVideoSrc = (mediaUrl?: string) => {
    if (!mediaUrl) return '';
    if (isAdmin && adminToken) {
      return `${mediaUrl}?at=${encodeURIComponent(adminToken)}`;
    }
    if (guestToken) {
      return `${mediaUrl}?gt=${encodeURIComponent(guestToken)}`;
    }
    return mediaUrl;
  };

  return (
    <div className="min-h-screen bg-[#FFFFFF] px-4 pt-8 pb-28 text-[#2A080C] dark:bg-[#110709] dark:text-[#FAF2F2]">
      <div className="mx-auto max-w-3xl">
        <div className="jm-topbar mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <HamburgerMenu
              language={language}
              partnerNames={settings.partnerNames}
              activeRoute="report"
              onOpenHome={onOpenHome}
              onOpenLogs={onOpenLogs}
              onOpenCredits={onOpenCredits}
              onOpenAdmin={onOpenAdmin}
            />
            <span className="font-serif text-lg font-medium tracking-tight text-[#2A080C] dark:text-[#FAF2F2]">
              {rp.title}
            </span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? copy.common.lightModeAria : copy.common.darkModeAria}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5C28E]/60 bg-white px-3 text-xs font-medium text-[#2A080C] transition-colors hover:bg-[#FCE7E5]/65 dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#FAF2F2] dark:hover:bg-[#261116] whitespace-nowrap shrink-0"
            >
              {isDark ? (
                <Sun className="h-3.5 w-3.5 text-[#C49243]" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-[#6B0F1A]" />
              )}
            </button>
          </div>
        </div>

        {runtimeState?.disablePublicReports && (
          <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-200">
            <ShieldAlert className="mr-1.5 inline h-4 w-4" />
            {rp.pausedNotice}
          </div>
        )}

        <div className="mb-8 rounded-2xl border border-[#E5C28E]/55 bg-white p-6 shadow-sm dark:border-[#3B1E23] dark:bg-[#1C0D11]">
          <h1 className="text-2xl font-bold tracking-tight text-[#2A080C] dark:text-[#FAF2F2]">
            {rp.title}
          </h1>
          <p className="mt-1.5 text-sm text-[#6D3840] dark:text-[#CBB0B4]">
            {rp.subtitle}
          </p>

          {error && (
            <div className="mt-4 flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="mt-4 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#6D3840] dark:text-[#CBB0B4]">
                  {rp.categoryLabel}
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as 'bug' | 'user' | 'other')}
                  className="mt-1.5 w-full rounded-xl border border-[#E5C28E]/65 bg-white px-3.5 py-2.5 text-sm text-[#2A080C] shadow-xs focus:border-[#6B0F1A] focus:outline-hidden dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                >
                  <option value="bug">{rp.catBug}</option>
                  <option value="user">{rp.catUser}</option>
                  <option value="other">{rp.catOther}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#6D3840] dark:text-[#CBB0B4]">
                  {rp.nameLabel}
                </label>
                <input
                  type="text"
                  value={reporterLabel}
                  onChange={(e) => setReporterLabel(e.target.value)}
                  placeholder={copy.common.guestLabel}
                  className="mt-1.5 w-full rounded-xl border border-[#E5C28E]/65 bg-white px-3.5 py-2.5 text-sm text-[#2A080C] shadow-xs focus:border-[#6B0F1A] focus:outline-hidden dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#6D3840] dark:text-[#CBB0B4]">
                {rp.subjectLabel}
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={rp.subjectPlaceholder}
                required
                className="mt-1.5 w-full rounded-xl border border-[#E5C28E]/65 bg-white px-3.5 py-2.5 text-sm text-[#2A080C] shadow-xs focus:border-[#6B0F1A] focus:outline-hidden dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#6D3840] dark:text-[#CBB0B4]">
                {rp.targetRefLabel}
              </label>
              <input
                type="text"
                value={targetRef}
                onChange={(e) => setTargetRef(e.target.value)}
                placeholder={rp.targetRefPlaceholder}
                className="mt-1.5 w-full rounded-xl border border-[#E5C28E]/65 bg-white px-3.5 py-2.5 text-sm text-[#2A080C] shadow-xs focus:border-[#6B0F1A] focus:outline-hidden dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#6D3840] dark:text-[#CBB0B4]">
                {rp.detailsLabel}
              </label>
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                rows={4}
                placeholder={rp.detailsPlaceholder}
                required
                className="mt-1.5 w-full rounded-xl border border-[#E5C28E]/65 bg-white p-3.5 text-sm text-[#2A080C] shadow-xs focus:border-[#6B0F1A] focus:outline-hidden dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
              />
            </div>

            {/* Optional · Recommended Add Videos/Pictures Section */}
            <div className="rounded-xl border border-dashed border-[#E5C28E]/70 bg-[#FFF5F5] p-4 dark:border-[#47242A] dark:bg-[#261116]">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#6B0F1A] dark:text-[#F3B6BE]">
                    <Paperclip className="h-3.5 w-3.5" />
                    <span>{rp.attachmentsLabel}</span>
                  </p>
                  <p className="mt-1 text-xs text-[#6D3840] dark:text-[#CBB0B4]">
                    {rp.attachmentsHint}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,video/*"
                    multiple
                    onChange={(e) => void handleFilesSelected(e.target.files)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingMedia || attachments.length >= MAX_ATTACHMENTS}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#6B0F1A]/35 bg-white px-3.5 text-xs font-semibold text-[#6B0F1A] transition-colors hover:bg-[#FCE7E5] disabled:opacity-50 dark:border-[#F3B6BE]/35 dark:bg-[#1C0D11] dark:text-[#F3B6BE] dark:hover:bg-[#32171D] whitespace-nowrap shrink-0"
                  >
                    {uploadingMedia ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ImagePlus className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {uploadingMedia
                        ? `${rp.uploadingMedia} ${mediaUploadPct}%`
                        : rp.addMediaBtn}
                    </span>
                  </button>
                </div>
              </div>

              {attachments.length > 0 && (
                <div className="mt-3.5 space-y-2">
                  <p className="font-mono text-[11px] text-[#6D3840] dark:text-[#CBB0B4]">
                    {attachments.length} / {MAX_ATTACHMENTS} {rp.attachmentsCount}
                  </p>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {attachments.map((att) => (
                      <div
                        key={att.id}
                        className="group relative overflow-hidden rounded-lg border border-[#E5C28E]/60 bg-white dark:border-[#47242A] dark:bg-[#1C0D11]"
                      >
                        {att.mediaType === 'image' && att.dataUrl ? (
                          <img
                            src={att.dataUrl}
                            alt={att.name || 'Attachment preview'}
                            className="h-24 w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-24 w-full flex-col items-center justify-center gap-1 px-2 text-center text-[#6B0F1A] dark:text-[#F3B6BE]">
                            <Film className="h-5 w-5" />
                            <span className="line-clamp-2 text-[10px] font-medium">
                              {att.name || 'Video clip'}
                            </span>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                          }
                          aria-label={rp.removeAttachment}
                          className="absolute top-1 right-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={submitting || uploadingMedia}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#6B0F1A] px-5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#520B13] disabled:opacity-50 dark:bg-[#D47A84] dark:text-[#110709] dark:hover:bg-[#E0929B] whitespace-nowrap shrink-0"
              >
                <Send className="h-4 w-4" />
                <span>{submitting ? rp.submittingBtn : rp.submitBtn}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Restricted Q&A Section: Visible ONLY to Authenticated Admins and Developers */}
        {canAccessQna && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5C28E]/45 pb-3 dark:border-[#3B1E23]">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#6B0F1A] dark:text-[#F3B6BE]" />
                <h2 className="text-lg font-bold text-[#2A080C] dark:text-[#FAF2F2]">
                  {rp.qnaHeading} ({reports.length})
                </h2>
              </div>
              <span className="font-mono text-xs text-[#6D3840] dark:text-[#CBB0B4]">
                {rp.qnaRestricted}
              </span>
            </div>

            {qnaError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                {qnaError}
              </div>
            )}

            {loading ? (
              <div className="py-8 text-center text-sm text-[#6D3840] dark:text-[#CBB0B4]">{rp.qnaLoading}</div>
            ) : reports.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#E5C28E]/60 p-8 text-center text-sm text-[#6D3840] dark:border-[#3B1E23] dark:text-[#CBB0B4]">
                {rp.qnaEmpty}
              </div>
            ) : (
              reports.map((r) => (
                <div
                  key={r.id}
                  className="rounded-2xl border border-[#E5C28E]/55 bg-white p-5 shadow-xs dark:border-[#3B1E23] dark:bg-[#1C0D11]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6D3840] dark:text-[#CBB0B4]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-[#6B0F1A] dark:text-[#F3B6BE]">
                        {r.reportCode}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="uppercase">{r.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {rp.byLabel} {formatPersonName(r.reporterLabel, language)}
                      </span>
                      {r.targetRef && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{r.targetRef}</span>
                        </>
                      )}
                    </div>
                    <span
                      className={`font-mono uppercase ${
                        r.status === 'false_report'
                          ? 'font-semibold text-amber-700 dark:text-amber-300'
                          : 'text-[#6D3840] dark:text-[#CBB0B4]'
                      }`}
                    >
                      {r.status === 'false_report' ? rp.statusFalseReport : r.status}
                    </span>
                  </div>

                  <h3 className="mt-2.5 text-base font-bold text-[#2A080C] dark:text-[#FAF2F2]">
                    {r.subject}
                  </h3>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-[#6D3840] dark:text-[#CBB0B4]">
                    {r.details}
                  </p>

                  {r.attachments && r.attachments.length > 0 && (
                    <div className="mt-4 space-y-2 border-t border-[#E5C28E]/40 pt-3 dark:border-[#3B1E23]">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B0F1A] dark:text-[#F3B6BE]">
                        {rp.qnaAttachmentsLabel} ({r.attachments.length})
                      </p>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {r.attachments.map((att) =>
                          att.mediaType === 'image' && att.dataUrl ? (
                            <button
                              key={att.id}
                              type="button"
                              onClick={() => setZoomedImageUrl(att.dataUrl || null)}
                              className="overflow-hidden rounded-lg border border-[#E5C28E]/55 bg-[#FFF5F5] text-left transition-opacity hover:opacity-90 dark:border-[#3B1E23] dark:bg-[#110709]"
                            >
                              <img
                                src={att.dataUrl}
                                alt={att.name || 'Report screenshot'}
                                className="h-44 w-full object-cover"
                              />
                            </button>
                          ) : att.mediaUrl ? (
                            <div
                              key={att.id}
                              className="overflow-hidden rounded-lg border border-[#E5C28E]/55 bg-black dark:border-[#3B1E23]"
                            >
                              <video
                                controls
                                preload="metadata"
                                playsInline
                                src={buildReportVideoSrc(att.mediaUrl)}
                                className="h-44 w-full object-contain"
                              />
                            </div>
                          ) : null
                        )}
                      </div>
                    </div>
                  )}

                  <p className="mt-2 font-mono text-[11px] text-[#6D3840] tabular-nums dark:text-[#CBB0B4]">
                    {new Date(r.createdAt).toLocaleString()}
                  </p>

                  {r.adminReply && (
                    <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900/40 dark:bg-emerald-950/20">
                      <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                        <MessageSquare className="h-4 w-4" />
                        <span>
                          {rp.qnaOfficialResponse}{' '}
                          {r.repliedAt ? `(${new Date(r.repliedAt).toLocaleString()})` : ''}
                        </span>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap text-sm text-emerald-900 dark:text-emerald-200">
                        {r.adminReply}
                      </p>
                    </div>
                  )}

                  <div className="mt-4 flex flex-col gap-2.5 border-t border-[#E5C28E]/40 pt-4 sm:flex-row sm:items-center dark:border-[#3B1E23]">
                    <select
                      aria-label={`Status for ${r.reportCode}`}
                      value={statusDrafts[r.id] || r.status}
                      onChange={(e) =>
                        setStatusDrafts((prev) => ({
                          ...prev,
                          [r.id]: e.target.value as UserReportDTO['status'],
                        }))
                      }
                      className="h-9 rounded-lg border border-[#E5C28E]/60 bg-white px-3 text-xs text-[#2A080C] dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                    >
                      <option value="open">{rp.statusOpen}</option>
                      <option value="reviewing">{rp.statusReviewing}</option>
                      <option value="resolved">{rp.statusResolved}</option>
                      <option value="dismissed">{rp.statusDismissed}</option>
                      <option value="false_report">{rp.statusFalseReport}</option>
                    </select>

                    <input
                      type="text"
                      value={replyDrafts[r.id] ?? r.adminReply ?? ''}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))
                      }
                      placeholder={rp.qnaReplyPlaceholder}
                      className="h-9 flex-1 rounded-lg border border-[#E5C28E]/60 bg-white px-3.5 text-xs text-[#2A080C] dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                    />

                    <button
                      type="button"
                      disabled={replyingId === r.id}
                      onClick={() => void handleSendQnaReply(r.id)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#6B0F1A] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#520B13] disabled:opacity-60 dark:bg-[#D47A84] dark:text-[#110709] whitespace-nowrap shrink-0"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>{replyingId === r.id ? rp.qnaSending : rp.qnaReplyBtn}</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Image Lightbox Modal for Q&A Screenshots */}
      {zoomedImageUrl && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomedImageUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
        >
          <button
            type="button"
            onClick={() => setZoomedImageUrl(null)}
            aria-label={copy.common.close}
            className="fixed top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={zoomedImageUrl}
            alt="Zoomed report attachment"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] max-w-[95vw] rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
