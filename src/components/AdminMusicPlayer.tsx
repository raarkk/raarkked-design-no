import { useCallback, useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Clock,
  Disc3,
  Link2,
  ListMusic,
  Music2,
  Pause,
  Play,
  Plus,
  Repeat,
  SkipForward,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  computeLiveMusicPositionSeconds,
  extractYouTubeVideoId,
  formatMusicTime,
  parseMusicTimeToSeconds,
} from '../lib/music';
import type { MusicPlaybackStateDTO, SiteRuntimeStateDTO } from '../types/wedding';

interface AdminMusicPlayerProps {
  adminToken: string;
  music: MusicPlaybackStateDTO;
  onRuntimeStateUpdated: (nextState: SiteRuntimeStateDTO) => void;
}

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<any> | null = null;

function ensureYouTubeIframeApi(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!ytApiPromise) {
    ytApiPromise = new Promise((resolve, reject) => {
      const prevCallback = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prevCallback?.();
        resolve(window.YT);
      };
      const existingScript = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
      if (!existingScript) {
        const script = document.createElement('script');
        script.src = 'https://www.youtube.com/iframe_api';
        script.async = true;
        script.onerror = () => reject(new Error('Failed to load YouTube IFrame API.'));
        document.head.appendChild(script);
      }
      window.setTimeout(() => {
        if (window.YT?.Player) resolve(window.YT);
      }, 1500);
    });
  }
  return ytApiPromise;
}

export function AdminMusicPlayer({
  adminToken,
  music,
  onRuntimeStateUpdated,
}: AdminMusicPlayerProps) {
  const [urlInput, setUrlInput] = useState(music.url || '');
  const [titleInput, setTitleInput] = useState(music.title || '');
  const [jumpInput, setJumpInput] = useState('2:25');
  const [busy, setBusy] = useState(false);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [monitorMuted, setMonitorMuted] = useState(false);
  const [livePositionSec, setLivePositionSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubValue, setScrubValue] = useState(0);

  const audioFileRef = useRef<HTMLInputElement | null>(null);
  const queueAudioFileRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytPlayerRef = useRef<any>(null);
  const ytContainerId = useId().replace(/:/g, '_');
  const musicRef = useRef(music);
  const endedLockRef = useRef<string | null>(null);
  musicRef.current = music;

  useEffect(() => {
    if (music.url) {
      setUrlInput(music.url);
    }
    if (music.title) {
      setTitleInput(music.title);
    }
  }, [music.url, music.title]);

  // Live ticking display position
  useEffect(() => {
    const syncDisplay = () => {
      if (isScrubbing) return;
      const computed = computeLiveMusicPositionSeconds({
        isPlaying: music.isPlaying,
        positionMs: music.positionMs,
        updatedAt: music.updatedAt,
      });
      setLivePositionSec(computed);
    };
    syncDisplay();
    if (!music.isPlaying) return;
    const id = window.setInterval(syncDisplay, 350);
    return () => window.clearInterval(id);
  }, [music.isPlaying, music.positionMs, music.updatedAt, isScrubbing]);

  // Audio Element Sync in Admin Monitor
  useEffect(() => {
    const el = audioRef.current;
    if (!el || music.sourceType !== 'audio' || !music.url) return;

    const targetPos = computeLiveMusicPositionSeconds({
      isPlaying: music.isPlaying,
      positionMs: music.positionMs,
      updatedAt: music.updatedAt,
    });

    if (el.src !== new URL(music.url, window.location.origin).href) {
      el.src = music.url;
    }
    el.muted = monitorMuted;

    const applySeekAndState = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setDurationSec(el.duration);
      }
      if (Math.abs((el.currentTime || 0) - targetPos) > 0.8) {
        try {
          el.currentTime = targetPos;
        } catch {
          // ignore before metadata
        }
      }
      if (music.isPlaying) {
        void el.play().catch(() => {});
      } else {
        el.pause();
      }
    };

    if (el.readyState >= 1) {
      applySeekAndState();
    } else {
      el.addEventListener('loadedmetadata', applySeekAndState, { once: true });
    }
  }, [music.sourceType, music.url, music.isPlaying, music.positionMs, music.updatedAt, monitorMuted]);

  // YouTube IFrame Sync in Admin Monitor
  const ytVideoId = music.sourceType === 'youtube' ? extractYouTubeVideoId(music.url) : null;

  useEffect(() => {
    if (!ytVideoId) {
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // ignore
        }
        ytPlayerRef.current = null;
      }
      return;
    }

    let cancelled = false;
    void ensureYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !YT?.Player) return;
        const targetPos = computeLiveMusicPositionSeconds({
          isPlaying: music.isPlaying,
          positionMs: music.positionMs,
          updatedAt: music.updatedAt,
        });

        if (ytPlayerRef.current && typeof ytPlayerRef.current.loadVideoById === 'function') {
          try {
            const currentVid = ytPlayerRef.current.getVideoData?.()?.video_id;
            if (currentVid !== ytVideoId) {
              ytPlayerRef.current.loadVideoById({
                videoId: ytVideoId,
                startSeconds: targetPos,
              });
            } else {
              const cur = Number(ytPlayerRef.current.getCurrentTime?.() ?? 0);
              if (Math.abs(cur - targetPos) > 1.2) {
                ytPlayerRef.current.seekTo(targetPos, true);
              }
            }
            if (monitorMuted) ytPlayerRef.current.mute?.();
            else ytPlayerRef.current.unMute?.();
            if (music.isPlaying) ytPlayerRef.current.playVideo?.();
            else ytPlayerRef.current.pauseVideo?.();
          } catch {
            // ignore
          }
          return;
        }

        ytPlayerRef.current = new YT.Player(`yt-admin-${ytContainerId}`, {
          height: '180',
          width: '320',
          videoId: ytVideoId,
          playerVars: {
            autoplay: music.isPlaying ? 1 : 0,
            controls: 0,
            disablekb: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            start: Math.floor(targetPos),
          },
          events: {
            onReady: (ev: any) => {
              if (cancelled) return;
              const d = Number(ev.target.getDuration?.() ?? 0);
              if (d > 0) setDurationSec(d);
              if (monitorMuted) ev.target.mute?.();
              else ev.target.unMute?.();
              ev.target.seekTo?.(targetPos, true);
              if (music.isPlaying) ev.target.playVideo?.();
              else ev.target.pauseVideo?.();
            },
            onStateChange: (ev: any) => {
              const d = Number(ev.target.getDuration?.() ?? 0);
              if (d > 0) setDurationSec(d);
              if (!cancelled && ev?.data === 0) {
                const m = musicRef.current;
                if (m?.sourceType === 'youtube' && m.url && m.isPlaying) {
                  void handleTrackEnded(m.url);
                }
              }
            },
          },
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [ytVideoId, music.isPlaying, music.positionMs, music.updatedAt, monitorMuted, ytContainerId]);

  useEffect(() => {
    return () => {
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // ignore
        }
        ytPlayerRef.current = null;
      }
    };
  }, []);

  const sendMusicAction = useCallback(
    async (payload: Record<string, unknown>, feedback?: string) => {
      setBusy(true);
      setErrorMsg(null);
      setStatusMsg(null);
      try {
        const res = await fetch('/api/admin/music', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.state) {
          throw new Error(data?.error || 'Music update failed.');
        }
        onRuntimeStateUpdated(data.state);
        if (feedback) setStatusMsg(feedback);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to update music playback.');
      } finally {
        setBusy(false);
      }
    },
    [adminToken, onRuntimeStateUpdated]
  );

  const handleTrackEnded = useCallback(
    async (expectedUrl: string) => {
      const key = `${expectedUrl}:${musicRef.current?.updatedAt || ''}`;
      if (endedLockRef.current === key) return;
      endedLockRef.current = key;
      try {
        const res = await fetch('/api/music/ended', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ expectedUrl }),
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.state) {
          onRuntimeStateUpdated(data.state);
        }
      } catch {
        // non-blocking
      } finally {
        window.setTimeout(() => {
          if (endedLockRef.current === key) endedLockRef.current = null;
        }, 2500);
      }
    },
    [onRuntimeStateUpdated]
  );

  const handleLoadUrl = async (e: FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) {
      setErrorMsg('Please paste a full YouTube link (recommended), optional 11-char YT ID, or audio/.mp3 URL.');
      return;
    }
    await sendMusicAction(
      {
        action: 'load',
        url: urlInput.trim(),
        title: titleInput.trim() || undefined,
        autoPlay: true,
        positionSeconds: 0,
      },
      'Track loaded & playing live for all connected users.'
    );
  };

  const handleEnqueueUrl = async () => {
    if (!urlInput.trim()) {
      setErrorMsg('Enter a YouTube link, YT ID, or audio URL to add to Up Next.');
      return;
    }
    await sendMusicAction(
      {
        action: 'enqueue',
        url: urlInput.trim(),
        title: titleInput.trim() || undefined,
      },
      music.url
        ? 'Added track to Up Next queue.'
        : 'Queue was empty — loaded & started playing track immediately.'
    );
  };

  const handleUploadAudioFile = async (e: ChangeEvent<HTMLInputElement>, enqueueOnly = false) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadingAudio(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/admin/music/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': file.type || 'audio/mpeg',
          'x-file-name': file.name,
        },
        body: file,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.audioUrl) {
        throw new Error(data?.error || 'Unable to upload audio file.');
      }
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      if (!enqueueOnly) {
        setUrlInput(data.audioUrl);
        setTitleInput(cleanName);
      }
      await sendMusicAction(
        {
          action: enqueueOnly ? 'enqueue' : 'load',
          url: data.audioUrl,
          title: cleanName,
          autoPlay: true,
          positionSeconds: 0,
        },
        enqueueOnly
          ? `Uploaded "${file.name}" and added to Up Next queue.`
          : `Uploaded "${file.name}" and started live synced playback.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to upload audio file.');
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleJumpTimestamp = async (e: FormEvent) => {
    e.preventDefault();
    const sec = parseMusicTimeToSeconds(jumpInput);
    if (sec === null) {
      setErrorMsg('Enter time as mm:ss (e.g. 2:25) or seconds.');
      return;
    }
    await sendMusicAction(
      {
        action: 'seek',
        positionSeconds: sec,
      },
      `Skipped everyone to ${formatMusicTime(sec)}.`
    );
  };

  const effectiveMaxDuration = Math.max(durationSec || 300, Math.ceil(livePositionSec + 30));
  const displayedPos = isScrubbing ? scrubValue : livePositionSec;

  return (
    <section className="space-y-6">
      <div className="rounded-xl border border-[#e5ddd2] bg-white p-6 dark:border-[#342a27] dark:bg-[#1c1614]">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#e5ddd2] pb-4 dark:border-[#342a27]">
          <div>
            <p className="text-xs font-semibold tracking-[0.2em] uppercase text-[#6B0F1A] dark:text-[#C49243]">
              Admin-Only Soundtrack Control
            </p>
            <h2 className="mt-1 font-serif text-2xl font-medium text-[#1c1917] dark:text-[#f5ede4]">
              YouTube &amp; Audio Live Broadcast Player
            </h2>
            <p className="mt-1 text-xs text-[#78716c] dark:text-[#a89b91]">
              Play YouTube links or .mp3 / audio files directly from here. Connected users only see a Mute button—any seek (such as 2:25) or pause updates everyone in real time.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMonitorMuted((prev) => !prev)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] px-3 text-xs font-medium text-[#44403c] hover:bg-[#f6efe6] dark:border-[#3b302c] dark:bg-[#14100f] dark:text-[#dfd3c7]"
          >
            {monitorMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            <span>{monitorMuted ? 'Admin Monitor Muted' : 'Admin Monitor On'}</span>
          </button>
        </div>

        {/* Load Track Form */}
        <form onSubmit={(e) => void handleLoadUrl(e)} className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-6">
            <label className="mb-1 block text-xs font-medium text-[#57534e] dark:text-[#cfc3b8]">
              Full YouTube Link (Recommended), Optional YT ID, or Audio URL (.mp3 / .wav)
            </label>
            <div className="relative">
              <Link2 className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#a8a29e]" />
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... (Recommended), dQw4w9WgXcQ, or .mp3 URL"
                className="h-10 w-full rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] pr-3 pl-9 text-sm text-[#1c1917] placeholder:text-[#a8a29e] focus:border-[#b06d63] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4]"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label className="mb-1 block text-xs font-medium text-[#57534e] dark:text-[#cfc3b8]">
              Track Label (Admin Reference)
            </label>
            <input
              type="text"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              placeholder="e.g., Processional Waltz"
              className="h-10 w-full rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] px-3 text-sm text-[#1c1917] placeholder:text-[#a8a29e] focus:border-[#b06d63] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4]"
            />
          </div>

          <div className="flex flex-wrap items-end gap-2 md:col-span-3">
            <button
              type="submit"
              disabled={busy || uploadingAudio}
              className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#6B0F1A] px-3 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Play Now</span>
            </button>

            <button
              type="button"
              disabled={busy || uploadingAudio}
              onClick={() => void handleEnqueueUrl()}
              title="Add URL/ID to Up Next queue"
              className="inline-flex h-10 items-center justify-center gap-1 rounded-lg border border-[#6B0F1A]/35 bg-[#FAF4F2] px-2.5 text-xs font-semibold text-[#6B0F1A] hover:bg-[#FCE7E5] disabled:opacity-60 dark:border-[#E8C1CA]/35 dark:bg-[#2a1a1d] dark:text-[#E8C1CA] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Queue</span>
            </button>

            <input
              ref={audioFileRef}
              type="file"
              accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac"
              onChange={(e) => void handleUploadAudioFile(e, false)}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy || uploadingAudio}
              onClick={() => audioFileRef.current?.click()}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#dfd5c8] bg-white px-3 text-xs font-semibold text-[#1c1917] hover:bg-[#f6efe6] disabled:opacity-60 dark:border-[#3b302c] dark:bg-[#14100f] dark:text-[#f5ede4] whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{uploadingAudio ? 'Uploading...' : '.mp3'}</span>
            </button>
          </div>
        </form>

        {errorMsg && (
          <p className="mt-3 rounded-lg border border-[#dc2626]/25 bg-[#fef2f2] px-3.5 py-2 text-xs font-medium text-[#991b1b] dark:bg-[#7f1d1d]/25 dark:text-[#fecaca]">
            {errorMsg}
          </p>
        )}
        {statusMsg && (
          <p className="mt-3 rounded-lg border border-[#2f6f4e]/25 bg-[#eef6f1] px-3.5 py-2 text-xs font-medium text-[#1f5137] dark:bg-[#143322]/40 dark:text-[#bbf7d0]">
            {statusMsg}
          </p>
        )}
      </div>

      {/* Active Playback Deck */}
      <div className="rounded-xl border border-[#e5ddd2] bg-white p-6 dark:border-[#342a27] dark:bg-[#1c1614]">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#FCE7E5] text-[#6B0F1A] dark:bg-[#2E1319] dark:text-[#F3B6BE]">
              {music.isPlaying ? (
                <Disc3 className="h-7 w-7 animate-spin" />
              ) : (
                <Music2 className="h-7 w-7" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold tracking-wider uppercase text-[#78716c] dark:text-[#a89b91]">
                {music.url
                  ? `${music.sourceType === 'youtube' ? 'YouTube Stream' : 'Audio File'} · ${music.isPlaying ? 'Broadcasting Live' : 'Paused'}`
                  : 'No Soundtrack Loaded'}
              </p>
              <p className="truncate font-serif text-xl font-medium text-[#1c1917] dark:text-[#f5ede4]">
                {music.title || 'Select a YouTube link or upload an .mp3 above'}
              </p>
              {music.url && (
                <p className="truncate font-mono text-[11px] text-[#78716c] dark:text-[#a89b91]">
                  {music.url}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={!music.url || busy}
              onClick={() =>
                void sendMusicAction({
                  action: music.isPlaying ? 'pause' : 'play',
                  ...(music.isPlaying ? { positionSeconds: livePositionSec } : {}),
                })
              }
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#6B0F1A] px-4 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              {music.isPlaying ? (
                <>
                  <Pause className="h-4 w-4" />
                  <span>Pause for Everyone</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  <span>Resume for Everyone</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!music.url || busy}
              onClick={() =>
                void sendMusicAction(
                  { action: 'next' },
                  music.queue.length > 0
                    ? 'Playing next song from queue.'
                    : 'No next song queued — repeating current song from 0:00.'
                )
              }
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] px-3.5 text-xs font-semibold text-[#1c1917] hover:bg-[#f6efe6] disabled:opacity-50 dark:border-[#3b302c] dark:bg-[#14100f] dark:text-[#f5ede4]"
            >
              {music.queue.length > 0 ? <SkipForward className="h-3.5 w-3.5" /> : <Repeat className="h-3.5 w-3.5" />}
              <span>{music.queue.length > 0 ? 'Next Song' : 'Repeat Song'}</span>
            </button>

            <button
              type="button"
              disabled={!music.url || busy}
              onClick={() =>
                void sendMusicAction({ action: 'clear' }, 'Stopped and cleared soundtrack for all users.')
              }
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#dc2626]/30 bg-white px-3.5 text-xs font-semibold text-[#991b1b] hover:bg-[#fef2f2] disabled:opacity-50 dark:border-[#f87171]/30 dark:bg-[#14100f] dark:text-[#fca5a5]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Stop &amp; Clear</span>
            </button>
          </div>
        </div>

        {/* Timeline Scrubber + Direct mm:ss Jump (e.g. 2:25) */}
        <div className="mt-6 space-y-4 border-t border-[#e5ddd2] pt-5 dark:border-[#342a27]">
          <div>
            <div className="mb-1.5 flex items-center justify-between font-mono text-xs text-[#57534e] tabular-nums dark:text-[#cfc3b8]">
              <span>Live Position: {formatMusicTime(displayedPos)}</span>
              <span>{durationSec > 0 ? formatMusicTime(durationSec) : '--:--'}</span>
            </div>
            <input
              type="range"
              min={0}
              max={effectiveMaxDuration}
              step={1}
              disabled={!music.url || busy}
              value={Math.min(effectiveMaxDuration, Math.round(displayedPos))}
              onChange={(e) => {
                setIsScrubbing(true);
                setScrubValue(Number(e.target.value));
              }}
              onMouseUp={(e) => {
                const target = Number((e.target as HTMLInputElement).value);
                setIsScrubbing(false);
                if (music.url) {
                  void sendMusicAction(
                    { action: 'seek', positionSeconds: target },
                    `Seeked everyone to ${formatMusicTime(target)}.`
                  );
                }
              }}
              onTouchEnd={(e) => {
                const target = Number((e.target as HTMLInputElement).value);
                setIsScrubbing(false);
                if (music.url) {
                  void sendMusicAction(
                    { action: 'seek', positionSeconds: target },
                    `Seeked everyone to ${formatMusicTime(target)}.`
                  );
                }
              }}
              className="h-2 w-full cursor-pointer accent-[#6B0F1A] disabled:cursor-not-allowed disabled:opacity-45"
            />
          </div>

          <form
            onSubmit={(e) => void handleJumpTimestamp(e)}
            className="flex flex-wrap items-center gap-2.5"
          >
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57534e] dark:text-[#cfc3b8]">
              <Clock className="h-3.5 w-3.5 text-[#6B0F1A] dark:text-[#C49243]" />
              <span>Skip All Users To Time (mm:ss):</span>
            </label>
            <input
              type="text"
              value={jumpInput}
              onChange={(e) => setJumpInput(e.target.value)}
              placeholder="2:25"
              className="h-9 w-28 rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] px-3 font-mono text-xs text-[#1c1917] focus:border-[#b06d63] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4]"
            />
            <button
              type="submit"
              disabled={!music.url || busy}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#6B0F1A]/35 bg-[#FAF4F2] px-3.5 text-xs font-semibold text-[#6B0F1A] hover:bg-[#FCE7E5] disabled:opacity-50 dark:border-[#E8C1CA]/35 dark:bg-[#2a1a1d] dark:text-[#E8C1CA]"
            >
              <SkipForward className="h-3.5 w-3.5" />
              <span>Jump</span>
            </button>
          </form>
        </div>

        {/* Hidden/Compact Monitor Engines */}
        <audio
          ref={audioRef}
          preload="auto"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDurationSec(d);
          }}
          onEnded={() => {
            if (music.sourceType === 'audio' && music.url && music.isPlaying) {
              void handleTrackEnded(music.url);
            }
          }}
          className="hidden"
        />
        {ytVideoId && (
          <div className="mt-5 overflow-hidden rounded-lg border border-[#e5ddd2] bg-black dark:border-[#342a27]">
            <div id={`yt-admin-${ytContainerId}`} className="mx-auto aspect-video max-h-48 w-full max-w-sm" />
          </div>
        )}
      </div>

      {/* Up Next Queue (Auto-Next or Repeat) */}
      <div className="rounded-xl border border-[#e5ddd2] bg-white p-6 dark:border-[#342a27] dark:bg-[#1c1614]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5ddd2] pb-3 dark:border-[#342a27]">
          <div className="flex items-center gap-2">
            <ListMusic className="h-4 w-4 text-[#6B0F1A] dark:text-[#C49243]" />
            <div>
              <h3 className="font-serif text-lg font-medium text-[#1c1917] dark:text-[#f5ede4]">
                Up Next Queue ({music.queue.length})
              </h3>
              <p className="text-[11px] text-[#78716c] dark:text-[#a89b91]">
                When the active track finishes, the next queued track plays immediately — or repeats if none are queued.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={queueAudioFileRef}
              type="file"
              accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac"
              onChange={(e) => void handleUploadAudioFile(e, true)}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy || uploadingAudio}
              onClick={() => queueAudioFileRef.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] px-3 text-xs font-semibold text-[#1c1917] hover:bg-[#f6efe6] disabled:opacity-50 dark:border-[#3b302c] dark:bg-[#14100f] dark:text-[#f5ede4]"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Queue .mp3</span>
            </button>
            {music.queue.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void sendMusicAction({ action: 'clear_queue' }, 'Cleared Up Next queue.')}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#dc2626]/30 bg-white px-2.5 text-xs font-medium text-[#991b1b] hover:bg-[#fef2f2] disabled:opacity-50 dark:border-[#f87171]/30 dark:bg-[#14100f] dark:text-[#fca5a5]"
              >
                <Trash2 className="h-3 w-3" />
                <span>Clear Queue</span>
              </button>
            )}
          </div>
        </div>

        {music.queue.length === 0 ? (
          <p className="mt-4 text-xs text-[#78716c] dark:text-[#a89b91]">
            Queue is empty. When the current song ends, it will repeat automatically from 0:00.
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {music.queue.map((item, idx) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e5ddd2] bg-[#fdfbf7] px-3.5 py-2.5 dark:border-[#342a27] dark:bg-[#14100f]"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-[#1c1917] dark:text-[#f5ede4]">
                    {idx + 1}. {item.title || item.url}
                  </p>
                  <p className="truncate font-mono text-[10px] text-[#78716c] dark:text-[#a89b91]">
                    {item.sourceType === 'youtube' ? 'YouTube' : 'Audio'} · {item.url}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void sendMusicAction(
                        { action: 'play_queue_item', itemId: item.id },
                        `Now playing "${item.title || item.url}".`
                      )
                    }
                    className="inline-flex h-7 items-center gap-1 rounded-md bg-[#6B0F1A] px-2.5 text-[11px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
                  >
                    <Play className="h-3 w-3" />
                    <span>Play</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void sendMusicAction(
                        { action: 'remove_queue_item', itemId: item.id },
                        'Removed track from queue.'
                      )
                    }
                    aria-label="Remove queued track"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#dc2626]/30 text-[#991b1b] hover:bg-[#fef2f2] disabled:opacity-50 dark:border-[#f87171]/30 dark:text-[#fca5a5]"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
