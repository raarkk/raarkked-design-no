import { useEffect, useId, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { computeLiveMusicPositionSeconds, extractYouTubeVideoId } from '../lib/music';
import type { MusicPlaybackStateDTO } from '../types/wedding';

interface GlobalMusicSyncProps {
  music: MusicPlaybackStateDTO | null | undefined;
}

const USER_MUTE_STORAGE_KEY = 'wedding_user_music_muted';

function loadYouTubeApi(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.YT?.Player) return Promise.resolve(window.YT);
  return new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(window.YT);
    };
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.async = true;
      s.onerror = () => reject(new Error('Failed to load YouTube player API'));
      document.head.appendChild(s);
    }
    const poll = window.setInterval(() => {
      if (window.YT?.Player) {
        window.clearInterval(poll);
        resolve(window.YT);
      }
    }, 250);
  });
}

export function GlobalMusicSync({ music }: GlobalMusicSyncProps) {
  const [muted, setMuted] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(USER_MUTE_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytPlayerRef = useRef<any>(null);
  const ytDomId = useId().replace(/:/g, '_');
  const musicRef = useRef(music);
  const mutedRef = useRef(muted);
  const endedLockRef = useRef<string | null>(null);
  musicRef.current = music;
  mutedRef.current = muted;

  const hasTrack = Boolean(music?.url && music?.sourceType);
  const ytVideoId = music?.sourceType === 'youtube' ? extractYouTubeVideoId(music.url) : null;

  const reportTrackEnded = (expectedUrl: string) => {
    const key = `${expectedUrl}:${musicRef.current?.updatedAt || ''}`;
    if (endedLockRef.current === key) return;
    endedLockRef.current = key;
    void fetch('/api/music/ended', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedUrl }),
    })
      .catch(() => {})
      .finally(() => {
        window.setTimeout(() => {
          if (endedLockRef.current === key) endedLockRef.current = null;
        }, 2500);
      });
  };

  useEffect(() => {
    try {
      window.localStorage.setItem(USER_MUTE_STORAGE_KEY, String(muted));
    } catch {
      // ignore storage failure
    }
  }, [muted]);

  // Synchronize HTML5 <audio> playback for direct .mp3 / uploaded audio files
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    if (!music?.url || music.sourceType !== 'audio') {
      el.pause();
      el.removeAttribute('src');
      el.load();
      setAutoplayBlocked(false);
      return;
    }

    const expectedAbsolute = new URL(music.url, window.location.origin).href;
    if (el.src !== expectedAbsolute) {
      el.src = music.url;
    }
    el.muted = muted;

    const applyTarget = () => {
      const targetSec = computeLiveMusicPositionSeconds({
        isPlaying: music.isPlaying,
        positionMs: music.positionMs,
        updatedAt: music.updatedAt,
      });

      if (Math.abs((el.currentTime || 0) - targetSec) > 1.2) {
        try {
          el.currentTime = targetSec;
        } catch {
          // ignore pre-metadata seek error
        }
      }

      if (music.isPlaying) {
        void el
          .play()
          .then(() => setAutoplayBlocked(false))
          .catch(() => {
            setAutoplayBlocked(true);
          });
      } else {
        el.pause();
        setAutoplayBlocked(false);
      }
    };

    if (el.readyState >= 1) {
      applyTarget();
    } else {
      el.addEventListener('loadedmetadata', applyTarget, { once: true });
    }
  }, [music?.url, music?.sourceType, music?.isPlaying, music?.positionMs, music?.updatedAt, muted]);

  // Synchronize hidden YouTube IFrame playback
  useEffect(() => {
    if (!ytVideoId || music?.sourceType !== 'youtube') {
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
    void loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !YT?.Player) return;

        const targetSec = computeLiveMusicPositionSeconds({
          isPlaying: Boolean(music?.isPlaying),
          positionMs: music?.positionMs ?? 0,
          updatedAt: music?.updatedAt ?? null,
        });

        const syncPlayer = (player: any) => {
          try {
            if (mutedRef.current) player.mute?.();
            else player.unMute?.();

            const currentVid = player.getVideoData?.()?.video_id;
            if (currentVid && currentVid !== ytVideoId) {
              player.loadVideoById?.({
                videoId: ytVideoId,
                startSeconds: targetSec,
              });
            } else {
              const curTime = Number(player.getCurrentTime?.() ?? 0);
              if (Math.abs(curTime - targetSec) > 1.5) {
                player.seekTo?.(targetSec, true);
              }
            }

            if (musicRef.current?.isPlaying) {
              player.playVideo?.();
            } else {
              player.pauseVideo?.();
            }
          } catch {
            // ignore transient player API state error
          }
        };

        if (ytPlayerRef.current && typeof ytPlayerRef.current.seekTo === 'function') {
          syncPlayer(ytPlayerRef.current);
          return;
        }

        ytPlayerRef.current = new YT.Player(`yt-guest-${ytDomId}`, {
          height: '1',
          width: '1',
          videoId: ytVideoId,
          playerVars: {
            autoplay: music?.isPlaying ? 1 : 0,
            controls: 0,
            disablekb: 1,
            fs: 0,
            rel: 0,
            playsinline: 1,
            start: Math.floor(targetSec),
          },
          events: {
            onReady: (ev: any) => {
              if (!cancelled) syncPlayer(ev.target);
            },
            onStateChange: (ev: any) => {
              if (cancelled) return;
              if (ev?.data === 0) {
                const m = musicRef.current;
                if (m?.sourceType === 'youtube' && m.url && m.isPlaying) {
                  reportTrackEnded(m.url);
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
  }, [ytVideoId, music?.sourceType, music?.isPlaying, music?.positionMs, music?.updatedAt, muted, ytDomId]);

  // Periodic drift correction while playing
  useEffect(() => {
    if (!hasTrack || !music?.isPlaying) return;
    const id = window.setInterval(() => {
      const m = musicRef.current;
      if (!m || !m.isPlaying || !m.url) return;
      const targetSec = computeLiveMusicPositionSeconds({
        isPlaying: m.isPlaying,
        positionMs: m.positionMs,
        updatedAt: m.updatedAt,
      });

      if (m.sourceType === 'audio' && audioRef.current) {
        const cur = audioRef.current.currentTime || 0;
        if (Math.abs(cur - targetSec) > 1.8) {
          try {
            audioRef.current.currentTime = targetSec;
          } catch {
            // ignore
          }
        }
      } else if (m.sourceType === 'youtube' && ytPlayerRef.current?.getCurrentTime) {
        try {
          const cur = Number(ytPlayerRef.current.getCurrentTime() || 0);
          if (Math.abs(cur - targetSec) > 2.2) {
            ytPlayerRef.current.seekTo?.(targetSec, true);
          }
        } catch {
          // ignore
        }
      }
    }, 3000);
    return () => window.clearInterval(id);
  }, [hasTrack, music?.isPlaying]);

  // Resume playback seamlessly on first user interaction if browser blocked autoplay
  useEffect(() => {
    if (!hasTrack || !music?.isPlaying) return;
    const handleUnlock = () => {
      const m = musicRef.current;
      if (!m?.isPlaying) return;
      if (m.sourceType === 'audio' && audioRef.current && audioRef.current.paused) {
        const targetSec = computeLiveMusicPositionSeconds({
          isPlaying: m.isPlaying,
          positionMs: m.positionMs,
          updatedAt: m.updatedAt,
        });
        try {
          audioRef.current.currentTime = targetSec;
        } catch {
          // ignore
        }
        void audioRef.current
          .play()
          .then(() => setAutoplayBlocked(false))
          .catch(() => {});
      } else if (m.sourceType === 'youtube' && ytPlayerRef.current?.playVideo) {
        try {
          if (mutedRef.current) ytPlayerRef.current.mute?.();
          else ytPlayerRef.current.unMute?.();
          ytPlayerRef.current.playVideo();
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener('pointerdown', handleUnlock, { passive: true });
    window.addEventListener('keydown', handleUnlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
  }, [hasTrack, music?.isPlaying, autoplayBlocked]);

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

  if (!hasTrack) {
    return null;
  }

  return (
    <>
      <audio
        ref={audioRef}
        preload="auto"
        onEnded={() => {
          const m = musicRef.current;
          if (m?.sourceType === 'audio' && m.url && m.isPlaying) {
            reportTrackEnded(m.url);
          }
        }}
        className="hidden"
      />
      {ytVideoId && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed -left-[9999px] top-0 h-px w-px overflow-hidden opacity-0"
        >
          <div id={`yt-guest-${ytDomId}`} />
        </div>
      )}

      {/* Single Mute-Only Button for Users — No Mini Player or Seek/Stop/Back Controls */}
      <button
        type="button"
        onClick={() => {
          const nextMuted = !muted;
          setMuted(nextMuted);
          if (!nextMuted && music?.isPlaying) {
            if (music.sourceType === 'audio' && audioRef.current) {
              audioRef.current.muted = false;
              void audioRef.current.play().catch(() => {});
            } else if (music.sourceType === 'youtube' && ytPlayerRef.current) {
              ytPlayerRef.current.unMute?.();
              ytPlayerRef.current.playVideo?.();
            }
          }
        }}
        aria-label={muted ? 'Unmute background music' : 'Mute background music'}
        title={muted ? 'Unmute Music' : 'Mute Music'}
        className="fixed right-5 bottom-5 z-40 inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#E5C28E]/75 bg-white/95 text-[#6B0F1A] shadow-lg backdrop-blur-md transition-transform hover:scale-105 dark:border-[#C49243]/50 dark:bg-[#1C0D11]/95 dark:text-[#F3B6BE]"
      >
        {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
      </button>
    </>
  );
}
