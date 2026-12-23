/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence } from 'motion/react';
import { Code2, KeyRound, Lock, Power, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import { DEFAULT_WEDDING_SETTINGS } from './lib/default-settings';
import { GuestSessionContext } from './lib/guest-session-context';
import { buildAdaptiveThemeVars } from './lib/theme-palette';
import { ForegroundAtmosphere } from './components/AmbientBackdrop';
import { ColorSliderLoader } from './components/ColorSliderLoader';
import { GuestPortal } from './components/GuestPortal';
import { HamburgerMenu } from './components/HamburgerMenu';
import { AdminDashboard, type AdminTab } from './components/AdminDashboard';
import { AdminLoginModal } from './components/AdminLoginModal';
import { AccountPage } from './components/AccountPage';
import { AppUpdatePopupModal } from './components/AppUpdatePopupModal';
import { ChatPage } from './components/ChatPage';
import { CreditsPage } from './components/CreditsPage';
import { ErrorsPage } from './components/ErrorsPage';
import { GlobalMusicSync } from './components/GlobalMusicSync';
import { JustMonikaPage } from './components/JustMonikaPage';
import { LegalPage } from './components/LegalPage';
import { PicturesPage } from './components/PicturesPage';
import { ProfilePictureCropModal } from './components/ProfilePictureCropModal';
import { ReportPage } from './components/ReportPage';
import { ServerStatusPage } from './components/ServerStatusPage';
import { UpdateLogsPage } from './components/UpdateLogsPage';
import { CURRENT_APP_VERSION } from './data/updateLogs';
import { getUiCopy, type AppLanguage } from './lib/i18n';
import { resetAllScrollLocks } from './lib/scroll-lock';
import {
  readStoredVisualIntensity,
  VISUAL_INTENSITY_STORAGE_KEY,
  type VisualIntensity,
} from './lib/visual-intensity';
import burgundyBouquetImg from './assets/images/wedding_burgundy_bouquet_1794909973516.jpg';
import vineyardEstateImg from './assets/images/wedding_vineyard_estate_1794661586460.jpg';
import type {
  AdminRealtimeEvent,
  DesignPreset,
  GuestDTO,
  GuestLookupResult,
  SiteRuntimeStateDTO,
  UserBackupSettingsDTO,
  WeddingSettingsDTO,
} from './types/wedding';

type RoutePath =
  | '/idontwanttobehere'
  | '/Startsurvey'
  | '/iacceptyourconfession'
  | '/account'
  | '/iloveyou'
  | '/dontplaywithmyheart'
  | '/credits'
  | '/report'
  | '/server'
  | '/errors'
  | '/update'
  | '/livesessionpage'
  | '/just-monika'
  | '/terms'
  | '/privacy';

const SEEN_APP_VERSION_STORAGE_KEY = 'wedding_seen_app_version';
const DISMISSED_DEV_POPUP_KEY_PREFIX = 'wedding_dismissed_dev_popup_';

function isRemovedLegacyPath(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  return lower.startsWith('/songs') || lower.startsWith('/donate');
}

function readRouteState(): { route: RoutePath; inviteCode: string | null } {
  const pathname = window.location.pathname;
  const lower = pathname.toLowerCase();
  const codeMatch = pathname.match(/^\/(\d{6})\/?$/);
  if (codeMatch) {
    return { route: '/Startsurvey', inviteCode: codeMatch[1] };
  }
  if (isRemovedLegacyPath(pathname)) {
    return { route: '/idontwanttobehere', inviteCode: null };
  }
  if (lower.startsWith('/iacceptyourconfession') || lower.startsWith('/admin')) {
    return { route: '/iacceptyourconfession', inviteCode: null };
  }
  if (lower.startsWith('/account')) return { route: '/account', inviteCode: null };
  if (lower.startsWith('/iloveyou') || lower.startsWith('/picture')) {
    return { route: '/iloveyou', inviteCode: null };
  }
  if (lower.startsWith('/dontplaywithmyheart') || lower.startsWith('/chat')) {
    return { route: '/dontplaywithmyheart', inviteCode: null };
  }
  if (lower.startsWith('/livesessionpage')) return { route: '/livesessionpage', inviteCode: null };
  if (lower.startsWith('/just-monika')) return { route: '/just-monika', inviteCode: null };
  if (lower.startsWith('/errors')) return { route: '/errors', inviteCode: null };
  if (lower.startsWith('/report')) return { route: '/report', inviteCode: null };
  if (lower.startsWith('/server')) return { route: '/server', inviteCode: null };
  if (lower.startsWith('/credits')) return { route: '/credits', inviteCode: null };
  if (lower.startsWith('/update')) return { route: '/update', inviteCode: null };
  if (lower.startsWith('/terms')) return { route: '/terms', inviteCode: null };
  if (lower.startsWith('/privacy')) return { route: '/privacy', inviteCode: null };
  if (lower.startsWith('/startsurvey')) {
    return { route: '/Startsurvey', inviteCode: null };
  }
  return { route: '/idontwanttobehere', inviteCode: null };
}

function normalizePathToRoute(path: string): RoutePath {
  const clean = path.trim().toLowerCase();
  if (isRemovedLegacyPath(clean)) return '/idontwanttobehere';
  if (clean.startsWith('/iacceptyourconfession') || clean.startsWith('/admin')) {
    return '/iacceptyourconfession';
  }
  if (clean.startsWith('/account')) return '/account';
  if (clean.startsWith('/iloveyou') || clean.startsWith('/picture')) return '/iloveyou';
  if (clean.startsWith('/dontplaywithmyheart') || clean.startsWith('/chat')) {
    return '/dontplaywithmyheart';
  }
  if (clean.startsWith('/livesessionpage')) return '/livesessionpage';
  if (clean.startsWith('/just-monika')) return '/just-monika';
  if (clean.startsWith('/errors')) return '/errors';
  if (clean.startsWith('/report')) return '/report';
  if (clean.startsWith('/server')) return '/server';
  if (clean.startsWith('/credits')) return '/credits';
  if (clean.startsWith('/update')) return '/update';
  if (clean.startsWith('/terms')) return '/terms';
  if (clean.startsWith('/privacy')) return '/privacy';
  if (clean.startsWith('/startsurvey')) return '/Startsurvey';
  return '/idontwanttobehere';
}

function readInitialDarkMode(): boolean {
  try {
    const saved = window.localStorage.getItem('wedding_theme_mode');
    return saved === 'dark';
  } catch {
    return false;
  }
}

function readInitialLanguage(): AppLanguage {
  return 'en';
}

function readInitialGuestName(): string | null {
  try {
    const saved = window.localStorage.getItem('wedding_guest_session_name');
    return saved && saved.trim() ? saved.trim() : null;
  } catch {
    return null;
  }
}

function readInitialGuestToken(): string | null {
  try {
    const saved = window.localStorage.getItem('wedding_guest_session_token');
    return saved && saved.trim() ? saved.trim() : null;
  } catch {
    return null;
  }
}

function readInitialDesignPreset(): DesignPreset {
  try {
    const saved = window.localStorage.getItem('wedding_design_preset');
    if (
      saved === 'classic' ||
      saved === 'neon' ||
      saved === 'cinematic' ||
      saved === 'plain' ||
      saved === 'rose' ||
      saved === 'midnight'
    ) {
      return saved;
    }
    return 'classic';
  } catch {
    return 'classic';
  }
}

function readInitialPreloadEnabled(): boolean {
  try {
    const saved = window.localStorage.getItem('wedding_preload_pages');
    if (saved === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

function preloadImageUrl(src: string | null | undefined): Promise<void> {
  if (!src) return Promise.resolve();
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve();
    img.onerror = () => resolve();
    img.src = src;
  });
}

export default function App() {
  const [route, setRoute] = useState<RoutePath>(() => readRouteState().route);
  const [inviteCodeParam, setInviteCodeParam] = useState<string | null>(
    () => readRouteState().inviteCode
  );
  const [adminInitialTab, setAdminInitialTab] = useState<AdminTab>('guests');
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminEmail, setAdminEmail] = useState<string | null>(null);
  const [adminAuthError, setAdminAuthError] = useState<'invalid' | 'timeout' | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState(
    () => readRouteState().route === '/iacceptyourconfession'
  );
  const [isDark, setIsDark] = useState<boolean>(readInitialDarkMode);
  const language: AppLanguage = 'en';
  const [designPreset, setDesignPreset] = useState<DesignPreset>(readInitialDesignPreset);
  const [visualIntensity, setVisualIntensity] = useState<VisualIntensity>(readStoredVisualIntensity);
  const [preloadEnabled, setPreloadEnabled] = useState<boolean>(readInitialPreloadEnabled);
  const [bootProgress, setBootProgress] = useState<number>(12);
  const [bootStepLabel, setBootStepLabel] = useState<string>(() => getUiCopy('en').loader.preloadStepInit);
  const [preloadingActive, setPreloadingActive] = useState<boolean>(false);
  const [preloadProgress, setPreloadProgress] = useState<number>(100);
  const [preloadLastCompleted, setPreloadLastCompleted] = useState<boolean>(false);
  const [guestName, setGuestName] = useState<string | null>(readInitialGuestName);
  const [guestToken, setGuestToken] = useState<string | null>(readInitialGuestToken);
  const [guestProfile, setGuestProfile] = useState<GuestDTO | null>(null);
  const [runtimeState, setRuntimeState] = useState<SiteRuntimeStateDTO | null>(null);
  const [totalPeopleInDb, setTotalPeopleInDb] = useState<number | null>(null);
  const [updatePopupOpen, setUpdatePopupOpen] = useState<boolean>(false);
  const [chatVersion, setChatVersion] = useState<number>(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Self-service 4-digit passcode creation modal state (new & existing whitelist users)
  const [setupPinInput, setSetupPinInput] = useState('');
  const [setupPinConfirmInput, setSetupPinConfirmInput] = useState('');
  const [setupPinAck, setSetupPinAck] = useState(false);
  const [setupPinSaving, setSetupPinSaving] = useState(false);
  const [setupPinError, setSetupPinError] = useState<string | null>(null);

  // Dismissed Developer Pop Up tracking
  const [dismissedDevPopupStamp, setDismissedDevPopupStamp] = useState<string | null>(null);

  // 1-second closing loading animation state
  const [initialBootLoading, setInitialBootLoading] = useState<boolean>(true);
  const [routeLoading, setRouteLoading] = useState<boolean>(false);
  const [loaderClosing, setLoaderClosing] = useState<boolean>(false);
  const routeLoaderTimerRef = useRef<number | null>(null);
  const closingLoaderTimerRef = useRef<number | null>(null);

  // Global circular PFP editor modal state
  const [avatarModalOpen, setAvatarModalOpen] = useState<boolean>(false);
  const [avatarSaving, setAvatarSaving] = useState<boolean>(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  // Inline Developer Unlock inside maintenance /livesessionpage gate
  const [maintCodeInput, setMaintCodeInput] = useState('');
  const [maintChecking, setMaintChecking] = useState(false);
  const [maintError, setMaintError] = useState<string | null>(null);
  const [maintMonikaGate, setMaintMonikaGate] = useState<'claim' | 'verify' | null>(null);
  const [maintMonikaSecret, setMaintMonikaSecret] = useState('');

  const [registryVersion, setRegistryVersion] = useState<number>(0);
  const [settings, setSettings] = useState<WeddingSettingsDTO>({
    ...DEFAULT_WEDDING_SETTINGS,
    updatedAt: new Date().toISOString(),
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem('wedding_theme_mode', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage failures
    }
  }, [isDark]);

  useEffect(() => {
    document.documentElement.dataset.preset = designPreset;
    try {
      window.localStorage.setItem('wedding_design_preset', designPreset);
    } catch {
      // Ignore storage failures
    }
  }, [designPreset]);

  useEffect(() => {
    document.documentElement.dataset.visuals = visualIntensity;
    try {
      window.localStorage.setItem(VISUAL_INTENSITY_STORAGE_KEY, visualIntensity);
    } catch {
      // Ignore storage failures
    }
  }, [visualIntensity]);

  useEffect(() => {
    try {
      window.localStorage.setItem('wedding_preload_pages', preloadEnabled ? 'true' : 'false');
    } catch {
      // Ignore storage failures
    }
  }, [preloadEnabled]);

  const triggerClosingSequence = useCallback(() => {
    if (closingLoaderTimerRef.current) {
      window.clearTimeout(closingLoaderTimerRef.current);
    }
    setLoaderClosing(true);
    closingLoaderTimerRef.current = window.setTimeout(() => {
      setLoaderClosing(false);
      closingLoaderTimerRef.current = null;
    }, 1000);
  }, []);

  const triggerPreloadPages = useCallback(
    async (showOverlay = false) => {
      const loaderText = getUiCopy(language).loader;
      setPreloadingActive(true);
      setPreloadLastCompleted(false);
      setPreloadProgress(15);
      if (showOverlay) {
        setBootProgress(15);
        setBootStepLabel(loaderText.preloadStepInit);
        setInitialBootLoading(true);
      }

      try {
        setPreloadProgress(38);
        if (showOverlay) {
          setBootProgress(38);
          setBootStepLabel(loaderText.preloadStepSettings);
        }
        const [settingsData, runtimeData, guestCountData] = await Promise.all([
          fetch('/api/settings', { cache: 'no-store' })
            .then((res) => (res.ok ? res.json() : null))
            .catch(() => null),
          fetch('/api/runtime-state', { cache: 'no-store' })
            .then((res) => (res.ok ? res.json() : null))
            .catch(() => null),
          fetch('/api/guests/count', { cache: 'no-store' })
            .then((res) => (res.ok ? res.json() : null))
            .catch(() => null),
        ]);
        if (settingsData?.settings) {
          setSettings(settingsData.settings);
        }
        if (runtimeData?.state) {
          setRuntimeState(runtimeData.state);
        }
        if (typeof guestCountData?.totalPeople === 'number') {
          setTotalPeopleInDb(guestCountData.totalPeople);
        }

        setPreloadProgress(68);
        if (showOverlay) {
          setBootProgress(68);
          setBootStepLabel(loaderText.preloadStepAssets);
        }
        await Promise.allSettled([
          preloadImageUrl(settingsData?.settings?.frontPhotoData || settings.frontPhotoData || burgundyBouquetImg),
          preloadImageUrl(settingsData?.settings?.venuePhotoData || settings.venuePhotoData || vineyardEstateImg),
          typeof document !== 'undefined' && document.fonts ? document.fonts.ready : Promise.resolve(),
        ]);

        setPreloadProgress(88);
        if (showOverlay) {
          setBootProgress(88);
          setBootStepLabel(loaderText.preloadStepServer);
        }
        await fetch('/api/server/status', { cache: 'no-store' }).catch(() => null);

        setPreloadProgress(100);
        setPreloadLastCompleted(true);
        if (showOverlay) {
          setBootProgress(100);
          setBootStepLabel(loaderText.preloadStepReady);
          await new Promise((resolve) => window.setTimeout(resolve, 220));
          setInitialBootLoading(false);
          triggerClosingSequence();
        }
      } finally {
        setPreloadingActive(false);
      }
    },
    [language, settings.frontPhotoData, settings.venuePhotoData, triggerClosingSequence]
  );

  const getAdminUrlForState = useCallback(
    (hasToken: boolean, authErr: 'invalid' | 'timeout' | null) => {
      if (hasToken) return '/iacceptyourconfession?=Access';
      if (authErr) return '/iacceptyourconfession?=Error';
      return '/iacceptyourconfession?=Process';
    },
    []
  );

  const navigate = useCallback(
    (nextRoute: RoutePath, tab?: AdminTab) => {
      if (tab) setAdminInitialTab(tab);
      const changed = nextRoute !== route;
      if (changed) {
        if (routeLoaderTimerRef.current) {
          window.clearTimeout(routeLoaderTimerRef.current);
        }
        if (closingLoaderTimerRef.current) {
          window.clearTimeout(closingLoaderTimerRef.current);
        }
        setLoaderClosing(false);
        setRouteLoading(true);
        routeLoaderTimerRef.current = window.setTimeout(() => {
          setRouteLoading(false);
          routeLoaderTimerRef.current = null;
          triggerClosingSequence();
        }, 220);
      }
      if (nextRoute === '/iacceptyourconfession') {
        const nextAdminUrl = getAdminUrlForState(Boolean(adminToken), adminAuthError);
        const currentFull = `${window.location.pathname}${window.location.search}`;
        if (currentFull !== nextAdminUrl) {
          window.history.pushState({}, '', nextAdminUrl);
        }
      } else if (window.location.pathname !== nextRoute || window.location.search) {
        window.history.pushState({}, '', nextRoute);
      }
      setRoute(nextRoute);
      if (nextRoute !== '/Startsurvey') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [adminAuthError, adminToken, getAdminUrlForState, route, triggerClosingSequence]
  );

  useEffect(() => {
    return () => {
      if (routeLoaderTimerRef.current) {
        window.clearTimeout(routeLoaderTimerRef.current);
      }
      if (closingLoaderTimerRef.current) {
        window.clearTimeout(closingLoaderTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const pathname = window.location.pathname;
    const lower = pathname.toLowerCase();
    const isCode = /^\/\d{6}\/?$/.test(pathname);
    if (isRemovedLegacyPath(pathname) || pathname === '/' || pathname === '') {
      window.history.replaceState({}, '', '/idontwanttobehere');
      setRoute('/idontwanttobehere');
    } else if (!isCode && lower.startsWith('/picture')) {
      window.history.replaceState({}, '', '/iloveyou');
      setRoute('/iloveyou');
    } else if (!isCode && lower.startsWith('/chat')) {
      window.history.replaceState({}, '', '/dontplaywithmyheart');
      setRoute('/dontplaywithmyheart');
    } else if (!isCode && lower.startsWith('/admin')) {
      window.history.replaceState({}, '', getAdminUrlForState(Boolean(adminToken), adminAuthError));
      setRoute('/iacceptyourconfession');
    }
  }, [adminAuthError, adminToken, getAdminUrlForState]);

  useEffect(() => {
    const handlePopState = () => {
      if (isRemovedLegacyPath(window.location.pathname) || window.location.pathname === '/') {
        window.history.replaceState({}, '', '/idontwanttobehere');
        setRoute('/idontwanttobehere');
        setInviteCodeParam(null);
        return;
      }
      const next = readRouteState();
      setRoute(next.route);
      setInviteCodeParam(next.inviteCode);
      if (next.route === '/iacceptyourconfession' && !adminToken) {
        setLoginModalOpen(true);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [adminToken]);

  useEffect(() => {
    if (
      route !== '/idontwanttobehere' &&
      route !== '/Startsurvey' &&
      route !== '/livesessionpage'
    ) {
      resetAllScrollLocks();
    }
    if (route === '/iacceptyourconfession') {
      const targetUrl = getAdminUrlForState(Boolean(adminToken), adminAuthError);
      const currentFull = `${window.location.pathname}${window.location.search}`;
      if (currentFull !== targetUrl) {
        window.history.replaceState({}, '', targetUrl);
      }
      if (!adminToken) {
        setLoginModalOpen(true);
      }
    }
  }, [route, adminToken, adminAuthError, getAdminUrlForState]);

  // Live 1-second ticker when RESET_SESSION countdown or self-deletion timer is active
  useEffect(() => {
    if (!runtimeState?.resetActiveUntil && !guestProfile?.pendingDeleteAt) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => window.clearInterval(id);
  }, [runtimeState?.resetActiveUntil, guestProfile?.pendingDeleteAt]);

  const validatedGuestTokenRef = useRef<string | null>(null);
  const guestSessionEpochRef = useRef<number>(0);
  const guestTokenRef = useRef<string | null>(guestToken);
  guestTokenRef.current = guestToken;
  const guestProfileIdRef = useRef<number | null>(guestProfile?.id ?? null);
  guestProfileIdRef.current = guestProfile?.id ?? null;

  // Hydrate full GuestDTO profile from token or saved name on boot
  useEffect(() => {
    let active = true;
    const epoch = guestSessionEpochRef.current;

    if (guestToken) {
      if (validatedGuestTokenRef.current === guestToken && guestProfile) return;
      fetch('/api/guests/session', {
        cache: 'no-store',
        headers: { 'x-guest-token': guestToken },
      })
        .then((res) => {
          if (res.status === 401) {
            if (!active || guestSessionEpochRef.current !== epoch) return null;
            validatedGuestTokenRef.current = null;
            setGuestToken(null);
            setGuestName(null);
            setGuestProfile(null);
            try {
              window.localStorage.removeItem('wedding_guest_session_name');
              window.localStorage.removeItem('wedding_guest_session_token');
            } catch {
              // Ignore storage errors
            }
            return null;
          }
          return res.ok ? res.json() : null;
        })
        .then((result: GuestLookupResult | null) => {
          if (!active || !result || guestSessionEpochRef.current !== epoch) return;
          if (result.status === 'whitelist' && result.guestToken) {
            validatedGuestTokenRef.current = result.guestToken;
            setGuestToken(result.guestToken);
            if (result.guest) {
              setGuestProfile(result.guest);
              setGuestName(result.guest.fullName);
            }
            try {
              window.localStorage.setItem('wedding_guest_session_token', result.guestToken);
            } catch {
              // Ignore storage errors
            }
          }
        })
        .catch(() => {
          // Ignore transient network errors
        });

      return () => {
        active = false;
      };
    }

    if (!guestName) return;
    const lowerSaved = guestName.trim().toLowerCase();
    if (lowerSaved === 'developer' || lowerSaved === 'monika') return;

    fetch('/api/guests/lookup', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: guestName }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((result: GuestLookupResult | null) => {
        if (!active || !result || guestSessionEpochRef.current !== epoch) return;
        if (result.passcodeGate || result.status !== 'whitelist') {
          validatedGuestTokenRef.current = null;
          setGuestName(null);
          setGuestToken(null);
          setGuestProfile(null);
          try {
            window.localStorage.removeItem('wedding_guest_session_name');
            window.localStorage.removeItem('wedding_guest_session_token');
          } catch {
            // Ignore storage errors
          }
        } else if (result.status === 'whitelist' && result.guestToken) {
          validatedGuestTokenRef.current = result.guestToken;
          setGuestToken(result.guestToken);
          if (result.guest) {
            setGuestProfile(result.guest);
          }
          try {
            window.localStorage.setItem('wedding_guest_session_token', result.guestToken);
          } catch {
            // Ignore storage errors
          }
        }
      })
      .catch(() => {
        // Ignore transient network errors
      });
    return () => {
      active = false;
    };
  }, [guestName, guestToken, guestProfile]);

  // Keep guest live active status updated across all pages while signed in and visible
  useEffect(() => {
    if (!guestToken) return;
    let active = true;
    const sendPing = () => {
      if (!active) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      fetch('/api/chat/ping', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'x-guest-token': guestToken },
      }).catch(() => {
        // Ignore transient network errors
      });
    };

    sendPing();
    const timer = window.setInterval(sendPing, 45_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        sendPing();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [guestToken]);

  // Load saved wedding front-page settings, runtime state, preload pages & assets, and subscribe to live updates
  useEffect(() => {
    let active = true;
    let bootTimer: number | null = null;
    const loaderText = getUiCopy(readInitialLanguage()).loader;
    const shouldPreload = readInitialPreloadEnabled();

    const runBootPreload = async () => {
      try {
        if (!active) return;
        setBootProgress(20);
        setBootStepLabel(loaderText.preloadStepInit);

        setBootProgress(42);
        setBootStepLabel(loaderText.preloadStepSettings);
        const [settingsData, runtimeData, guestCountData] = await Promise.all([
          fetch('/api/settings')
            .then((res) => (res.ok ? res.json() : null))
            .catch(() => null),
          fetch('/api/runtime-state', { cache: 'no-store' })
            .then((res) => (res.ok ? res.json() : null))
            .catch(() => null),
          fetch('/api/guests/count', { cache: 'no-store' })
            .then((res) => (res.ok ? res.json() : null))
            .catch(() => null),
        ]);

        if (!active) return;
        if (settingsData?.settings) {
          setSettings(settingsData.settings);
        }
        const loadedRuntimeState: SiteRuntimeStateDTO | null = runtimeData?.state ?? null;
        if (loadedRuntimeState) {
          setRuntimeState(loadedRuntimeState);
        }
        if (typeof guestCountData?.totalPeople === 'number') {
          setTotalPeopleInDb(guestCountData.totalPeople);
        }

        if (shouldPreload) {
          setBootProgress(68);
          setBootStepLabel(loaderText.preloadStepAssets);
          await Promise.allSettled([
            preloadImageUrl(settingsData?.settings?.frontPhotoData || burgundyBouquetImg),
            preloadImageUrl(settingsData?.settings?.venuePhotoData || vineyardEstateImg),
            typeof document !== 'undefined' && document.fonts ? document.fonts.ready : Promise.resolve(),
          ]);

          if (!active) return;
          setBootProgress(86);
          setBootStepLabel(loaderText.preloadStepServer);
          await fetch('/api/server/status').catch(() => null);
        }

        if (!active) return;
        setBootProgress(100);
        setBootStepLabel(loaderText.preloadStepReady);
        setPreloadLastCompleted(shouldPreload);
      } finally {
        if (active) {
          bootTimer = window.setTimeout(() => {
            if (!active) return;
            setInitialBootLoading(false);
            triggerClosingSequence();
          }, 220);
        }
      }
    };

    void runBootPreload();

    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    const connectPublicWs = () => {
      if (!active) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${protocol}//${window.location.host}/ws/public`);
      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as AdminRealtimeEvent;
          if (parsed.type === 'settings:updated' && active) {
            setSettings(parsed.payload.settings);
          } else if (parsed.type === 'registry:changed' && active) {
            setRegistryVersion((prev) => prev + 1);
            fetch('/api/guests/count', { cache: 'no-store' })
              .then((res) => (res.ok ? res.json() : null))
              .then((countData) => {
                if (active && typeof countData?.totalPeople === 'number') {
                  setTotalPeopleInDb(countData.totalPeople);
                }
              })
              .catch(() => {
                // Ignore transient count refresh errors
              });
            const currentToken = guestTokenRef.current;
            if (currentToken) {
              const epoch = guestSessionEpochRef.current;
              fetch('/api/guests/session', {
                cache: 'no-store',
                headers: { 'x-guest-token': currentToken },
              })
                .then((res) => (res.ok ? res.json() : null))
                .then((result: GuestLookupResult | null) => {
                  if (!active || !result || guestSessionEpochRef.current !== epoch) return;
                  if (result.status === 'whitelist' && result.guest) {
                    setGuestProfile(result.guest);
                    setGuestName(result.guest.fullName);
                  }
                })
                .catch(() => {
                  // Ignore transient refresh failures
                });
            }
          } else if (parsed.type === 'guest:deleted' && active) {
            if (guestProfileIdRef.current === parsed.payload.guestId) {
              validatedGuestTokenRef.current = null;
              setGuestName(null);
              setGuestToken(null);
              setGuestProfile(null);
              try {
                window.localStorage.removeItem('wedding_guest_session_name');
                window.localStorage.removeItem('wedding_guest_session_token');
              } catch {
                // Ignore storage errors
              }
            }
          } else if (parsed.type === 'runtime:updated' && active) {
            setRuntimeState(parsed.payload.state);
          } else if (parsed.type === 'chat:updated' && active) {
            setChatVersion((prev) => prev + 1);
          }
        } catch {
          // Ignore malformed message
        }
      };
      ws.onclose = () => {
        if (!active) return;
        reconnectTimer = window.setTimeout(connectPublicWs, 4000);
      };
    };

    connectPublicWs();

    return () => {
      active = false;
      if (bootTimer) window.clearTimeout(bootTimer);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [triggerClosingSequence]);

  const handleAuthenticated = (token: string, email: string) => {
    setAdminAuthError(null);
    setAdminToken(token);
    setAdminEmail(email);
    setLoginModalOpen(false);
    setAdminInitialTab('guests');
    window.history.replaceState({}, '', '/iacceptyourconfession?=Access');
    setRoute('/iacceptyourconfession');
  };

  const handleSignOutAdmin = () => {
    setAdminAuthError(null);
    setAdminToken(null);
    setAdminEmail(null);
    navigate('/idontwanttobehere');
  };

  const handleSignOutGuest = useCallback(() => {
    guestSessionEpochRef.current += 1;
    validatedGuestTokenRef.current = null;
    setGuestName(null);
    setGuestToken(null);
    setGuestProfile(null);
    try {
      window.localStorage.removeItem('wedding_guest_session_name');
      window.localStorage.removeItem('wedding_guest_session_token');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleConsumeInviteCode = useCallback(() => {
    setInviteCodeParam(null);
  }, []);

  const handleResetToRootRoute = useCallback(() => {
    if (window.location.pathname !== '/idontwanttobehere') {
      window.history.replaceState({}, '', '/idontwanttobehere');
    }
    setRoute('/idontwanttobehere');
  }, []);

  const handleGuestAuthenticated = useCallback(
    (name: string | null, token: string | null, guest?: GuestDTO | null) => {
      guestSessionEpochRef.current += 1;
      if (!name) {
        validatedGuestTokenRef.current = null;
        try {
          window.localStorage.removeItem('wedding_guest_session_name');
          window.localStorage.removeItem('wedding_guest_session_token');
        } catch {
          // Ignore storage errors
        }
        setGuestName(null);
        setGuestToken(null);
        setGuestProfile(null);
        return;
      }
      if (token) {
        validatedGuestTokenRef.current = token;
      }
      setGuestName(name);
      setGuestToken(token);
      if (guest !== undefined) {
        setGuestProfile(guest);
      }
    },
    []
  );

  const handleSwitchGuestFromAccount = useCallback((result: GuestLookupResult) => {
    if (result.status !== 'whitelist' || !result.guest) return;
    guestSessionEpochRef.current += 1;
    validatedGuestTokenRef.current = result.guestToken || null;
    setGuestProfile(result.guest);
    setGuestName(result.guest.fullName);
    setGuestToken(result.guestToken || null);
    try {
      window.localStorage.setItem('wedding_guest_session_name', result.guest.fullName);
      if (result.guestToken) {
        window.localStorage.setItem('wedding_guest_session_token', result.guestToken);
      } else {
        window.localStorage.removeItem('wedding_guest_session_token');
      }
    } catch {
      // Ignore storage failures
    }
  }, []);

  const handleApplyBackupSettings = useCallback((restored: UserBackupSettingsDTO) => {
    setIsDark(Boolean(restored.isDark));
    if (restored.designPreset) {
      setDesignPreset(restored.designPreset);
    }
    setPreloadEnabled(Boolean(restored.preloadEnabled));
  }, []);

  const handleSettingsUpdated = useCallback((nextSettings: WeddingSettingsDTO) => {
    setSettings(nextSettings);
  }, []);

  const handleUpdateRuntimeState = useCallback(
    async (patch: Partial<SiteRuntimeStateDTO> & { triggerResetCountdown?: boolean }) => {
      const endpoint = guestToken
        ? '/api/developer/runtime-state'
        : adminToken
          ? '/api/admin/runtime-state'
          : null;
      if (!endpoint) return;

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (endpoint === '/api/developer/runtime-state' && guestToken) {
        headers['x-guest-token'] = guestToken;
      } else if (adminToken) {
        headers.Authorization = `Bearer ${adminToken}`;
      }

      const res = await fetch(endpoint, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.state) {
        setRuntimeState(data.state);
      }
    },
    [adminToken, guestToken]
  );

  const handleSaveAvatar = async (croppedDataUrl: string) => {
    if (!guestProfile || !guestToken) {
      setAvatarError('Please log in with your invitation first.');
      return;
    }
    try {
      setAvatarSaving(true);
      setAvatarError(null);
      const res = await fetch(`/api/guests/${guestProfile.id}/avatar`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-guest-token': guestToken,
        },
        body: JSON.stringify({ avatarData: croppedDataUrl }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'Could not save profile picture.');
      }
      if (data?.guest) {
        setGuestProfile(data.guest);
      } else {
        setGuestProfile((prev) => (prev ? { ...prev, avatarData: croppedDataUrl } : prev));
      }
      setAvatarModalOpen(false);
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : 'Could not save profile picture.');
    } finally {
      setAvatarSaving(false);
    }
  };

  const handleMaintenanceDevUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (maintMonikaGate) {
      const secret = maintMonikaSecret.trim();
      if (!secret) {
        setMaintError('Enter the private key to unlock.');
        return;
      }
      try {
        setMaintChecking(true);
        setMaintError(null);
        const res = await fetch('/api/guests/monika-unlock', {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ secret }),
        });
        const data = (await res.json()) as GuestLookupResult & { error?: string };
        if (!res.ok || data.status !== 'whitelist' || !data.guest || !data.guestToken) {
          setMaintError(data?.error || 'Verification failed.');
          return;
        }
        if (data.monikaDeviceToken) {
          try {
            window.localStorage.setItem('wedding_monika_device_token', data.monikaDeviceToken);
          } catch {
            // Ignore storage failures
          }
        }
        validatedGuestTokenRef.current = data.guestToken;
        setGuestName(data.guest.fullName);
        setGuestToken(data.guestToken);
        setGuestProfile(data.guest);
        try {
          window.localStorage.setItem('wedding_guest_session_name', data.guest.fullName);
          window.localStorage.setItem('wedding_guest_session_token', data.guestToken);
        } catch {
          // Ignore storage failures
        }
        setMaintCodeInput('');
        setMaintMonikaGate(null);
        setMaintMonikaSecret('');
        navigate('/livesessionpage');
      } catch {
        setMaintError('Network error verifying key.');
      } finally {
        setMaintChecking(false);
      }
      return;
    }

    const cleaned = maintCodeInput.trim().replace(/^\/+/, '');
    if (!cleaned) {
      setMaintError('Enter your Developer invite code or name.');
      return;
    }
    try {
      setMaintChecking(true);
      setMaintError(null);
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      try {
        const deviceToken = window.localStorage.getItem('wedding_monika_device_token');
        if (deviceToken) headers['x-monika-device-token'] = deviceToken;
      } catch {
        // Ignore storage read errors
      }
      const res = await fetch('/api/guests/lookup', {
        method: 'POST',
        cache: 'no-store',
        headers,
        body: JSON.stringify({ fullName: cleaned }),
      });
      const data = (await res.json()) as GuestLookupResult & { error?: string };
      if (!res.ok) {
        setMaintError(data?.error || 'Verification failed.');
        return;
      }
      if (data.monikaGate) {
        setMaintMonikaGate(data.monikaGate);
        setMaintMonikaSecret('');
        return;
      }
      if (data.monikaDeviceToken) {
        try {
          window.localStorage.setItem('wedding_monika_device_token', data.monikaDeviceToken);
        } catch {
          // Ignore storage failures
        }
      }
      const isDev = Boolean(
        data.guest?.isDeveloper || data.guest?.isMonika || data.guest?.role === 'developer'
      );
      const isVipAllowed = Boolean(
        runtimeState?.allowVipDuringMaintenance && data.guest?.role === 'vip'
      );
      if (data.status !== 'whitelist' || (!isDev && !isVipAllowed)) {
        setMaintError('Developer access required while session is under maintenance.');
        return;
      }
      if (data.guest && data.guestToken) {
        validatedGuestTokenRef.current = data.guestToken;
        setGuestName(data.guest.fullName);
        setGuestToken(data.guestToken);
        setGuestProfile(data.guest);
        try {
          window.localStorage.setItem('wedding_guest_session_name', data.guest.fullName);
          window.localStorage.setItem('wedding_guest_session_token', data.guestToken);
        } catch {
          // Ignore storage failures
        }
        setMaintCodeInput('');
        if (isDev) {
          navigate('/livesessionpage');
        }
      }
    } catch {
      setMaintError('Network error verifying developer code.');
    } finally {
      setMaintChecking(false);
    }
  };

  const isLoaderVisible = initialBootLoading || routeLoading || loaderClosing;
  const loaderOverlay = (
    <AnimatePresence>
      {isLoaderVisible && (
        <ColorSliderLoader
          key="global-color-slider-loader"
          variant="overlay"
          language={language}
          partnerNames={settings.partnerNames}
          progress={routeLoading ? 100 : bootProgress}
          stepLabel={routeLoading ? undefined : bootStepLabel}
          closing={!initialBootLoading && !routeLoading && loaderClosing}
        />
      )}
    </AnimatePresence>
  );

  const hasDevAccess = Boolean(
    adminToken ||
      guestProfile?.role === 'developer' ||
      guestProfile?.isDeveloper ||
      guestProfile?.isMonika
  );
  const hasVipMaintenanceBypass = Boolean(
    runtimeState?.allowVipDuringMaintenance && guestProfile?.role === 'vip'
  );

  const resetActiveUntilMs = runtimeState?.resetActiveUntil
    ? new Date(runtimeState.resetActiveUntil).getTime()
    : 0;
  const resetRemainingSec =
    resetActiveUntilMs > nowMs ? Math.ceil((resetActiveUntilMs - nowMs) / 1000) : 0;

  const isMaintenanceBlocked =
    route !== '/iacceptyourconfession' &&
    ((Boolean(runtimeState?.sessionEnded) && !hasDevAccess && !hasVipMaintenanceBypass) ||
      (route === '/livesessionpage' && !hasDevAccess));

  useEffect(() => {
    if (
      initialBootLoading ||
      routeLoading ||
      loaderClosing ||
      isMaintenanceBlocked ||
      route === '/iacceptyourconfession' ||
      route === '/update'
    ) {
      return;
    }
    try {
      const seenVersion = window.localStorage.getItem(SEEN_APP_VERSION_STORAGE_KEY);
      if (seenVersion !== CURRENT_APP_VERSION) {
        setUpdatePopupOpen(true);
      }
    } catch {
      setUpdatePopupOpen(true);
    }
  }, [initialBootLoading, isMaintenanceBlocked, loaderClosing, route, routeLoading]);

  const dismissUpdatePopup = useCallback(() => {
    try {
      window.localStorage.setItem(SEEN_APP_VERSION_STORAGE_KEY, CURRENT_APP_VERSION);
    } catch {
      // Ignore storage errors
    }
    setUpdatePopupOpen(false);
  }, []);

  const handleSetupPasscodeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!guestToken) return;
    const cleaned = setupPinInput.replace(/\D/g, '').slice(0, 4);
    const cleanedConfirm = setupPinConfirmInput.replace(/\D/g, '').slice(0, 4);
    if (!/^\d{4}$/.test(cleaned)) {
      setSetupPinError('Please choose a 4-digit passcode (0–9).');
      return;
    }
    if (cleaned !== cleanedConfirm) {
      setSetupPinError('Both 4-digit passcode fields must match.');
      return;
    }
    if (!setupPinAck) {
      setSetupPinError(
        'Please confirm that you will contact an Admin or Developer for a Passcode Reset if forgotten.'
      );
      return;
    }
    setSetupPinSaving(true);
    setSetupPinError(null);
    try {
      const res = await fetch('/api/guests/setup-passcode', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-guest-token': guestToken,
        },
        body: JSON.stringify({
          passcode: cleaned,
          confirmedResetPolicy: setupPinAck,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setSetupPinError(data?.error || 'Could not save your 4-digit passcode.');
        return;
      }
      if (data?.guest) {
        setGuestProfile(data.guest as GuestDTO);
      }
      setSetupPinInput('');
      setSetupPinConfirmInput('');
      setSetupPinAck(false);
    } catch {
      setSetupPinError('Network error while saving your 4-digit passcode.');
    } finally {
      setSetupPinSaving(false);
    }
  };

  const devPopupStamp =
    guestProfile?.developerMessageMode === 'popup' &&
    (guestProfile.developerMessage?.trim() || guestProfile.developerPopupHeadline?.trim())
      ? `${guestProfile.id}:${guestProfile.developerMessageAt || guestProfile.developerMessage || ''}`
      : null;

  let isDevPopupDismissed = false;
  if (devPopupStamp && guestProfile) {
    if (dismissedDevPopupStamp === devPopupStamp) {
      isDevPopupDismissed = true;
    } else {
      try {
        isDevPopupDismissed =
          window.localStorage.getItem(`${DISMISSED_DEV_POPUP_KEY_PREFIX}${guestProfile.id}`) ===
          devPopupStamp;
      } catch {
        isDevPopupDismissed = false;
      }
    }
  }

  const showDeveloperPopupModal = Boolean(
    devPopupStamp &&
      !isDevPopupDismissed &&
      !guestProfile?.needsPasscodeSetup &&
      route !== '/iacceptyourconfession'
  );

  const dismissDeveloperPopup = () => {
    if (!devPopupStamp || !guestProfile) return;
    setDismissedDevPopupStamp(devPopupStamp);
    try {
      window.localStorage.setItem(
        `${DISMISSED_DEV_POPUP_KEY_PREFIX}${guestProfile.id}`,
        devPopupStamp
      );
    } catch {
      // Ignore storage failures
    }
  };

  const sessionContextValue = {
    guestProfile,
    guestToken,
    runtimeState,
    totalPeopleInDb,
    language,
    designPreset,
    onChangeDesignPreset: setDesignPreset,
    visualIntensity,
    onChangeVisualIntensity: setVisualIntensity,
    preloadEnabled,
    onTogglePreloadEnabled: setPreloadEnabled,
    preloadingActive,
    preloadProgress,
    preloadLastCompleted,
    triggerPreloadPages,
    openAvatarModal: () => {
      setAvatarError(null);
      if (!guestProfile || !guestToken) {
        return;
      }
      setAvatarModalOpen(true);
    },
    onOpenAccount: () => navigate('/account'),
    onOpenPictures: () => navigate('/iloveyou'),
    onOpenChat: () => navigate('/dontplaywithmyheart'),
    onOpenReport: () => navigate('/report'),
    onOpenServer: () => navigate('/server'),
    onOpenLiveSession: () => navigate('/livesessionpage'),
    onOpenTerms: () => navigate('/terms'),
    onOpenPrivacy: () => navigate('/privacy'),
    onSignOutGuest: handleSignOutGuest,
    onUpdateRuntimeState: handleUpdateRuntimeState,
  };

  const adaptiveThemeVars = buildAdaptiveThemeVars(settings, isDark, designPreset);

  const pendingDeleteUntilMs = guestProfile?.pendingDeleteAt
    ? new Date(guestProfile.pendingDeleteAt).getTime()
    : 0;
  const pendingDeleteSec =
    pendingDeleteUntilMs > nowMs ? Math.ceil((pendingDeleteUntilMs - nowMs) / 1000) : 0;
  const pendingDeleteFormatted = `${String(Math.floor(pendingDeleteSec / 60)).padStart(2, '0')}:${String(pendingDeleteSec % 60).padStart(2, '0')}`;

  const resetNoticeBanner =
    resetRemainingSec > 0 ? (
      <div
        role="status"
        className="sticky top-0 z-40 border-b border-amber-400/50 bg-[#241608] px-4 py-2.5 text-center text-xs font-medium text-amber-100 shadow-sm"
      >
        <span className="inline-flex flex-wrap items-center justify-center gap-2">
          <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-300" />
          <span>
            Developer has reset session — returning to normal operation in{' '}
            <strong className="font-mono text-amber-300 tabular-nums">
              {resetRemainingSec}s
            </strong>
            .
          </span>
        </span>
      </div>
    ) : guestProfile?.pendingDeleteAt &&
      route !== '/account' &&
      route !== '/iacceptyourconfession' ? (
      <div
        role="status"
        className="sticky top-0 z-40 border-b border-red-400/40 bg-[#2a090d] px-4 py-2 text-center text-xs font-medium text-red-100 shadow-sm"
      >
        <span className="inline-flex flex-wrap items-center justify-center gap-2.5">
          <Trash2 className="h-3.5 w-3.5 text-red-300" />
          <span>
            Account scheduled for deletion in{' '}
            <strong className="font-mono text-red-200 tabular-nums">
              {pendingDeleteSec > 0 ? pendingDeleteFormatted : '00:00'}
            </strong>
            .
          </span>
          <button
            type="button"
            onClick={() => navigate('/account')}
            className="rounded-md bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-white/25"
          >
            Manage / Cancel
          </button>
        </span>
      </div>
    ) : null;

  const developerHudStrip =
    runtimeState?.showLiveLatencyHud && hasDevAccess ? (
      <div className="fixed bottom-4 left-3 z-30 rounded-lg border border-[#47242A] bg-[#160A0D]/95 px-3 py-1.5 font-mono text-[10px] text-[#F3B6BE] shadow-lg backdrop-blur-xs">
        DEV HUD · {route} · sessionEnded={String(Boolean(runtimeState.sessionEnded))} · uploadFreeze=
        {String(Boolean(runtimeState.pictureUploadFreeze))}
      </div>
    ) : null;

  const showJustMonikaCorner = Boolean(
    runtimeState?.justMonikaEnabled &&
      route !== '/iacceptyourconfession' &&
      route !== '/just-monika'
  );

  const justMonikaCornerElement = showJustMonikaCorner ? (
    <button
      type="button"
      onClick={() => navigate('/just-monika')}
      aria-label="Just.Monika"
      title="Just.Monika"
      className="fixed top-0 left-0 z-40 h-14 w-14 cursor-pointer border-0 bg-[#000000] p-0 text-left transition-transform hover:scale-[1.03] focus:outline-none sm:h-16 sm:w-16"
      style={{
        clipPath: 'polygon(0 0, 100% 0, 86% 24%, 64% 38%, 45% 65%, 24% 82%, 0 100%)',
        boxShadow: '2px 2px 14px rgba(0, 0, 0, 0.85)',
      }}
    >
      <span
        className="absolute top-2.5 left-2.5 flex h-5 w-5 items-center justify-center sm:top-3 sm:left-3 sm:h-6 sm:w-6"
        style={{
          filter:
            'drop-shadow(0 0 6px rgba(255, 30, 45, 0.95)) drop-shadow(0 0 12px rgba(255, 30, 45, 0.75))',
        }}
      >
        <svg viewBox="0 0 32 32" className="h-full w-full animate-spin" style={{ animationDuration: '6s' }}>
          <polygon points="16,2 30,16 16,30 2,16" fill="#FF1E2D" stroke="#FF808A" strokeWidth="1.5" />
        </svg>
      </span>
    </button>
  ) : null;

  return (
    <GuestSessionContext.Provider value={sessionContextValue}>
      {route === '/just-monika' && runtimeState?.justMonikaEnabled ? (
        <JustMonikaPage onReturnHome={() => navigate('/idontwanttobehere')} />
      ) : route === '/update' && !isMaintenanceBlocked ? (
        <div
          className={`preset-shell ${showJustMonikaCorner ? 'just-monika-corner-on' : ''}`}
          data-preset={designPreset}
          style={adaptiveThemeVars}
        >
          {justMonikaCornerElement}
          {loaderOverlay}
          {resetNoticeBanner}
          <UpdateLogsPage
            isDark={isDark}
            language={language}
            partnerNames={settings.partnerNames}
            onToggleTheme={() => setIsDark((prev) => !prev)}
            onOpenHome={() => navigate('/idontwanttobehere')}
            onOpenLogs={() => navigate('/update')}
            onOpenCredits={() => navigate('/credits')}
            onOpenAdmin={() => navigate('/iacceptyourconfession')}
          />
          <ProfilePictureCropModal
            isOpen={avatarModalOpen}
            saving={avatarSaving}
            error={avatarError}
            onClose={() => setAvatarModalOpen(false)}
            onSave={handleSaveAvatar}
          />
        </div>
      ) : (
        <div
          data-preset={designPreset}
          className={`preset-shell ${showJustMonikaCorner ? 'just-monika-corner-on' : ''} relative min-h-screen w-full overflow-x-clip bg-[#FFFFFF] text-[#2A080C] transition-colors duration-300 dark:bg-[#110709] dark:text-[#FAF2F2]`}
          style={adaptiveThemeVars}
        >
        {justMonikaCornerElement}
        {loaderOverlay}
        {resetNoticeBanner}
        {developerHudStrip}
        <ForegroundAtmosphere petalColor={settings.petalColor} isDark={isDark} />

        {isMaintenanceBlocked ? (
          <main className="relative z-10 flex min-h-screen flex-col px-4 py-8">
            <div className="jm-topbar mx-auto flex w-full max-w-4xl items-center gap-3 pb-4">
              <HamburgerMenu
                language={language}
                partnerNames={settings.partnerNames}
                onOpenHome={() => navigate('/idontwanttobehere')}
                onOpenLogs={() => navigate('/update')}
                onOpenCredits={() => navigate('/credits')}
                onOpenAdmin={() => navigate('/iacceptyourconfession')}
              />
              <span className="font-serif text-lg font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                {settings.partnerNames}
              </span>
            </div>

            <div className="flex flex-1 items-center justify-center">
              <div className="w-full max-w-md rounded-2xl border border-[#E9C9C6] bg-white p-7 text-center shadow-sm dark:border-[#3D1D22] dark:bg-[#1C0D11]">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#6B0F1A]/10 text-[#6B0F1A] dark:bg-[#D47A84]/15 dark:text-[#F3B6BE]">
                  <ShieldAlert className="h-6 w-6" />
                </div>
                <p className="mt-4 text-xs font-semibold tracking-[0.18em] uppercase text-[#6B0F1A] dark:text-[#C49243]">
                  {route === '/livesessionpage'
                    ? 'Developer Live Session Restricted'
                    : 'Maintenance Lockdown'}
                </p>
                <h1 className="mt-2 font-serif text-2xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                  {runtimeState?.maintenanceMessage || 'Website is under Maintenance...'}
                </h1>
                <p className="mt-2.5 text-sm leading-relaxed text-[#6D3840] dark:text-[#D6B8BC]">
                  {route === '/livesessionpage'
                    ? 'Only accounts with Developer access can enter Live Session during an active session lock.'
                    : 'Normal guest access is temporarily paused while the Developer runs maintenance. Enter a Developer invite code below to access Live Session.'}
                </p>

                <form onSubmit={handleMaintenanceDevUnlock} className="mt-5 space-y-3 text-left">
                  <label className="block text-xs font-medium text-[#4B1A21] dark:text-[#E5C9CD]">
                    {maintMonikaGate
                      ? maintMonikaGate === 'claim'
                        ? 'Single-User Key Setup'
                        : 'Private Key Required'
                      : 'Developer Access Verification'}
                  </label>
                  <div className="flex gap-2">
                    {maintMonikaGate ? (
                      <>
                        <input
                          type="password"
                          value={maintMonikaSecret}
                          onChange={(e) => setMaintMonikaSecret(e.target.value)}
                          placeholder={
                            maintMonikaGate === 'claim'
                              ? 'Create secret key (6+ chars)'
                              : 'Enter secret key'
                          }
                          className="h-10 min-w-0 flex-1 rounded-lg border border-[#E9C9C6] bg-white px-3 text-sm text-[#2A080C] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#12080A] dark:text-[#FAF2F2]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setMaintMonikaGate(null);
                            setMaintMonikaSecret('');
                            setMaintError(null);
                          }}
                          className="inline-flex h-10 items-center rounded-lg border border-[#E9C9C6] px-3 text-xs font-medium text-[#6D3840] dark:border-[#47242A] dark:text-[#D6B8BC]"
                        >
                          Back
                        </button>
                      </>
                    ) : (
                      <input
                        type="password"
                        value={maintCodeInput}
                        onChange={(e) => setMaintCodeInput(e.target.value)}
                        placeholder="Developer Code or Name"
                        className="h-10 min-w-0 flex-1 rounded-lg border border-[#E9C9C6] bg-white px-3 text-sm text-[#2A080C] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#12080A] dark:text-[#FAF2F2]"
                      />
                    )}
                    <button
                      type="submit"
                      disabled={maintChecking}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#6B0F1A] px-4 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      <Code2 className="h-3.5 w-3.5" />
                      <span>{maintChecking ? 'Checking...' : 'Enter'}</span>
                    </button>
                  </div>
                  {maintError && (
                    <p className="rounded-lg border border-[#dc2626]/25 bg-[#dc2626]/5 px-3 py-2 text-xs text-[#991b1b] dark:text-[#fecaca]">
                      {maintError}
                    </p>
                  )}
                </form>

                <p className="mt-5 border-t border-[#E9C9C6] pt-4 text-xs text-[#6D3840] dark:border-[#3D1D22] dark:text-[#D6B8BC]">
                  Use the Hamburger Menu to switch pages.
                </p>
              </div>
            </div>
          </main>
        ) : route === '/iacceptyourconfession' ? (
          <AdminDashboard
            token={adminToken}
            adminEmail={adminEmail}
            settings={settings}
            initialTab={adminInitialTab}
            isDark={isDark}
            language={language}
            onToggleTheme={() => setIsDark((prev) => !prev)}
            onSettingsUpdated={handleSettingsUpdated}
            onRequestAuth={() => setLoginModalOpen(true)}
            onExitToPortal={() => navigate('/idontwanttobehere')}
            onNavigatePath={(path) => navigate(normalizePathToRoute(path))}
            onSignOut={handleSignOutAdmin}
          />
        ) : route === '/account' ? (
          <AccountPage
            settings={settings}
            isDark={isDark}
            language={language}
            guestProfile={guestProfile}
            guestToken={guestToken}
            onToggleTheme={() => setIsDark((prev) => !prev)}
            onOpenAvatarModal={() => {
              setAvatarError(null);
              setAvatarModalOpen(true);
            }}
            onGuestUpdated={(updated) => {
              setGuestProfile(updated);
              setGuestName(updated.fullName);
              try {
                window.localStorage.setItem('wedding_guest_session_name', updated.fullName);
              } catch {
                // Ignore storage failures
              }
            }}
            onSwitchGuest={handleSwitchGuestFromAccount}
            onSignOut={handleSignOutGuest}
            onOpenHome={() => navigate('/idontwanttobehere')}
            onOpenLogs={() => navigate('/update')}
            onOpenCredits={() => navigate('/credits')}
            onOpenAdmin={() => navigate('/iacceptyourconfession')}
          />
        ) : route === '/iloveyou' ? (
          <PicturesPage
            settings={settings}
            isDark={isDark}
            adminToken={adminToken}
            onToggleTheme={() => setIsDark((prev) => !prev)}
            onOpenHome={() => navigate('/idontwanttobehere')}
            onOpenLogs={() => navigate('/update')}
            onOpenCredits={() => navigate('/credits')}
            onOpenAdmin={() => navigate('/iacceptyourconfession')}
          />
        ) : route === '/dontplaywithmyheart' ? (
          <ChatPage
            settings={settings}
            isDark={isDark}
            language={language}
            chatVersion={chatVersion}
            onToggleTheme={() => setIsDark((prev) => !prev)}
            onOpenHome={() => navigate('/idontwanttobehere')}
            onOpenLogs={() => navigate('/update')}
            onOpenCredits={() => navigate('/credits')}
            onOpenAdmin={() => navigate('/iacceptyourconfession')}
            onOpenTerms={() => navigate('/terms')}
            onOpenPrivacy={() => navigate('/privacy')}
          />
        ) : route === '/terms' || route === '/privacy' ? (
          <LegalPage
            mode={route === '/terms' ? 'terms' : 'privacy'}
            settings={settings}
            isDark={isDark}
            language={language}
            onToggleTheme={() => setIsDark((prev) => !prev)}
            onOpenHome={() => navigate('/idontwanttobehere')}
            onOpenLogs={() => navigate('/update')}
            onOpenCredits={() => navigate('/credits')}
            onOpenAdmin={() => navigate('/iacceptyourconfession')}
            onOpenTerms={() => navigate('/terms')}
            onOpenPrivacy={() => navigate('/privacy')}
          />
        ) : route === '/errors' ? (
          <ErrorsPage
            partnerNames={settings.partnerNames}
            onOpenHome={() => navigate('/idontwanttobehere')}
            onOpenLogs={() => navigate('/update')}
            onOpenCredits={() => navigate('/credits')}
            onOpenAdmin={() => navigate('/iacceptyourconfession')}
          />
        ) : route === '/report' ? (
          <ReportPage
            settings={settings}
            isDark={isDark}
            language={language}
            onToggleTheme={() => setIsDark((prev) => !prev)}
            onOpenHome={() => navigate('/idontwanttobehere')}
            onOpenLogs={() => navigate('/update')}
            onOpenCredits={() => navigate('/credits')}
            onOpenAdmin={() => navigate('/iacceptyourconfession')}
            guestName={guestName || undefined}
            isDeveloper={Boolean(guestProfile?.isDeveloper || guestProfile?.role === 'developer')}
            isAdmin={Boolean(adminToken)}
            adminToken={adminToken}
          />
        ) : route === '/server' ? (
          <ServerStatusPage
            settings={settings}
            isDark={isDark}
            language={language}
            onToggleTheme={() => setIsDark((prev) => !prev)}
            onOpenHome={() => navigate('/idontwanttobehere')}
            onOpenLogs={() => navigate('/update')}
            onOpenCredits={() => navigate('/credits')}
            onOpenAdmin={() => navigate('/iacceptyourconfession')}
            isAdmin={Boolean(adminToken)}
            adminToken={adminToken}
          />
        ) : route === '/credits' ? (
          <CreditsPage
            settings={settings}
            isDark={isDark}
            language={language}
            onToggleTheme={() => setIsDark((prev) => !prev)}
            onOpenHome={() => navigate('/idontwanttobehere')}
            onOpenLogs={() => navigate('/update')}
            onOpenCredits={() => navigate('/credits')}
            onOpenAdmin={() => navigate('/iacceptyourconfession')}
          />
        ) : (
          <>
            {route === '/livesessionpage' && hasDevAccess && (
              <div className="relative z-20 border-b border-[#C49243]/35 bg-[#2A080C] px-4 py-2.5 text-xs text-[#FAF2F2]">
                <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Code2 className="h-4 w-4 text-[#F3B6BE]" />
                    <span className="font-semibold">Developer Live Session</span>
                    <span className="text-[#F3B6BE]/85">
                      · {runtimeState?.sessionEnded ? 'Maintenance Active for Guests' : 'Public Live'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateRuntimeState({
                          sessionEnded: !runtimeState?.sessionEnded,
                        })
                      }
                      className="inline-flex h-8 items-center gap-1 rounded-md bg-white/15 px-2.5 text-[11px] font-semibold hover:bg-white/25"
                    >
                      <Power className="h-3 w-3" />
                      <span>{runtimeState?.sessionEnded ? 'Resume Public' : 'END SESSION'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateRuntimeState({ triggerResetCountdown: true })
                      }
                      className="inline-flex h-8 items-center gap-1 rounded-md bg-amber-500/20 px-2.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/30"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>RESET_SESSION</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
            <GuestPortal
              settings={settings}
              isDark={isDark}
              language={language}
              registryVersion={registryVersion}
              inviteCodeParam={inviteCodeParam}
              startInSurvey={route === '/Startsurvey'}
              onConsumeInviteCode={handleConsumeInviteCode}
              onResetToRootRoute={handleResetToRootRoute}
              onGuestAuthenticated={handleGuestAuthenticated}
              onApplyBackupSettings={handleApplyBackupSettings}
              onToggleTheme={() => setIsDark((prev) => !prev)}
              onOpenHome={() => navigate('/idontwanttobehere')}
              onOpenLogs={() => navigate('/update')}
              onOpenCredits={() => navigate('/credits')}
              onOpenAdmin={() => navigate('/iacceptyourconfession')}
            />
          </>
        )}

        <ProfilePictureCropModal
          isOpen={avatarModalOpen}
          saving={avatarSaving}
          error={avatarError}
          onClose={() => setAvatarModalOpen(false)}
          onSave={handleSaveAvatar}
        />

        <AdminLoginModal
          open={loginModalOpen}
          onClose={() => setLoginModalOpen(false)}
          onAuthenticated={handleAuthenticated}
          onAuthError={(kind) => setAdminAuthError(kind)}
          onRetryAttempt={() => setAdminAuthError(null)}
        />
        </div>
        )}

      {/* Whitelist 4-Digit Passcode Self-Setup Overlay */}
      {guestProfile?.needsPasscodeSetup && guestToken && route !== '/iacceptyourconfession' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create Your 4-Digit Passcode"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={handleSetupPasscodeSubmit}
            className="w-full max-w-md rounded-2xl border border-[#E5C28E]/70 bg-white p-6 shadow-2xl dark:border-[#3B1E23] dark:bg-[#1C0D11]"
          >
            <div className="flex items-center gap-2.5 text-xs font-semibold tracking-[0.16em] uppercase text-[#6B0F1A] dark:text-[#F3B6BE]">
              <KeyRound className="h-4 w-4" />
              <span>Whitelist Account Setup</span>
            </div>
            <h2 className="mt-2 font-serif text-2xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
              Create Your 4-Digit Passcode
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#6D3840] dark:text-[#CBB0B4]">
              Hi <strong className="text-[#2A080C] dark:text-[#FAF2F2]">{guestProfile.fullName}</strong>, choose your own private 4-digit passcode to protect your invitation—no admin needed.
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="setup-four-digit-pin"
                  className="mb-1.5 block text-xs font-medium text-[#2A080C] dark:text-[#FAF2F2]"
                >
                  Choose 4-Digit Passcode
                </label>
                <input
                  id="setup-four-digit-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  autoFocus
                  value={setupPinInput}
                  onChange={(e) => {
                    setSetupPinInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                    if (setupPinError) setSetupPinError(null);
                  }}
                  placeholder="••••"
                  className="h-12 w-full rounded-xl border border-[#E5C28E]/75 bg-[#FAF7F5] px-4 text-center font-mono text-2xl tracking-[0.45em] text-[#2A080C] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                />
              </div>

              <div>
                <label
                  htmlFor="setup-four-digit-pin-confirm"
                  className="mb-1.5 block text-xs font-medium text-[#2A080C] dark:text-[#FAF2F2]"
                >
                  Confirm 4-Digit Passcode
                </label>
                <input
                  id="setup-four-digit-pin-confirm"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={setupPinConfirmInput}
                  onChange={(e) => {
                    setSetupPinConfirmInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                    if (setupPinError) setSetupPinError(null);
                  }}
                  placeholder="••••"
                  className="h-12 w-full rounded-xl border border-[#E5C28E]/75 bg-[#FAF7F5] px-4 text-center font-mono text-2xl tracking-[0.45em] text-[#2A080C] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                />
              </div>
            </div>

            <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#E5C28E]/55 bg-[#FFF9F2] p-3 text-xs leading-relaxed text-[#2A080C] dark:border-[#3B1E23] dark:bg-[#160A0D] dark:text-[#FAF2F2]">
              <input
                type="checkbox"
                checked={setupPinAck}
                onChange={(e) => {
                  setSetupPinAck(e.target.checked);
                  if (setupPinError) setSetupPinError(null);
                }}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#6B0F1A]"
              />
              <span>
                I confirm that if I ever forget my 4-digit passcode, I will contact an <strong>Admin or Developer</strong> for a Passcode Reset.
              </span>
            </label>

            {setupPinError && (
              <p className="mt-3 rounded-lg border border-[#dc2626]/25 bg-[#dc2626]/5 px-3 py-2 text-xs text-[#991b1b] dark:bg-[#7f1d1d]/30 dark:text-[#fecaca]">
                {setupPinError}
              </p>
            )}

            <div className="mt-5 flex items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={handleSignOutGuest}
                className="h-10 rounded-xl border border-[#E5C28E]/70 px-4 text-xs font-medium text-[#6D3840] hover:bg-[#FFF5F5] dark:border-[#47242A] dark:text-[#CBB0B4]"
              >
                Sign Out
              </button>
              <button
                type="submit"
                disabled={setupPinSaving}
                className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[#6B0F1A] px-5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-55"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>{setupPinSaving ? 'Saving...' : 'Save My 4-Digit Passcode'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Developer Pop Up Message Modal */}
      {showDeveloperPopupModal && guestProfile && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Message from Developer Pop Up"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E5C28E]/70 bg-white p-6 shadow-2xl dark:border-[#3B1E23] dark:bg-[#1C0D11]">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-[0.16em] uppercase text-[#6B0F1A] dark:text-[#F3B6BE]">
              <Code2 className="h-4 w-4" />
              <span>Message from Developer</span>
            </div>
            <h2 className="mt-2 font-serif text-2xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
              {guestProfile.developerPopupHeadline?.trim() || 'Developer Announcement'}
            </h2>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-[#4B1A21] dark:text-[#E5D5D7]">
              {guestProfile.developerMessage}
            </p>
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={dismissDeveloperPopup}
                className="inline-flex h-10 items-center justify-center rounded-xl bg-[#6B0F1A] px-5 text-xs font-semibold text-white hover:opacity-90"
              >
                Okay, Got It
              </button>
            </div>
          </div>
        </div>
      )}

      {route !== '/iacceptyourconfession' && <GlobalMusicSync music={runtimeState?.music} />}
      <AppUpdatePopupModal
        open={updatePopupOpen}
        onDismiss={() => dismissUpdatePopup()}
      />
    </GuestSessionContext.Provider>
  );
}
