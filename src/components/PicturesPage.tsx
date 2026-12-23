import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Film,
  Flag,
  Image as ImageIcon,
  Images,
  Lock,
  MessageCircle,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useGuestSession } from '../lib/guest-session-context';
import { formatPersonName, getUiCopy } from '../lib/i18n';
import { compressImageFileToDataUrl } from '../lib/image-upload';
import { acquireScrollLock, releaseScrollLock } from '../lib/scroll-lock';
import type {
  PictureMediaItemDTO,
  PicturesFeedResponse,
  PictureScanResponse,
  WeddingPictureDTO,
  WeddingSettingsDTO,
} from '../types/wedding';
import { HamburgerMenu } from './HamburgerMenu';
import { PortalFooter } from './PortalFooter';
import { PostCountAvatar } from './PostCountAvatar';

interface PicturesPageProps {
  settings: WeddingSettingsDTO;
  isDark: boolean;
  adminToken: string | null;
  onToggleTheme: () => void;
  onOpenHome: () => void;
  onOpenLogs: () => void;
  onOpenCredits: () => void;
  onOpenAdmin: () => void;
}

type FeedFilter = 'all' | 'collages' | 'photos' | 'videos' | 'mine';

interface StagedMediaDraft {
  localId: string;
  mediaType: 'image' | 'video';
  fileName: string;
  imageData: string;
  mediaUrl: string | null;
  mimeType: string;
  durationSeconds: number | null;
  scanFrames: string[];
  uploading?: boolean;
}

const REACTION_EMOJIS = ['❤️', '🎉', '👏', '😂', '😍'] as const;
const MAX_COLLAGE_ITEMS = 10;
const CHUNK_SIZE_BYTES = 2 * 1024 * 1024;
const MAX_BLOB_FALLBACK_BYTES = 45 * 1024 * 1024;

function formatDuration(sec: number | null | undefined): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '0:00';
  const mins = Math.floor(sec / 60);
  const rem = Math.floor(sec % 60);
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function formatPostDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

async function extractVideoKeyframes(file: File): Promise<{
  posterDataUrl: string;
  scanFrames: string[];
  durationSeconds: number | null;
}> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.src = objectUrl;

    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Video metadata timeout.')), 12000);
      video.onloadeddata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Could not decode video preview frame.'));
      };
    });

    const duration =
      Number.isFinite(video.duration) && video.duration > 0 ? Math.round(video.duration) : null;
    const targetTimes =
      duration && duration >= 3 ? [0.15, Math.min(duration - 0.3, duration * 0.5)] : [0.1];

    const frames: string[] = [];
    const canvas = document.createElement('canvas');
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 360;
    const scale = Math.min(1, 720 / Math.max(vw, vh));
    canvas.width = Math.max(1, Math.round(vw * scale));
    canvas.height = Math.max(1, Math.round(vh * scale));
    const ctx = canvas.getContext('2d');

    for (const time of targetTimes) {
      if (!ctx) break;
      await new Promise<void>((resolve) => {
        const done = () => {
          try {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            frames.push(canvas.toDataURL('image/jpeg', 0.78));
          } catch {
            // Ignore frame capture glitch
          }
          resolve();
        };
        if (Math.abs(video.currentTime - time) < 0.05) {
          done();
          return;
        }
        const timer = window.setTimeout(done, 1500);
        video.onseeked = () => {
          window.clearTimeout(timer);
          done();
        };
        try {
          video.currentTime = time;
        } catch {
          window.clearTimeout(timer);
          done();
        }
      });
    }

    if (frames.length === 0 && ctx) {
      ctx.fillStyle = '#2A080C';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      frames.push(canvas.toDataURL('image/jpeg', 0.78));
    }

    return {
      posterDataUrl: frames[0],
      scanFrames: frames,
      durationSeconds: duration,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function PicturesPage({
  settings,
  isDark,
  adminToken,
  onToggleTheme,
  onOpenHome,
  onOpenLogs,
  onOpenCredits,
  onOpenAdmin,
}: PicturesPageProps) {
  const { guestProfile, guestToken, runtimeState, openAvatarModal } = useGuestSession();
  const copy = getUiCopy('en');
  const picCopy = copy.pictures;

  const [feed, setFeed] = useState<PicturesFeedResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [authBlocked, setAuthBlocked] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);

  // Studio state
  const [studioOpen, setStudioOpen] = useState(false);
  const [sourceType, setSourceType] = useState<'camera' | 'files'>('files');
  const [stagedItems, setStagedItems] = useState<StagedMediaDraft[]>([]);
  const [captionInput, setCaptionInput] = useState('');
  const [scanningGuardian, setScanningGuardian] = useState(false);
  const [guardianToken, setGuardianToken] = useState<string | null>(null);
  const [guardianReadyNote, setGuardianReadyNote] = useState<string | null>(null);
  const [guardianBlockedMsg, setGuardianBlockedMsg] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [studioStatusMsg, setStudioStatusMsg] = useState<string | null>(null);

  // Feed search, filters & post actions
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [expandedCaptions, setExpandedCaptions] = useState<Record<number, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<number, string>>({});
  const [sendingCommentId, setSendingCommentId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingPostId, setDeletingPostId] = useState<number | null>(null);

  // Report post modal
  const [reportingPost, setReportingPost] = useState<WeddingPictureDTO | null>(null);
  const [reportReason, setReportReason] = useState<string>(copy.postFlag.reasons.inappropriate);
  const [reportDetails, setReportDetails] = useState('');
  const [sendingReport, setSendingReport] = useState(false);
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);

  // Lightbox carousel modal
  const [lightboxPost, setLightboxPost] = useState<WeddingPictureDTO | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [lightboxCommentsOpen, setLightboxCommentsOpen] = useState(false);
  const [videoDiagError, setVideoDiagError] = useState<string | null>(null);
  const [videoBlobUrl, setVideoBlobUrl] = useState<string | null>(null);
  const [videoBlobLoading, setVideoBlobLoading] = useState(false);
  const [videoReloadNonce, setVideoReloadNonce] = useState(0);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const filesInputRef = useRef<HTMLInputElement | null>(null);

  const buildAuthHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {};
    if (guestToken) headers['x-guest-token'] = guestToken;
    if (adminToken) headers.Authorization = `Bearer ${adminToken}`;
    return headers;
  }, [guestToken, adminToken]);

  const buildStreamUrl = useCallback(
    (rawUrl: string | null | undefined): string | null => {
      if (!rawUrl) return null;
      const params = new URLSearchParams();
      if (guestToken) params.set('gt', guestToken);
      else if (adminToken) params.set('at', adminToken);
      const qs = params.toString();
      return qs ? `${rawUrl}?${qs}` : rawUrl;
    },
    [guestToken, adminToken]
  );

  const fetchFeed = useCallback(
    async (silent = false) => {
      if (!guestToken && !adminToken) {
        setAuthBlocked(true);
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      setFeedError(null);
      try {
        const res = await fetch('/api/pictures', {
          cache: 'no-store',
          headers: buildAuthHeaders(),
        });
        const data = (await res.json().catch(() => null)) as
          | (PicturesFeedResponse & { error?: string })
          | null;

        if (res.status === 401 || data?.authRequired) {
          setAuthBlocked(true);
          setFeed(data);
          return;
        }
        if (!res.ok || !data) {
          throw new Error(data?.error || 'Unable to load Posts & Images.');
        }
        setAuthBlocked(false);
        setFeed(data);
        setLightboxPost((curr) =>
          curr ? data.pictures.find((p) => p.id === curr.id) ?? curr : null
        );
      } catch (err) {
        setFeedError(err instanceof Error ? err.message : 'Unable to load Posts & Images.');
      } finally {
        setLoading(false);
      }
    },
    [guestToken, adminToken, buildAuthHeaders]
  );

  useEffect(() => {
    void fetchFeed();
  }, [fetchFeed]);

  // Real-time WebSocket updates for new posts, reactions, comments, and deletions
  useEffect(() => {
    if (!guestToken && !adminToken) return;
    let active = true;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (!active) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${protocol}//${window.location.host}/ws/public`);
      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as { type?: string };
          if (parsed.type === 'pictures:updated' && active) {
            void fetchFeed(true);
          }
        } catch {
          // Ignore malformed WS messages
        }
      };
      ws.onclose = () => {
        if (!active) return;
        reconnectTimer = window.setTimeout(connect, 4500);
      };
    };

    connect();
    return () => {
      active = false;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [guestToken, adminToken, fetchFeed]);

  // Lightbox keyboard & scroll lock handling
  useEffect(() => {
    if (!lightboxPost || typeof document === 'undefined') return;
    acquireScrollLock('pictures-lightbox');

    const total = lightboxPost.mediaItems.length;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxPost(null);
      } else if (e.key === 'ArrowRight' && total > 1) {
        setLightboxIndex((prev) => (prev + 1) % total);
      } else if (e.key === 'ArrowLeft' && total > 1) {
        setLightboxIndex((prev) => (prev - 1 + total) % total);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      releaseScrollLock('pictures-lightbox');
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [lightboxPost]);

  // Reset per-slide video error / blob URL on slide change
  useEffect(() => {
    setVideoDiagError(null);
    setVideoBlobLoading(false);
    setVideoBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, [lightboxPost?.id, lightboxIndex, videoReloadNonce]);

  const isStaff = Boolean(
    adminToken ||
      guestProfile?.isDeveloper ||
      guestProfile?.isMonika ||
      guestProfile?.role === 'developer'
  );
  const uploadFrozen = Boolean(runtimeState?.pictureUploadFreeze && !isStaff);

  const runGuardianScan = async (itemsToScan: StagedMediaDraft[], caption: string) => {
    const scanImages = itemsToScan
      .flatMap((item) => (item.scanFrames.length > 0 ? item.scanFrames : [item.imageData]))
      .slice(0, 16);

    if (scanImages.length === 0) return;

    setScanningGuardian(true);
    setGuardianBlockedMsg(null);
    setGuardianReadyNote(null);
    setGuardianToken(null);

    try {
      const res = await fetch('/api/pictures/scan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(),
        },
        body: JSON.stringify({
          scanImages,
          caption: caption.trim(),
          hasVideos: itemsToScan.some((i) => i.mediaType === 'video'),
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | (PictureScanResponse & { error?: string; blockedByGuardian?: boolean })
        | null;

      if (res.status === 401) {
        setAuthBlocked(true);
        return;
      }
      if (!res.ok || !data?.readyToPost) {
        setGuardianBlockedMsg(
          data?.error || 'Guardian flagged this selection. Please choose another photo or video.'
        );
        return;
      }
      setGuardianToken(data.guardianToken);
      setGuardianReadyNote(data.guardian?.reason || picCopy.readyToPostBody);
    } catch {
      setGuardianBlockedMsg('Unable to complete safety scan right now. Tap Retry Guardian Scan.');
    } finally {
      setScanningGuardian(false);
    }
  };

  const uploadVideoInChunks = async (file: File): Promise<{ mediaUrl: string; mimeType: string }> => {
    const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE_BYTES));
    const initRes = await fetch('/api/pictures/video-upload/init', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...buildAuthHeaders(),
      },
      body: JSON.stringify({
        mimeType: file.type || 'video/mp4',
        fileName: file.name,
        totalBytes: file.size,
        totalChunks,
      }),
    });
    const initData = await initRes.json().catch(() => null);
    if (!initRes.ok || !initData?.fileId) {
      throw new Error(initData?.error || 'Unable to start video upload.');
    }

    const fileId: string = initData.fileId;
    const indices = Array.from({ length: totalChunks }, (_, idx) => idx);
    const concurrency = 3;

    for (let offset = 0; offset < indices.length; offset += concurrency) {
      const batch = indices.slice(offset, offset + concurrency);
      await Promise.all(
        batch.map(async (chunkIndex) => {
          const start = chunkIndex * CHUNK_SIZE_BYTES;
          const end = Math.min(file.size, start + CHUNK_SIZE_BYTES);
          const slice = file.slice(start, end);
          const chunkRes = await fetch(
            `/api/pictures/video-upload/chunk?fileId=${encodeURIComponent(fileId)}&chunkIndex=${chunkIndex}&totalChunks=${totalChunks}`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/octet-stream',
                ...buildAuthHeaders(),
              },
              body: slice,
            }
          );
          if (!chunkRes.ok) {
            const errJson = await chunkRes.json().catch(() => null);
            throw new Error(errJson?.error || `Failed uploading video chunk ${chunkIndex + 1}.`);
          }
        })
      );
    }

    const completeRes = await fetch('/api/pictures/video-upload/complete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...buildAuthHeaders(),
      },
      body: JSON.stringify({ fileId, totalChunks }),
    });
    const completeData = await completeRes.json().catch(() => null);
    if (!completeRes.ok || !completeData?.mediaUrl) {
      throw new Error(completeData?.error || 'Unable to finalize video upload.');
    }

    return {
      mediaUrl: completeData.mediaUrl,
      mimeType: completeData.mimeType || file.type || 'video/mp4',
    };
  };

  const handleSelectFiles = async (
    e: ChangeEvent<HTMLInputElement>,
    origin: 'camera' | 'files'
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setSourceType(origin);
    setStudioStatusMsg(null);
    setGuardianBlockedMsg(null);
    setGuardianReadyNote(null);
    setGuardianToken(null);

    const remainingSlots = MAX_COLLAGE_ITEMS - stagedItems.length;
    if (remainingSlots <= 0) {
      setStudioStatusMsg(`Maximum ${MAX_COLLAGE_ITEMS} items per collage reached.`);
      return;
    }
    const chosen = files.slice(0, remainingSlots);
    const addedDrafts: StagedMediaDraft[] = [];

    for (const file of chosen) {
      const localId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      if (file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v|ogg|3gp)$/i.test(file.name)) {
        try {
          setStudioStatusMsg(picCopy.uploadingVideo);
          const { posterDataUrl, scanFrames, durationSeconds } = await extractVideoKeyframes(file);
          const uploaded = await uploadVideoInChunks(file);
          addedDrafts.push({
            localId,
            mediaType: 'video',
            fileName: file.name,
            imageData: posterDataUrl,
            mediaUrl: uploaded.mediaUrl,
            mimeType: uploaded.mimeType,
            durationSeconds,
            scanFrames,
          });
        } catch (err) {
          setStudioStatusMsg(
            err instanceof Error ? err.message : 'Unable to process selected video.'
          );
        }
      } else if (file.type.startsWith('image/')) {
        try {
          const dataUrl = await compressImageFileToDataUrl(file, 1400, 0.84);
          addedDrafts.push({
            localId,
            mediaType: 'image',
            fileName: file.name,
            imageData: dataUrl,
            mediaUrl: null,
            mimeType: 'image/jpeg',
            durationSeconds: null,
            scanFrames: [dataUrl],
          });
        } catch (err) {
          setStudioStatusMsg(err instanceof Error ? err.message : 'Could not prepare image.');
        }
      }
    }

    if (addedDrafts.length > 0) {
      const merged = [...stagedItems, ...addedDrafts].slice(0, MAX_COLLAGE_ITEMS);
      setStagedItems(merged);
      setStudioStatusMsg(null);
      await runGuardianScan(merged, captionInput);
    }
  };

  const handleRemoveStagedItem = async (localId: string) => {
    const next = stagedItems.filter((item) => item.localId !== localId);
    setStagedItems(next);
    setGuardianToken(null);
    setGuardianReadyNote(null);
    setGuardianBlockedMsg(null);
    if (next.length > 0) {
      await runGuardianScan(next, captionInput);
    }
  };

  const handlePublishPost = async (e: FormEvent) => {
    e.preventDefault();
    if (stagedItems.length === 0) return;

    setPublishing(true);
    setStudioStatusMsg(null);
    setGuardianBlockedMsg(null);

    try {
      const scanImages = stagedItems
        .flatMap((item) => (item.scanFrames.length > 0 ? item.scanFrames : [item.imageData]))
        .slice(0, 16);

      const res = await fetch('/api/pictures', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(),
        },
        body: JSON.stringify({
          caption: captionInput.trim(),
          sourceType,
          guardianToken: guardianToken || undefined,
          scanImages,
          mediaItems: stagedItems.map((item) => ({
            mediaType: item.mediaType,
            imageData: item.imageData,
            mediaUrl: item.mediaUrl,
            mimeType: item.mimeType,
            durationSeconds: item.durationSeconds,
            scanFrames: item.scanFrames,
          })),
        }),
      });

      const data = await res.json().catch(() => null);
      if (res.status === 401) {
        setAuthBlocked(true);
        return;
      }
      if (!res.ok) {
        if (data?.blockedByGuardian) {
          setGuardianBlockedMsg(data.error || picCopy.guardianBlockedTitle);
        } else {
          setStudioStatusMsg(data?.error || picCopy.uploadError);
        }
        return;
      }

      setStagedItems([]);
      setCaptionInput('');
      setGuardianToken(null);
      setGuardianReadyNote(null);
      setGuardianBlockedMsg(null);
      setStudioStatusMsg(picCopy.uploadSuccess);
      setStudioOpen(false);
      await fetchFeed(true);
    } catch {
      setStudioStatusMsg(picCopy.uploadError);
    } finally {
      setPublishing(false);
    }
  };

  const handleToggleReaction = async (pictureId: number, emoji: string) => {
    try {
      const res = await fetch(`/api/pictures/${pictureId}/reactions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(),
        },
        body: JSON.stringify({ emoji }),
      });
      if (res.status === 401) {
        setAuthBlocked(true);
        return;
      }
      if (res.ok) {
        await fetchFeed(true);
      }
    } catch {
      // Ignore transient reaction failure
    }
  };

  const handleSendComment = async (pictureId: number, e: FormEvent) => {
    e.preventDefault();
    const msg = (commentDrafts[pictureId] || '').trim();
    if (!msg) return;

    setSendingCommentId(pictureId);
    try {
      const res = await fetch(`/api/pictures/${pictureId}/comments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(),
        },
        body: JSON.stringify({ message: msg }),
      });
      if (res.status === 401) {
        setAuthBlocked(true);
        return;
      }
      if (res.ok) {
        setCommentDrafts((prev) => ({ ...prev, [pictureId]: '' }));
        await fetchFeed(true);
      }
    } finally {
      setSendingCommentId(null);
    }
  };

  const handleDeletePost = async (pictureId: number) => {
    setDeletingPostId(pictureId);
    try {
      const res = await fetch(`/api/pictures/${pictureId}`, {
        method: 'DELETE',
        headers: buildAuthHeaders(),
      });
      if (res.ok) {
        setConfirmDeleteId(null);
        if (lightboxPost?.id === pictureId) setLightboxPost(null);
        await fetchFeed(true);
      }
    } finally {
      setDeletingPostId(null);
    }
  };

  const handleDeleteComment = async (pictureId: number, commentId: number) => {
    if (!adminToken && !guestProfile?.isMonika) return;
    try {
      const res = await fetch(`/api/pictures/${pictureId}/comments/${commentId}`, {
        method: 'DELETE',
        headers: buildAuthHeaders(),
      });
      if (res.ok) {
        await fetchFeed(true);
      }
    } catch {
      // ignore
    }
  };

  const handleSubmitPostReport = async (e: FormEvent) => {
    e.preventDefault();
    if (!reportingPost) return;
    setSendingReport(true);
    setReportFeedback(null);
    try {
      const details = reportDetails.trim() || `Reported Post #${reportingPost.id} (${reportReason}).`;
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(),
        },
        body: JSON.stringify({
          category: 'user',
          subject: `Gallery Post #${reportingPost.id}: ${reportReason}`,
          targetRef: `Post #${reportingPost.id}`,
          details,
          reporterLabel: guestProfile?.isMonika
            ? 'Wedding Guest'
            : guestProfile?.isDeveloper
              ? 'Developer'
              : guestProfile?.fullName || (adminToken ? 'Admin Organizer' : 'Wedding Guest'),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setReportFeedback(data?.error || copy.postFlag.errorMsg);
        return;
      }
      setReportFeedback(copy.postFlag.successMsg);
      setReportDetails('');
      window.setTimeout(() => {
        setReportingPost(null);
        setReportFeedback(null);
      }, 1200);
    } catch {
      setReportFeedback(copy.postFlag.errorMsg);
    } finally {
      setSendingReport(false);
    }
  };

  const handleVideoPlaybackError = async (item: PictureMediaItemDTO) => {
    const streamUrl = buildStreamUrl(item.mediaUrl);
    if (!streamUrl) {
      setVideoDiagError(picCopy.videoMissingUrl);
      return;
    }

    try {
      const headRes = await fetch(streamUrl, { method: 'HEAD', cache: 'no-store' });
      if (headRes.status === 401) {
        setVideoDiagError(picCopy.videoSessionExpired);
        return;
      }
      if (headRes.status === 403) {
        setVideoDiagError(picCopy.galleryLocked);
        return;
      }
      if (headRes.status === 404) {
        setVideoDiagError(picCopy.videoUnavailable);
        return;
      }

      const len = Number(headRes.headers.get('Content-Length') || 0);
      if (headRes.ok && len > 0 && len <= MAX_BLOB_FALLBACK_BYTES && !videoBlobUrl) {
        setVideoBlobLoading(true);
        const fullRes = await fetch(streamUrl, { cache: 'no-store' });
        if (fullRes.ok) {
          const blob = await fullRes.blob();
          const objUrl = URL.createObjectURL(blob);
          setVideoBlobUrl(objUrl);
          setVideoDiagError(null);
          return;
        }
      }
      setVideoDiagError(picCopy.videoFormatError);
    } catch {
      setVideoDiagError(picCopy.videoFormatError);
    } finally {
      setVideoBlobLoading(false);
    }
  };

  const filteredPictures = useMemo(() => {
    const list = feed?.pictures || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((post) => {
      if (filter === 'collages' && post.mediaItems.length < 2) return false;
      if (filter === 'photos' && !post.mediaItems.every((m) => m.mediaType === 'image'))
        return false;
      if (filter === 'videos' && !post.mediaItems.some((m) => m.mediaType === 'video'))
        return false;
      if (filter === 'mine' && !post.canDelete) return false;
      if (!q) return true;
      const inCaption = (post.caption || '').toLowerCase().includes(q);
      const inComments = post.comments.some((c) => c.message.toLowerCase().includes(q));
      const inMediaType = post.mediaItems.some((m) => m.mediaType.toLowerCase().includes(q));
      return inCaption || inComments || inMediaType;
    });
  }, [feed?.pictures, filter, searchQuery]);

  const spotlightPost =
    filteredPictures.length > 0 && !searchQuery.trim() && filter === 'all'
      ? filteredPictures[0]
      : null;
  const masonryPosts = spotlightPost ? filteredPictures.slice(1) : filteredPictures;

  const openLightboxAt = (post: WeddingPictureDTO, index = 0) => {
    setLightboxPost(post);
    setLightboxIndex(Math.max(0, Math.min(index, Math.max(0, post.mediaItems.length - 1))));
    setLightboxCommentsOpen(false);
  };

  const renderMediaCollage = (post: WeddingPictureDTO, isSpotlight = false) => {
    const items = post.mediaItems;
    const count = items.length;

    const renderTile = (
      item: PictureMediaItemDTO,
      idx: number,
      aspectClass: string,
      extraOverlay?: string
    ) => (
      <button
        key={`${post.id}-${item.id}-${idx}`}
        type="button"
        onClick={() => openLightboxAt(post, idx)}
        className={`group relative w-full overflow-hidden rounded-xl border border-[#E5C28E]/45 bg-[#FFF5F5] text-left dark:border-[#3B1E23] dark:bg-[#160A0D] ${aspectClass}`}
      >
        <img
          src={item.imageData}
          alt={post.caption || 'Wedding moment'}
          className={`h-full w-full transition-transform duration-500 group-hover:scale-[1.02] ${
            count === 1 ? 'max-h-[540px] object-contain bg-[#FAF2F2] dark:bg-[#110709]' : 'object-cover'
          }`}
        />
        {item.mediaType === 'video' && (
          <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-md bg-black/75 px-2 py-0.5 font-mono text-[10px] font-semibold text-white">
            <Film className="h-3 w-3" />
            <span>{formatDuration(item.durationSeconds)}</span>
          </span>
        )}
        {extraOverlay && (
          <span className="absolute inset-0 flex items-center justify-center bg-black/55 font-serif text-2xl font-semibold text-white">
            {extraOverlay}
          </span>
        )}
      </button>
    );

    if (count === 1) {
      return renderTile(items[0], 0, isSpotlight ? 'min-h-[260px]' : 'min-h-[200px]');
    }

    if (count === 2) {
      return (
        <div className="grid grid-cols-2 gap-2">
          {items.map((item, idx) => renderTile(item, idx, 'aspect-[4/5]'))}
        </div>
      );
    }

    if (count === 3) {
      return (
        <div className="grid grid-cols-2 gap-2">
          <div className="col-span-2">{renderTile(items[0], 0, 'aspect-[16/10]')}</div>
          {renderTile(items[1], 1, 'aspect-square')}
          {renderTile(items[2], 2, 'aspect-square')}
        </div>
      );
    }

    const extraCount = count > 4 ? `+${count - 4}` : undefined;
    return (
      <div className="grid grid-cols-2 gap-2">
        {items
          .slice(0, 4)
          .map((item, idx) =>
            renderTile(item, idx, 'aspect-square', idx === 3 ? extraCount : undefined)
          )}
      </div>
    );
  };

  const renderPostCard = (post: WeddingPictureDTO, isSpotlight = false) => {
    const isExpanded = Boolean(expandedCaptions[post.id]);
    const caption = post.caption || '';
    const isLongCaption = caption.length > 140;
    const shownCaption = isLongCaption && !isExpanded ? `${caption.slice(0, 140)}…` : caption;
    const draftMsg = commentDrafts[post.id] || '';
    const totalComments = post.comments.length;

    return (
      <article
        key={post.id}
        className={`flex flex-col overflow-hidden rounded-2xl border bg-white p-5 transition-colors dark:bg-[#1C0D11] ${
          isSpotlight
            ? 'border-[#C49243]/65 shadow-md dark:border-[#C49243]/40'
            : 'border-[#E5C28E]/55 dark:border-[#3B1E23]'
        }`}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-xs">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#C49243]/65 bg-[#FCE7E5] font-serif text-xs font-semibold text-[#6B0F1A] shadow-xs dark:border-[#F3B6BE]/45 dark:bg-[#2E1319] dark:text-[#F3B6BE]">
              {post.authorAvatarData ? (
                <img
                  src={post.authorAvatarData}
                  alt={post.isDeveloperAuthor ? copy.common.developerLabel : copy.common.guestLabel}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span>{post.isDeveloperAuthor ? 'D' : 'W'}</span>
              )}
            </span>
            <div>
              <p className="font-semibold text-[#2A080C] dark:text-[#FAF2F2]">
                {post.isDeveloperAuthor ? copy.common.developerLabel : copy.common.guestLabel}
              </p>
              <p className="font-mono text-[10px] text-[#6D3840] dark:text-[#CBB0B4]">
                {formatPostDate(post.publishAt)} · {post.mediaItems.length} {picCopy.itemsCountLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {isSpotlight && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold tracking-wider uppercase text-[#8A6110] dark:text-[#E5B84B]">
                <Sparkles className="h-3 w-3" />
                <span>{picCopy.spotlightKicker}</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setReportingPost(post);
                setReportReason(copy.postFlag.reasons.inappropriate);
                setReportDetails('');
                setReportFeedback(null);
              }}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5C28E]/60 px-2.5 text-[11px] font-medium text-[#6D3840] hover:bg-[#FFF5F5] dark:border-[#47242A] dark:text-[#D6B8BC] dark:hover:bg-[#261116]"
            >
              <Flag className="h-3 w-3" />
              <span>{copy.postFlag.flagBtn}</span>
            </button>
            {post.canDelete && (
              confirmDeleteId === post.id ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={deletingPostId === post.id}
                    onClick={() => void handleDeletePost(post.id)}
                    className="h-8 rounded-lg bg-[#991b1b] px-2.5 text-[11px] font-semibold text-white hover:bg-[#7f1d1d]"
                  >
                    {picCopy.confirmRemoveBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="h-8 rounded-lg border border-[#E5C28E]/60 px-2 text-[11px] text-[#6D3840] dark:border-[#47242A] dark:text-[#D6B8BC]"
                  >
                    {picCopy.cancelRemoveBtn}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(post.id)}
                  aria-label={picCopy.removePostBtn}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5C28E]/60 text-[#991b1b] hover:bg-[#fef2f2] dark:border-[#47242A] dark:text-[#fca5a5] dark:hover:bg-[#3B1E23]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )
            )}
          </div>
        </div>

        {renderMediaCollage(post, isSpotlight)}

        {caption && (
          <p className="mt-3.5 text-sm leading-relaxed text-[#2A080C] dark:text-[#FAF2F2]">
            {shownCaption}{' '}
            {isLongCaption && (
              <button
                type="button"
                onClick={() =>
                  setExpandedCaptions((prev) => ({ ...prev, [post.id]: !isExpanded }))
                }
                className="font-semibold text-[#6B0F1A] underline underline-offset-2 dark:text-[#F3B6BE]"
              >
                {isExpanded ? 'Show less' : '...More'}
              </button>
            )}
          </p>
        )}

        {/* Emoji Reactions */}
        <div className="mt-3.5 flex flex-wrap items-center gap-1.5 border-t border-[#E5C28E]/40 pt-3 dark:border-[#3B1E23]">
          {REACTION_EMOJIS.map((emoji) => {
            const summary = post.reactions.find((r) => r.emoji === emoji);
            const count = summary?.count || 0;
            const active = Boolean(summary?.reactedByMe);
            return (
              <button
                key={emoji}
                type="button"
                onClick={() => void handleToggleReaction(post.id, emoji)}
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-[#6B0F1A]/50 bg-[#FCE7E5] text-[#6B0F1A] dark:border-[#C49243]/50 dark:bg-[#2E1319] dark:text-[#FAF2F2]'
                    : 'border-[#E5C28E]/50 bg-[#FFF5F5]/60 text-[#6D3840] hover:bg-[#FCE7E5]/60 dark:border-[#3B1E23] dark:bg-[#160A0D] dark:text-[#D6B8BC] dark:hover:bg-[#261116]'
                }`}
              >
                <span>{emoji}</span>
                {count > 0 && <span className="font-mono text-[11px] tabular-nums">{count}</span>}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              openLightboxAt(post, 0);
              setLightboxCommentsOpen(true);
            }}
            className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5C28E]/55 px-2.5 text-xs font-medium text-[#6B0F1A] hover:bg-[#FFF5F5] dark:border-[#47242A] dark:text-[#F3B6BE] dark:hover:bg-[#261116]"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            <span>
              {totalComments} {picCopy.textsLabel}
            </span>
          </button>
        </div>

        {/* Inline Recent Texts + Quick Reply */}
        {post.comments.length > 0 && (
          <div className="mt-3 space-y-1.5 rounded-xl border border-[#E5C28E]/40 bg-[#FFF5F5]/75 p-3 text-xs dark:border-[#3B1E23] dark:bg-[#160A0D]">
            {post.comments.slice(-2).map((c) => (
              <p key={c.id} className="leading-relaxed text-[#2A080C] dark:text-[#FAF2F2]">
                <span className="font-semibold text-[#6B0F1A] dark:text-[#F3B6BE]">
                  {c.isDeveloper ? copy.common.developerLabel : copy.common.guestLabel}:
                </span>{' '}
                {c.message}
              </p>
            ))}
          </div>
        )}

        <form onSubmit={(e) => void handleSendComment(post.id, e)} className="mt-3 flex gap-2">
          <input
            type="text"
            value={draftMsg}
            onChange={(e) =>
              setCommentDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
            }
            placeholder={
              guestProfile?.isDeveloper ? picCopy.writeDevReply : picCopy.textPlaceholder
            }
            className="h-9 min-w-0 flex-1 rounded-lg border border-[#E5C28E]/65 bg-[#FFF5F5]/40 px-3 text-xs text-[#2A080C] placeholder:text-[#A97B82] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
          />
          <button
            type="submit"
            disabled={sendingCommentId === post.id || !draftMsg.trim()}
            className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#6B0F1A] px-3 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 dark:bg-[#D47A84] dark:text-[#110709] whitespace-nowrap shrink-0"
          >
            <Send className="h-3 w-3" />
            <span>{sendingCommentId === post.id ? picCopy.sendingTextBtn : picCopy.sendTextBtn}</span>
          </button>
        </form>
      </article>
    );
  };

  const currentLightboxItem =
    lightboxPost && lightboxPost.mediaItems[lightboxIndex]
      ? lightboxPost.mediaItems[lightboxIndex]
      : null;

  const lightboxOverlay = (
    <AnimatePresence>
      {lightboxPost && currentLightboxItem && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white"
        >
          {/* Top Lightbox Bar */}
          <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/25 bg-white/10 font-serif text-xs font-semibold text-[#F3B6BE]">
                {lightboxPost.authorAvatarData ? (
                  <img
                    src={lightboxPost.authorAvatarData}
                    alt={lightboxPost.isDeveloperAuthor ? copy.common.developerLabel : copy.common.guestLabel}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span>{lightboxPost.isDeveloperAuthor ? 'D' : 'W'}</span>
                )}
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-[#F3B6BE]">
                  {lightboxPost.isDeveloperAuthor ? copy.common.developerLabel : copy.common.guestLabel}{' '}
                  · {lightboxIndex + 1} / {lightboxPost.mediaItems.length}
                </p>
                <p className="truncate text-[11px] text-white/70">
                  {formatPostDate(lightboxPost.publishAt)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setLightboxCommentsOpen((prev) => !prev)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 text-xs font-medium hover:bg-white/20"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>
                  {lightboxCommentsOpen ? picCopy.hideDetailsBtn : picCopy.detailsBtn} (
                  {lightboxPost.comments.length})
                </span>
              </button>
              <a
                href={
                  currentLightboxItem.mediaType === 'video'
                    ? buildStreamUrl(currentLightboxItem.mediaUrl) || '#'
                    : currentLightboxItem.imageData
                }
                download={`wedding-moment-${lightboxPost.id}-${lightboxIndex + 1}.${
                  currentLightboxItem.mediaType === 'video' ? 'mp4' : 'jpg'
                }`}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 text-xs font-medium hover:bg-white/20"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{picCopy.downloadPhoto}</span>
              </a>
              <button
                type="button"
                onClick={() => setLightboxPost(null)}
                aria-label={picCopy.closeLightbox}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/20 bg-white/10 hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            {/* Stage */}
            <div
              className={`relative flex min-h-0 flex-1 items-center justify-center ${
                lightboxPost.mediaItems.length > 1 ? 'px-12 sm:px-16' : 'px-4'
              } py-4`}
            >
              {lightboxPost.mediaItems.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxIndex(
                      (prev) =>
                        (prev - 1 + lightboxPost.mediaItems.length) %
                        lightboxPost.mediaItems.length
                    )
                  }
                  aria-label={picCopy.previousItem}
                  className="absolute left-2 sm:left-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-black/60 text-white hover:bg-black/85"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
              )}

              {currentLightboxItem.mediaType === 'video' ? (
                videoDiagError ? (
                  <div className="max-w-sm rounded-2xl border border-white/15 bg-white/10 p-6 text-center backdrop-blur-sm">
                    <ShieldAlert className="mx-auto h-7 w-7 text-[#F3B6BE]" />
                    <p className="mt-3 font-serif text-lg font-medium">
                      {picCopy.videoLoadErrorTitle}
                    </p>
                    <p className="mt-1.5 text-xs leading-relaxed text-white/80">
                      {videoDiagError}
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setVideoReloadNonce((n) => n + 1)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#6B0F1A] px-3.5 text-xs font-semibold text-white"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>{picCopy.retryVideo}</span>
                      </button>
                      {currentLightboxItem.mediaUrl && (
                        <a
                          href={buildStreamUrl(currentLightboxItem.mediaUrl) || '#'}
                          download={`wedding-video-${lightboxPost.id}.mp4`}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/25 px-3.5 text-xs font-medium"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>{picCopy.downloadPhoto}</span>
                        </a>
                      )}
                    </div>
                  </div>
                ) : videoBlobLoading ? (
                  <p className="text-sm text-white/80">{picCopy.loadingVideo}</p>
                ) : (
                  <video
                    key={`${currentLightboxItem.id}-${videoReloadNonce}-${videoBlobUrl || 'stream'}`}
                    controls
                    autoPlay
                    playsInline
                    poster={currentLightboxItem.imageData}
                    src={
                      videoBlobUrl || buildStreamUrl(currentLightboxItem.mediaUrl) || undefined
                    }
                    onError={() => void handleVideoPlaybackError(currentLightboxItem)}
                    className="max-h-full max-w-full rounded-xl object-contain"
                  />
                )
              ) : (
                <img
                  src={currentLightboxItem.imageData}
                  alt={lightboxPost.caption || 'Wedding gallery photo'}
                  className="max-h-full max-w-full rounded-xl object-contain"
                />
              )}

              {lightboxPost.mediaItems.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxIndex((prev) => (prev + 1) % lightboxPost.mediaItems.length)
                  }
                  aria-label={picCopy.nextItem}
                  className="absolute right-2 sm:right-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-black/60 text-white hover:bg-black/85"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              )}
            </div>

            {/* Optional Comments Sidebar */}
            {lightboxCommentsOpen && (
              <aside className="flex h-72 w-full flex-col border-t border-white/15 bg-[#160A0D] p-4 lg:h-full lg:w-96 lg:border-t-0 lg:border-l">
                <p className="text-xs font-semibold tracking-wider uppercase text-[#F3B6BE]">
                  {picCopy.descriptionLabel} &amp; {picCopy.textsLabel}
                </p>
                {lightboxPost.caption && (
                  <p className="mt-2 rounded-xl border border-white/10 bg-white/5 p-3 text-xs leading-relaxed text-white/90">
                    {lightboxPost.caption}
                  </p>
                )}

                <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-1">
                  {lightboxPost.comments.length === 0 ? (
                    <p className="text-xs text-white/60">{picCopy.noTextsYet}</p>
                  ) : (
                    lightboxPost.comments.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-start justify-between gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-[#F3B6BE]">
                            {c.isDeveloper ? copy.common.developerLabel : copy.common.guestLabel}
                          </span>
                          <p className="mt-0.5 break-words text-white/90">{c.message}</p>
                        </div>
                        {(adminToken || guestProfile?.isMonika) && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteComment(lightboxPost.id, c.id)}
                            aria-label="Delete comment"
                            className="shrink-0 text-white/50 hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <form
                  onSubmit={(e) => void handleSendComment(lightboxPost.id, e)}
                  className="mt-3 flex gap-2 border-t border-white/10 pt-3"
                >
                  <input
                    type="text"
                    value={commentDrafts[lightboxPost.id] || ''}
                    onChange={(e) =>
                      setCommentDrafts((prev) => ({
                        ...prev,
                        [lightboxPost.id]: e.target.value,
                      }))
                    }
                    placeholder={picCopy.textPlaceholder}
                    className="h-9 min-w-0 flex-1 rounded-lg border border-white/20 bg-black/50 px-3 text-xs text-white placeholder:text-white/45 focus:border-[#F3B6BE] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sendingCommentId === lightboxPost.id}
                    className="inline-flex h-9 items-center rounded-lg bg-[#6B0F1A] px-3 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  >
                    {picCopy.sendTextBtn}
                  </button>
                </form>
              </aside>
            )}
          </div>

          {lightboxPost.mediaItems.length > 1 && (
            <div className="flex items-center justify-center gap-2 overflow-x-auto border-t border-white/10 px-4 py-2.5">
              {lightboxPost.mediaItems.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLightboxIndex(idx)}
                  className={`relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border-2 ${
                    idx === lightboxIndex ? 'border-[#C49243]' : 'border-transparent opacity-60'
                  }`}
                >
                  <img
                    src={item.imageData}
                    alt={`Item ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <div className="relative z-10 min-h-screen overflow-x-clip bg-[#FFFFFF]/95 transition-colors duration-300 dark:bg-[#110709]/95">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[#E5C28E]/50 bg-[#FFFFFF]/95 backdrop-blur-md dark:border-[#3B1E23] dark:bg-[#160A0D]/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <HamburgerMenu
              language="en"
              partnerNames={settings.partnerNames}
              activeRoute="picture"
              onOpenHome={onOpenHome}
              onOpenLogs={onOpenLogs}
              onOpenCredits={onOpenCredits}
              onOpenAdmin={onOpenAdmin}
            />
            <span className="min-w-0 truncate font-serif text-lg font-medium tracking-tight text-[#2A080C] sm:text-xl dark:text-[#FAF2F2]">
              {formatPersonName(settings.partnerNames, 'en')}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? copy.common.lightModeAria : copy.common.darkModeAria}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5C28E]/60 bg-white px-3 text-xs font-medium text-[#2A080C] hover:bg-[#FCE7E5]/65 dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#FAF2F2] dark:hover:bg-[#261116] whitespace-nowrap shrink-0"
            >
              {isDark ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-[#C49243]" />
                  <span className="hidden sm:inline">{copy.nav.lightMode}</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-[#6B0F1A]" />
                  <span className="hidden sm:inline">{copy.nav.darkMode}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 pt-8 pb-20 sm:px-8">
        {authBlocked ? (
          <section className="mx-auto max-w-lg rounded-2xl border border-[#E5C28E]/60 bg-white p-8 text-center shadow-sm dark:border-[#3B1E23] dark:bg-[#1C0D11]">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#FCE7E5] text-[#6B0F1A] dark:bg-[#2E1319] dark:text-[#F3B6BE]">
              <Lock className="h-6 w-6" />
            </div>
            <h1 className="mt-4 font-serif text-3xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
              {picCopy.loginRequiredTitle}
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-[#6D3840] dark:text-[#CBB0B4]">
              {picCopy.loginRequiredBody} Open Home from the Hamburger Menu to sign in.
            </p>
          </section>
        ) : (
          <>
            {/* Editorial Masthead + Profile Picture Control */}
            <section className="rounded-2xl border border-[#E5C28E]/60 bg-white p-6 sm:p-8 dark:border-[#3B1E23] dark:bg-[#1C0D11]">
              <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
                <div className="max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tracking-[0.18em] uppercase text-[#6B0F1A] dark:text-[#C49243]">
                    <Clock className="h-3.5 w-3.5" />
                    <span>Permanent Gallery · Always Open</span>
                  </div>
                  <h1 className="mt-2 font-serif text-3xl font-medium tracking-tight text-[#2A080C] sm:text-4xl dark:text-[#FAF2F2]">
                    {picCopy.galleryHeading}
                  </h1>
                  <p className="mt-2 text-sm leading-relaxed text-[#6D3840] dark:text-[#CBB0B4]">
                    {picCopy.gallerySubheading}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {guestProfile && guestToken && (
                    <div className="flex items-center gap-2.5 rounded-xl border border-[#E5C28E]/60 bg-[#FFF5F5] px-3 py-1.5 dark:border-[#47242A] dark:bg-[#160A0D]">
                      <PostCountAvatar
                        name={
                          guestProfile.isDeveloper
                            ? copy.common.developerLabel
                            : formatPersonName(guestProfile.fullName, 'en')
                        }
                        avatarData={guestProfile.avatarData}
                        postCount={guestProfile.postCount}
                        roleLabel={
                          copy.roles.short[guestProfile.role] || guestProfile.role
                        }
                        size="sm"
                        onEditPfp={openAvatarModal}
                        editPfpLabel="Change Profile Picture"
                      />
                      <button
                        type="button"
                        onClick={openAvatarModal}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5C28E]/65 bg-white px-2.5 text-[11px] font-semibold text-[#6B0F1A] transition-colors hover:bg-[#FCE7E5] dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#F3B6BE] dark:hover:bg-[#261116] whitespace-nowrap shrink-0"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        <span>Profile Picture</span>
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => void fetchFeed()}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5C28E]/65 bg-white px-3.5 text-xs font-medium text-[#2A080C] hover:bg-[#FFF5F5] dark:border-[#47242A] dark:bg-[#160A0D] dark:text-[#FAF2F2] dark:hover:bg-[#261116] whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                  <button
                    type="button"
                    disabled={uploadFrozen}
                    onClick={() => setStudioOpen((prev) => !prev)}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#6B0F1A] px-4 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 dark:bg-[#D47A84] dark:text-[#110709] whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                    <span>{studioOpen ? picCopy.hideStudio : picCopy.newCollagePost}</span>
                  </button>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-3 border-t border-[#E5C28E]/40 pt-4 text-xs sm:grid-cols-2 dark:border-[#3B1E23]">
                <div className="rounded-xl border border-[#E5C28E]/55 bg-[#FFF5F5] px-4 py-3 text-[#4B1A21] dark:border-[#47242A] dark:bg-[#160A0D] dark:text-[#E5C9CD]">
                  <strong className="font-semibold text-[#6B0F1A] dark:text-[#C49243]">
                    Permanent Album:
                  </strong>{' '}
                  All uploaded photos, videos, and profile pictures remain saved permanently for all signed-in guests and staff.
                </div>
                <div className="rounded-xl border border-[#E5C28E]/55 bg-[#FFF5F5] px-4 py-3 text-[#4B1A21] dark:border-[#47242A] dark:bg-[#160A0D] dark:text-[#E5C9CD]">
                  <strong className="font-semibold text-[#6B0F1A] dark:text-[#C49243]">
                    {picCopy.guardianPrivacyPrefix}
                  </strong>{' '}
                  {picCopy.anonymousIdentityNote}
                </div>
              </div>

              {uploadFrozen && (
                <p className="mt-3 rounded-lg border border-amber-400/40 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                  Uploads are temporarily paused by the Developer. Existing posts remain saved and viewable.
                </p>
              )}

              {studioStatusMsg && !studioOpen && (
                <p className="mt-3 rounded-lg border border-[#2f6f4e]/30 bg-[#eef6f1] px-4 py-2.5 text-xs font-medium text-[#1f5137] dark:bg-[#143322]/40 dark:text-[#bbf7d0]">
                  {studioStatusMsg}
                </p>
              )}
            </section>

            {/* Upload Studio */}
            <AnimatePresence>
              {studioOpen && (
                <motion.section
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="rounded-2xl border border-[#C49243]/55 bg-white p-6 sm:p-8 dark:border-[#C49243]/35 dark:bg-[#1C0D11]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-serif text-2xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                        {picCopy.studioHeading}
                      </h2>
                      <p className="mt-1 text-xs text-[#6D3840] dark:text-[#CBB0B4]">
                        {guestProfile?.isMonika
                          ? 'Guardian & Lock Bypass Active — posts publish immediately.'
                          : picCopy.guardianAutoScan}
                      </p>
                    </div>
                    <span className="font-mono text-xs text-[#6B0F1A] dark:text-[#C49243]">
                      {stagedItems.length} / {MAX_COLLAGE_ITEMS} {picCopy.itemsCountLabel}
                    </span>
                  </div>

                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*,video/*"
                    capture="environment"
                    onChange={(e) => void handleSelectFiles(e, 'camera')}
                    className="hidden"
                  />
                  <input
                    ref={filesInputRef}
                    type="file"
                    multiple
                    accept="image/*,video/*"
                    onChange={(e) => void handleSelectFiles(e, 'files')}
                    className="hidden"
                  />

                  <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                    <button
                      type="button"
                      disabled={stagedItems.length >= MAX_COLLAGE_ITEMS || scanningGuardian}
                      onClick={() => cameraInputRef.current?.click()}
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5] px-4 text-xs font-semibold text-[#6B0F1A] hover:bg-[#FCE7E5] disabled:opacity-50 dark:border-[#47242A] dark:bg-[#261116] dark:text-[#F3B6BE]"
                    >
                      <Camera className="h-4 w-4" />
                      <span>{picCopy.cameraBtn}</span>
                    </button>

                    <button
                      type="button"
                      disabled={stagedItems.length >= MAX_COLLAGE_ITEMS || scanningGuardian}
                      onClick={() => filesInputRef.current?.click()}
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-[#E5C28E]/70 bg-white px-4 text-xs font-semibold text-[#2A080C] hover:bg-[#FFF5F5] disabled:opacity-50 dark:border-[#47242A] dark:bg-[#160A0D] dark:text-[#FAF2F2] dark:hover:bg-[#261116]"
                    >
                      <Upload className="h-4 w-4" />
                      <span>{picCopy.filesBtn}</span>
                    </button>

                    {stagedItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setStagedItems([]);
                          setGuardianToken(null);
                          setGuardianReadyNote(null);
                          setGuardianBlockedMsg(null);
                          setStudioStatusMsg(null);
                        }}
                        className="inline-flex h-11 items-center justify-center rounded-lg border border-[#E5C28E]/60 px-4 text-xs font-medium text-[#6D3840] hover:bg-[#FFF5F5] dark:border-[#47242A] dark:text-[#CBB0B4]"
                      >
                        {picCopy.chooseAnotherBtn}
                      </button>
                    )}
                  </div>

                  {stagedItems.length > 0 && (
                    <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
                      {stagedItems.map((item) => (
                        <div
                          key={item.localId}
                          className="group relative aspect-square overflow-hidden rounded-xl border border-[#E5C28E]/55 bg-[#FFF5F5] dark:border-[#47242A] dark:bg-[#160A0D]"
                        >
                          <img
                            src={item.imageData}
                            alt={item.fileName}
                            className="h-full w-full object-cover"
                          />
                          {item.mediaType === 'video' && (
                            <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] text-white">
                              <Film className="h-3 w-3" />
                              {formatDuration(item.durationSeconds)}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleRemoveStagedItem(item.localId)}
                            aria-label={`Remove ${item.fileName}`}
                            className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white hover:bg-red-700"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {scanningGuardian && (
                    <div className="mt-4 flex items-center gap-2 rounded-lg border border-[#E5C28E]/55 bg-[#FFF5F5] px-4 py-3 text-xs font-medium text-[#6B0F1A] dark:border-[#47242A] dark:bg-[#160A0D] dark:text-[#F3B6BE]">
                      <RefreshCw className="h-4 w-4 animate-spin shrink-0" />
                      <span>{picCopy.guardianScanning}</span>
                    </div>
                  )}

                  {guardianReadyNote && (
                    <div className="mt-4 flex items-start gap-2 rounded-lg border border-[#2f6f4e]/35 bg-[#eef6f1] px-4 py-3 text-xs text-[#1f5137] dark:bg-[#143322]/40 dark:text-[#bbf7d0]">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                      <div>
                        <p className="font-semibold">{picCopy.readyToPostTitle}</p>
                        <p className="mt-0.5">{guardianReadyNote}</p>
                      </div>
                    </div>
                  )}

                  {guardianBlockedMsg && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#dc2626]/30 bg-[#dc2626]/10 px-4 py-3 text-xs text-[#991b1b] dark:text-[#fecaca]">
                      <div>
                        <p className="font-semibold">{picCopy.guardianBlockedTitle}</p>
                        <p className="mt-0.5">{guardianBlockedMsg}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void runGuardianScan(stagedItems, captionInput)}
                        className="rounded-lg bg-[#991b1b] px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        {picCopy.retryGuardian}
                      </button>
                    </div>
                  )}

                  {studioStatusMsg && (
                    <p className="mt-3 text-xs font-medium text-[#6B0F1A] dark:text-[#F3B6BE]">
                      {studioStatusMsg}
                    </p>
                  )}

                  <form onSubmit={(e) => void handlePublishPost(e)} className="mt-5 space-y-4">
                    <div>
                      <label
                        htmlFor="post-caption-input"
                        className="mb-1.5 block text-xs font-medium text-[#2A080C] dark:text-[#FAF2F2]"
                      >
                        {picCopy.captionLabel}
                      </label>
                      <textarea
                        id="post-caption-input"
                        rows={2}
                        value={captionInput}
                        onChange={(e) => setCaptionInput(e.target.value)}
                        placeholder={picCopy.captionPlaceholder}
                        className="w-full rounded-lg border border-[#E5C28E]/65 bg-[#FFF5F5]/40 p-3 text-sm text-[#2A080C] placeholder:text-[#A97B82] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs text-[#6D3840] dark:text-[#CBB0B4]">
                        {picCopy.postedAs}{' '}
                        <strong className="text-[#2A080C] dark:text-[#FAF2F2]">
                          {guestProfile?.isDeveloper
                            ? copy.common.developerLabel
                            : copy.common.guestLabel}
                        </strong>{' '}
                        · {picCopy.namesPrivate}
                      </p>
                      <button
                        type="submit"
                        disabled={
                          stagedItems.length === 0 ||
                          scanningGuardian ||
                          publishing ||
                          Boolean(guardianBlockedMsg)
                        }
                        className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#6B0F1A] px-5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 dark:bg-[#D47A84] dark:text-[#110709] whitespace-nowrap shrink-0"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        <span>
                          {publishing ? picCopy.postingPictureBtn : picCopy.postPictureBtn}
                        </span>
                      </button>
                    </div>
                  </form>
                </motion.section>
              )}
            </AnimatePresence>

            {/* Search & Filters */}
            <section className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E5C28E]/55 bg-white p-4 sm:flex-row sm:items-center dark:border-[#3B1E23] dark:bg-[#1C0D11]">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: 'all', label: picCopy.filterAll },
                    { key: 'collages', label: picCopy.filterCollages },
                    { key: 'photos', label: picCopy.filterPhotos },
                    { key: 'videos', label: picCopy.filterVideos },
                    { key: 'mine', label: picCopy.filterMine },
                  ] as Array<{ key: FeedFilter; label: string }>
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setFilter(item.key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      filter === item.key
                        ? 'bg-[#6B0F1A] text-white dark:bg-[#D47A84] dark:text-[#110709]'
                        : 'bg-[#FFF5F5] text-[#6D3840] hover:bg-[#FCE7E5] dark:bg-[#160A0D] dark:text-[#D6B8BC] dark:hover:bg-[#261116]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#A97B82]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={picCopy.searchPlaceholder}
                  className="h-9 w-full rounded-lg border border-[#E5C28E]/65 bg-[#FFF5F5]/40 pr-3 pl-9 text-xs text-[#2A080C] placeholder:text-[#A97B82] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                />
              </div>
            </section>

            {feedError && (
              <div className="rounded-xl border border-[#dc2626]/25 bg-[#dc2626]/5 px-4 py-3 text-sm text-[#991b1b] dark:text-[#fecaca]">
                {feedError}
              </div>
            )}

            {/* Gallery Content */}
            {loading && !feed ? (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-72 animate-pulse rounded-2xl border border-[#E5C28E]/40 bg-white dark:border-[#3B1E23] dark:bg-[#1C0D11]"
                  />
                ))}
              </div>
            ) : filteredPictures.length === 0 ? (
              <div className="rounded-2xl border border-[#E5C28E]/55 bg-white p-12 text-center dark:border-[#3B1E23] dark:bg-[#1C0D11]">
                <Images className="mx-auto h-8 w-8 text-[#C49243]" />
                <p className="mt-3 font-serif text-2xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                  {feed && feed.pictures.length > 0 ? picCopy.noSearchResults : picCopy.emptyGallery}
                </p>
                {feed && feed.pictures.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setFilter('all');
                    }}
                    className="mt-4 inline-flex h-9 items-center rounded-lg border border-[#E5C28E]/70 px-4 text-xs font-semibold text-[#6B0F1A] hover:bg-[#FFF5F5] dark:border-[#47242A] dark:text-[#F3B6BE]"
                  >
                    {picCopy.clearSearchFilters}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-8">
                {spotlightPost && <div>{renderPostCard(spotlightPost, true)}</div>}
                {masonryPosts.length > 0 && (
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    {masonryPosts.map((post) => renderPostCard(post, false))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        <div className="pt-4">
          <PortalFooter
            venueLine={settings.footerVenueLine}
            language="en"
            onOpenLogs={onOpenLogs}
            onOpenCredits={onOpenCredits}
          />
        </div>
      </main>

      {/* Report Post Modal */}
      <AnimatePresence>
        {reportingPost && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setReportingPost(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4 py-6 backdrop-blur-xs"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => void handleSubmitPostReport(e)}
              className="w-full max-w-md rounded-2xl border border-[#E5C28E]/60 bg-white p-6 shadow-xl dark:border-[#3B1E23] dark:bg-[#1C0D11]"
            >
              <h3 className="font-serif text-2xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                {copy.postFlag.modalTitle}
              </h3>
              <p className="mt-1 text-xs text-[#6D3840] dark:text-[#CBB0B4]">
                {copy.postFlag.modalSubtitle}
              </p>

              <div className="mt-4 space-y-3">
                <label className="block text-xs font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                  {copy.postFlag.reasonLabel}
                </label>
                <select
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#E5C28E]/65 bg-[#FFF5F5]/40 px-3 text-xs text-[#2A080C] dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                >
                  {Object.values(copy.postFlag.reasons).map((reason) => (
                    <option key={reason} value={reason}>
                      {reason}
                    </option>
                  ))}
                </select>

                <label className="block text-xs font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                  {copy.postFlag.detailsLabel}
                </label>
                <textarea
                  rows={3}
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder={copy.postFlag.detailsPlaceholder}
                  className="w-full rounded-lg border border-[#E5C28E]/65 bg-[#FFF5F5]/40 p-3 text-xs text-[#2A080C] dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                />
              </div>

              {reportFeedback && (
                <p className="mt-3 text-xs font-medium text-[#2f6f4e] dark:text-[#74c69d]">
                  {reportFeedback}
                </p>
              )}

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReportingPost(null)}
                  className="h-9 rounded-lg border border-[#E5C28E]/60 px-4 text-xs font-medium text-[#6D3840] dark:border-[#47242A] dark:text-[#CBB0B4]"
                >
                  {copy.postFlag.cancel}
                </button>
                <button
                  type="submit"
                  disabled={sendingReport}
                  className="h-9 rounded-lg bg-[#6B0F1A] px-4 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 dark:bg-[#D47A84] dark:text-[#110709]"
                >
                  {sendingReport ? copy.postFlag.submittingFlag : copy.postFlag.submitFlag}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {typeof document !== 'undefined' ? createPortal(lightboxOverlay, document.body) : lightboxOverlay}
    </div>
  );
}
