import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion, type Variants } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Camera,
  Check,
  Clock,
  Code2,
  Crown,
  ExternalLink,
  Heart,
  Images,
  KeyRound,
  Lock,
  MapPin,
  Megaphone,
  Moon,
  Palette,
  Power,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sun,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  GuestDTO,
  GuestLookupResult,
  UserBackupSettingsDTO,
  WeddingSettingsDTO,
} from '../types/wedding';
import { DRESS_CODE_SWATCHES } from '../lib/default-settings';
import { useGuestSession } from '../lib/guest-session-context';
import {
  formatPersonName,
  getUiCopy,
  translateCreditRole,
  translateSettingText,
  type AppLanguage,
} from '../lib/i18n';
import { acquireScrollLock, releaseScrollLock } from '../lib/scroll-lock';
import { CelebrationBurst } from './CelebrationBurst';
import { ColorSliderLoader } from './ColorSliderLoader';
import { HamburgerMenu } from './HamburgerMenu';
import { PortalFooter } from './PortalFooter';
import { PostCountAvatar } from './PostCountAvatar';
import { WeddingCountdown } from './WeddingCountdown';
import burgundyBouquetImg from '../assets/images/wedding_burgundy_bouquet_1794909973516.jpg';
import vineyardEstateImg from '../assets/images/wedding_vineyard_estate_1794661586460.jpg';
import floralCrestImg from '../assets/images/wedding_floral_crest_1794661586602.jpg';

const GUEST_SESSION_STORAGE_KEY = 'wedding_guest_session_name';
const GUEST_TOKEN_STORAGE_KEY = 'wedding_guest_session_token';
const MONIKA_DEVICE_TOKEN_STORAGE_KEY = 'wedding_monika_device_token';
const SMOOTH_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface GuestPortalProps {
  settings: WeddingSettingsDTO;
  isDark: boolean;
  language: AppLanguage;
  registryVersion?: number;
  inviteCodeParam?: string | null;
  startInSurvey?: boolean;
  onConsumeInviteCode?: () => void;
  onResetToRootRoute?: () => void;
  onGuestAuthenticated?: (
    guestName: string | null,
    guestToken: string | null,
    guest?: GuestDTO | null
  ) => void;
  onApplyBackupSettings?: (settings: UserBackupSettingsDTO) => void;
  onToggleTheme: () => void;
  onOpenHome?: () => void;
  onOpenLogs: () => void;
  onOpenCredits: () => void;
  onOpenAdmin: () => void;
}

type PortalViewState =
  | { kind: 'login' }
  | { kind: 'whitelist'; data: GuestLookupResult; justSubmitted: boolean }
  | { kind: 'unknown'; data: GuestLookupResult }
  | { kind: 'blacklist'; data: GuestLookupResult };

type PortalPageId = 'invitation' | 'venue' | 'dress' | 'gallery' | 'rsvp' | 'credits';

const PORTAL_PAGE_IDS: readonly PortalPageId[] = [
  'invitation',
  'venue',
  'dress',
  'gallery',
  'rsvp',
  'credits',
];

export function GuestPortal({
  settings,
  isDark,
  language,
  registryVersion = 0,
  inviteCodeParam = null,
  startInSurvey = false,
  onConsumeInviteCode,
  onResetToRootRoute,
  onGuestAuthenticated,
  onApplyBackupSettings,
  onToggleTheme,
  onOpenHome,
  onOpenLogs,
  onOpenCredits,
  onOpenAdmin,
}: GuestPortalProps) {
  const [view, setView] = useState<PortalViewState>({ kind: 'login' });
  const [frontImgFailed, setFrontImgFailed] = useState(false);
  const [venueImgFailed, setVenueImgFailed] = useState(false);
  const [activePage, setActivePage] = useState<PortalPageId>('invitation');
  const [pageDirection, setPageDirection] = useState<1 | -1>(1);
  const prefersReducedMotion = useReducedMotion();
  const copy = getUiCopy(language);

  // Login form
  const [fullNameInput, setFullNameInput] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [monikaGate, setMonikaGate] = useState<'claim' | 'verify' | null>(null);
  const [monikaSecretInput, setMonikaSecretInput] = useState('');
  const [recoverMode, setRecoverMode] = useState(false);
  const [backupCodeInput, setBackupCodeInput] = useState('');
  const [recoverBanner, setRecoverBanner] = useState<string | null>(null);
  const [passcodeGate, setPasscodeGate] = useState<{
    guestId: number;
    fullName: string;
    backupSettings?: UserBackupSettingsDTO;
    wasDeleted?: boolean;
    fromRecovery?: boolean;
  } | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [restoringSession, setRestoringSession] = useState<boolean>(() => {
    if (inviteCodeParam) return true;
    try {
      return Boolean(window.localStorage.getItem(GUEST_SESSION_STORAGE_KEY));
    } catch {
      return false;
    }
  });

  // Survey form
  const [attending, setAttending] = useState<boolean | null>(null);
  const [absenceReason, setAbsenceReason] = useState('');
  const [attendanceScope, setAttendanceScope] = useState<string>('Ceremony & Reception');
  const [songRequest, setSongRequest] = useState('');
  const [coupleMessage, setCoupleMessage] = useState('');
  const [surveySubmitting, setSurveySubmitting] = useState(false);
  const [surveyError, setSurveyError] = useState<string | null>(null);

  // Unknown access request form
  const [requestName, setRequestName] = useState('');
  const [requestNote, setRequestNote] = useState('');
  const [requestSubmitting, setRequestSubmitting] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);

  const lastQueriedNameRef = useRef<string>('');
  const redeemedInviteCodeRef = useRef<string | null>(null);
  const shouldScrollToSurveyRef = useRef<boolean>(Boolean(inviteCodeParam || startInSurvey));
  const startInSurveyRef = useRef<boolean>(startInSurvey);
  startInSurveyRef.current = startInSurvey;
  const onGuestAuthenticatedRef = useRef(onGuestAuthenticated);
  onGuestAuthenticatedRef.current = onGuestAuthenticated;
  const onConsumeInviteCodeRef = useRef(onConsumeInviteCode);
  onConsumeInviteCodeRef.current = onConsumeInviteCode;
  const onResetToRootRouteRef = useRef(onResetToRootRoute);
  onResetToRootRouteRef.current = onResetToRootRoute;
  const copyRef = useRef(copy);
  copyRef.current = copy;
  const viewRef = useRef(view);
  viewRef.current = view;
  const authEpochRef = useRef<number>(0);
  const initialRestoreDoneRef = useRef<boolean>(false);

  // Lock document scrolling only while on the unauthenticated Log In Screen
  useEffect(() => {
    const isGateView = view.kind !== 'whitelist';
    if (isGateView) {
      acquireScrollLock('guest-gate');
      window.scrollTo({ top: 0, behavior: 'auto' });
    } else {
      releaseScrollLock('guest-gate');
    }
    return () => {
      releaseScrollLock('guest-gate');
    };
  }, [view.kind]);

  const {
    guestProfile,
    guestToken,
    runtimeState,
    totalPeopleInDb,
    visualIntensity,
    openAvatarModal,
    onOpenPictures,
    onUpdateRuntimeState,
  } = useGuestSession();
  const [devBusyKey, setDevBusyKey] = useState<string | null>(null);
  const [devGlobalDraft, setDevGlobalDraft] = useState<string>(
    runtimeState?.globalMessage || ''
  );
  const [devGlobalStatus, setDevGlobalStatus] = useState<string | null>(null);
  const [devGuests, setDevGuests] = useState<GuestDTO[]>([]);
  const [devGuestsLoading, setDevGuestsLoading] = useState<boolean>(false);
  const [devSelectedGuestId, setDevSelectedGuestId] = useState<string>('');
  const [devGuestMsgDraft, setDevGuestMsgDraft] = useState<string>('');
  const [devGuestMsgMode, setDevGuestMsgMode] = useState<'message' | 'popup'>('message');
  const [devGuestPopupHeadline, setDevGuestPopupHeadline] = useState<string>('');
  const [devGuestMsgStatus, setDevGuestMsgStatus] = useState<string | null>(null);

  useEffect(() => {
    setDevGlobalDraft(runtimeState?.globalMessage || '');
  }, [runtimeState?.globalMessage]);

  const persistGuestSession = useCallback(
    (
      name: string | null,
      token: string | null = null,
      guestObj: GuestDTO | null = null
    ) => {
      try {
        if (name) {
          window.localStorage.setItem(GUEST_SESSION_STORAGE_KEY, name);
          if (token) {
            window.localStorage.setItem(GUEST_TOKEN_STORAGE_KEY, token);
          }
        } else {
          window.localStorage.removeItem(GUEST_SESSION_STORAGE_KEY);
          window.localStorage.removeItem(GUEST_TOKEN_STORAGE_KEY);
        }
      } catch {
        // Ignore storage errors
      }
      onGuestAuthenticatedRef.current?.(name, name ? token : null, name ? guestObj : null);
    },
    []
  );

  const applyLookupResult = useCallback(
    (result: GuestLookupResult, rawQuery: string) => {
      if (result.monikaDeviceToken) {
        try {
          window.localStorage.setItem(MONIKA_DEVICE_TOKEN_STORAGE_KEY, result.monikaDeviceToken);
        } catch {
          // Ignore storage failures
        }
      }
      if (result.status === 'whitelist') {
        const displayName = result.guest?.fullName || rawQuery;
        let existingToken: string | null = null;
        try {
          existingToken = window.localStorage.getItem(GUEST_TOKEN_STORAGE_KEY);
        } catch {
          existingToken = null;
        }
        persistGuestSession(
          displayName,
          result.guestToken ?? existingToken,
          result.guest ?? null
        );
        setView((prev) => {
          if (prev.kind === 'whitelist' && prev.data.guest?.id === result.guest?.id) {
            return {
              kind: 'whitelist',
              justSubmitted: prev.justSubmitted,
              data: result,
            };
          }
          setAttending(null);
          setAbsenceReason('');
          setAttendanceScope('Ceremony & Reception');
          setSongRequest('');
          setCoupleMessage('');
          setSurveyError(null);
          return { kind: 'whitelist', data: result, justSubmitted: false };
        });
      } else if (result.status === 'blacklist') {
        persistGuestSession(null, null, null);
        setView({ kind: 'blacklist', data: result });
      } else {
        persistGuestSession(null, null, null);
        setRequestName((prev) => prev || result.queriedName || rawQuery);
        setView({ kind: 'unknown', data: result });
      }
    },
    [persistGuestSession]
  );

  // Redeem 6-digit invitation link (/671838) -> pre-fill name, track link usage, bypass login straight to /{code}
  useEffect(() => {
    if (!inviteCodeParam) return;
    if (
      viewRef.current.kind === 'whitelist' &&
      viewRef.current.data.guest?.inviteCode === inviteCodeParam
    ) {
      redeemedInviteCodeRef.current = inviteCodeParam;
      initialRestoreDoneRef.current = true;
      shouldScrollToSurveyRef.current = true;
      setRestoringSession(false);
      onConsumeInviteCodeRef.current?.();
      return;
    }
    if (redeemedInviteCodeRef.current === inviteCodeParam) return;
    redeemedInviteCodeRef.current = inviteCodeParam;
    initialRestoreDoneRef.current = true;

    let active = true;
    const epoch = authEpochRef.current;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);
    setRestoringSession(true);
    setLoginError(null);

    fetch(`/api/guests/invite/${encodeURIComponent(inviteCodeParam)}`, {
      method: 'POST',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((result: GuestLookupResult | null) => {
        if (!active || authEpochRef.current !== epoch) return;
        if (!result || result.invalidInviteCode) {
          persistGuestSession(null, null, null);
          setView({ kind: 'login' });
          setLoginError(copyRef.current.portal.invalidCodeError);
          onResetToRootRouteRef.current?.();
          onConsumeInviteCodeRef.current?.();
          return;
        }

        const resolvedName = result.guest?.fullName || result.queriedName || '';
        setFullNameInput(resolvedName);
        lastQueriedNameRef.current = resolvedName;

        if (result.passcodeGate && result.guest) {
          persistGuestSession(null, null, null);
          setView({ kind: 'login' });
          setPasscodeGate({
            guestId: result.guest.id,
            fullName: resolvedName || result.guest.fullName,
          });
          setPasscodeInput('');
          setLoginError(null);
          onConsumeInviteCodeRef.current?.();
          return;
        }

        if (result.status === 'whitelist') {
          shouldScrollToSurveyRef.current = true;
          applyLookupResult(result, resolvedName);
        } else {
          applyLookupResult(result, resolvedName);
        }
        onConsumeInviteCodeRef.current?.();
      })
      .catch(() => {
        if (!active || authEpochRef.current !== epoch) return;
        setView({ kind: 'login' });
        setLoginError(copyRef.current.portal.connectionError);
        onResetToRootRouteRef.current?.();
        onConsumeInviteCodeRef.current?.();
      })
      .finally(() => {
        window.clearTimeout(timeoutId);
        if (active && authEpochRef.current === epoch) setRestoringSession(false);
      });

    return () => {
      active = false;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [inviteCodeParam, applyLookupResult, persistGuestSession]);

  // Restore saved guest session on first load (when not arriving via a 6-digit invite link)
  useEffect(() => {
    if (inviteCodeParam || initialRestoreDoneRef.current) return;
    initialRestoreDoneRef.current = true;

    let savedName = '';
    let savedToken = '';
    try {
      savedName = window.localStorage.getItem(GUEST_SESSION_STORAGE_KEY) || '';
      savedToken = window.localStorage.getItem(GUEST_TOKEN_STORAGE_KEY) || '';
    } catch {
      savedName = '';
      savedToken = '';
    }
    if (!savedName.trim() && !savedToken.trim()) {
      setRestoringSession(false);
      return;
    }

    let active = true;
    const epoch = authEpochRef.current;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);
    lastQueriedNameRef.current = savedName.trim();
    const lowerSavedName = savedName.trim().toLowerCase();
    if (savedName.trim() && lowerSavedName !== 'developer' && lowerSavedName !== 'monika') {
      setFullNameInput(savedName.trim());
    }

    const restorePromise = savedToken.trim()
      ? fetch('/api/guests/session', {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
          headers: { 'x-guest-token': savedToken.trim() },
        })
      : fetch('/api/guests/lookup', {
          method: 'POST',
          cache: 'no-store',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fullName: savedName.trim() }),
        });

    restorePromise
      .then((res) => (res.ok ? res.json() : null))
      .then((result: GuestLookupResult | null) => {
        if (!active || authEpochRef.current !== epoch) return;
        if (result && result.status === 'whitelist') {
          const isFirstTimeSurvey =
            !result.guest?.surveySubmitted &&
            (window.location.pathname === '/' || window.location.pathname === '/idontwanttobehere');
          if (startInSurveyRef.current || isFirstTimeSurvey) {
            shouldScrollToSurveyRef.current = true;
          }
          applyLookupResult(result, result.guest?.fullName || savedName.trim());
        } else {
          persistGuestSession(null, null, null);
        }
      })
      .catch(() => {
        // Leave on login if restore fails
      })
      .finally(() => {
        window.clearTimeout(timeoutId);
        if (active && authEpochRef.current === epoch) setRestoringSession(false);
      });

    return () => {
      active = false;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [inviteCodeParam, applyLookupResult, persistGuestSession]);

  // Turn straight to the RSVP page when arriving via /Startsurvey, /<6-digit-code>, or when a reply is still awaited.
  useEffect(() => {
    if (view.kind !== 'whitelist' || !shouldScrollToSurveyRef.current) return;
    shouldScrollToSurveyRef.current = false;
    const guest = view.data.guest;
    if (guest && !guest.surveySubmitted) {
      setPageDirection(1);
      setActivePage('rsvp');
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [view.kind]);

  const syncCurrentLookup = useCallback(async () => {
    const epoch = authEpochRef.current;
    let savedToken = '';
    try {
      savedToken = window.localStorage.getItem(GUEST_TOKEN_STORAGE_KEY) || '';
    } catch {
      savedToken = '';
    }
    const query = lastQueriedNameRef.current.trim();
    if (!query && !savedToken) return;
    try {
      const res = savedToken
        ? await fetch('/api/guests/session', {
            method: 'GET',
            cache: 'no-store',
            headers: { 'x-guest-token': savedToken },
          })
        : await fetch('/api/guests/lookup', {
            method: 'POST',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fullName: query }),
          });
      if (res.status === 401 && savedToken) {
        persistGuestSession(null, null, null);
        setView({ kind: 'login' });
        return;
      }
      if (!res.ok) return;
      const result = (await res.json()) as GuestLookupResult;
      if (authEpochRef.current !== epoch) return;
      let latestToken = '';
      try {
        latestToken = window.localStorage.getItem(GUEST_TOKEN_STORAGE_KEY) || '';
      } catch {
        latestToken = '';
      }
      if (!latestToken && lastQueriedNameRef.current.trim() !== query) return;
      if (!latestToken && !lastQueriedNameRef.current.trim()) return;
      applyLookupResult(result, result.guest?.fullName || query);
    } catch {
      // Ignore background sync errors
    }
  }, [applyLookupResult]);

  useEffect(() => {
    if (view.kind === 'login') return;
    if (registryVersion > 0) {
      syncCurrentLookup();
    }
  }, [registryVersion, view.kind, syncCurrentLookup]);

  useEffect(() => {
    if (view.kind === 'login') return;

    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        syncCurrentLookup();
      }
    };
    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);

    let intervalId: number | null = null;
    if (view.kind === 'unknown' || view.kind === 'blacklist') {
      intervalId = window.setInterval(syncCurrentLookup, 5000);
    }

    return () => {
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
      if (intervalId) window.clearInterval(intervalId);
    };
  }, [view.kind, syncCurrentLookup]);

  const resetToLogin = useCallback(() => {
    authEpochRef.current += 1;
    initialRestoreDoneRef.current = true;
    lastQueriedNameRef.current = '';
    redeemedInviteCodeRef.current = null;
    shouldScrollToSurveyRef.current = false;
    setFullNameInput('');
    setMonikaGate(null);
    setMonikaSecretInput('');
    setPasscodeGate(null);
    setPasscodeInput('');
    setRecoverMode(false);
    setBackupCodeInput('');
    setRestoringSession(false);
    setLoginLoading(false);
    persistGuestSession(null, null, null);
    setView({ kind: 'login' });
    setActivePage('invitation');
    setPageDirection(1);
    setLoginError(null);
    setAttending(null);
    setAbsenceReason('');
    setAttendanceScope('Ceremony & Reception');
    setSongRequest('');
    setCoupleMessage('');
    setSurveyError(null);
    setRequestError(null);
    onResetToRootRoute?.();
  }, [persistGuestSession, onResetToRootRoute]);

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = fullNameInput.trim();
    if (!trimmed) {
      setLoginError(copy.portal.enterNameError);
      return;
    }

    const epoch = authEpochRef.current;
    setLoginLoading(true);
    setLoginError(null);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      try {
        const deviceToken = window.localStorage.getItem(MONIKA_DEVICE_TOKEN_STORAGE_KEY);
        if (deviceToken) headers['x-monika-device-token'] = deviceToken;
      } catch {
        // Ignore storage read errors
      }
      const res = await fetch('/api/guests/lookup', {
        method: 'POST',
        cache: 'no-store',
        signal: controller.signal,
        headers,
        body: JSON.stringify({ fullName: trimmed }),
      });
      const data = await res.json();
      if (authEpochRef.current !== epoch) return;
      if (!res.ok) {
        setLoginError(data?.error || copy.portal.verifyError);
        return;
      }

      const result = data as GuestLookupResult;
      if (result.monikaGate) {
        setMonikaGate(result.monikaGate);
        setMonikaSecretInput('');
        setLoginError(null);
        return;
      }
      setMonikaGate(null);
      if (result.invalidInviteCode) {
        setLoginError(copy.portal.invalidCodeError);
        return;
      }
      if (result.ambiguousFirstName) {
        setLoginError(copy.portal.ambiguousHint);
        return;
      }

      const resolvedName = result.guest?.fullName || result.queriedName || trimmed;
      lastQueriedNameRef.current = resolvedName;

      if (result.passcodeGate && result.guest) {
        setFullNameInput(resolvedName);
        setPasscodeGate({
          guestId: result.guest.id,
          fullName: resolvedName,
        });
        setPasscodeInput('');
        setLoginError(null);
        return;
      }

      if (result.status === 'whitelist') {
        setFullNameInput(resolvedName);
        shouldScrollToSurveyRef.current = true;
        applyLookupResult(result, resolvedName);
        return;
      }

      if (result.status === 'unknown') {
        setRequestName(resolvedName);
        setRequestNote('');
        setRequestError(null);
      }
      applyLookupResult(result, resolvedName);
    } catch {
      if (authEpochRef.current === epoch) {
        setLoginError(copy.portal.connectionError);
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (authEpochRef.current === epoch) {
        setLoginLoading(false);
      }
    }
  };

  const handleMonikaUnlockSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!monikaGate) return;
    const secretKey = monikaSecretInput.trim();
    if (monikaGate === 'claim' && secretKey.length < 6) {
      setLoginError('Choose a private key with at least 6 characters.');
      return;
    }
    if (!secretKey) {
      setLoginError('Please enter your private key.');
      return;
    }

    const epoch = authEpochRef.current;
    setLoginLoading(true);
    setLoginError(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      try {
        const deviceToken = window.localStorage.getItem(MONIKA_DEVICE_TOKEN_STORAGE_KEY);
        if (deviceToken) headers['x-monika-device-token'] = deviceToken;
      } catch {
        // Ignore storage read errors
      }
      const res = await fetch('/api/guests/monika-unlock', {
        method: 'POST',
        cache: 'no-store',
        headers,
        body: JSON.stringify({ mode: monikaGate, secretKey }),
      });
      const data = await res.json().catch(() => null);
      if (authEpochRef.current !== epoch) return;
      if (!res.ok) {
        setLoginError(data?.error || 'Unable to unlock.');
        return;
      }
      const result = data as GuestLookupResult;
      if (result.status === 'whitelist') {
        setMonikaGate(null);
        setMonikaSecretInput('');
        lastQueriedNameRef.current = 'Monika';
        shouldScrollToSurveyRef.current = true;
        applyLookupResult(result, 'Monika');
      }
    } catch {
      if (authEpochRef.current === epoch) {
        setLoginError(copy.portal.connectionError);
      }
    } finally {
      if (authEpochRef.current === epoch) {
        setLoginLoading(false);
      }
    }
  };

  const handleRecoverAccountSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = backupCodeInput.trim().toUpperCase();
    if (!cleaned) {
      setLoginError('Please enter the 6-character recovery code from your backup PDF.');
      return;
    }

    const epoch = authEpochRef.current;
    setLoginLoading(true);
    setLoginError(null);
    setRecoverBanner(null);
    try {
      const res = await fetch('/api/guests/recover-account', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ backupCode: cleaned }),
      });
      const data = (await res.json().catch(() => null)) as
        | (GuestLookupResult & {
            recovered?: boolean;
            wasDeleted?: boolean;
            settings?: UserBackupSettingsDTO;
            error?: string;
          })
        | null;
      if (authEpochRef.current !== epoch) return;
      if (!res.ok || !data) {
        setLoginError(
          data?.error || 'No backup matched that recovery code. Check the code on your PDF.'
        );
        return;
      }

      if (data.passcodeGate && data.guest) {
        const resolvedName = data.guest.fullName || data.queriedName || '';
        lastQueriedNameRef.current = resolvedName;
        setFullNameInput(resolvedName);
        setRecoverMode(false);
        setBackupCodeInput('');
        setPasscodeGate({
          guestId: data.guest.id,
          fullName: resolvedName,
          backupSettings: data.settings,
          wasDeleted: data.wasDeleted,
          fromRecovery: true,
        });
        setPasscodeInput('');
        setLoginError(null);
        return;
      }

      if (data.settings) {
        onApplyBackupSettings?.(data.settings);
      }

      const resolvedName = data.guest?.fullName || data.queriedName || '';
      lastQueriedNameRef.current = resolvedName;
      setFullNameInput(resolvedName);
      setRecoverMode(false);
      setBackupCodeInput('');
      setRecoverBanner(
        data.wasDeleted
          ? 'Your deleted account and saved settings have been restored.'
          : 'Your account, saved settings, and active session have been restored.'
      );
      applyLookupResult(data, resolvedName);
    } catch {
      if (authEpochRef.current === epoch) {
        setLoginError(copy.portal.connectionError);
      }
    } finally {
      if (authEpochRef.current === epoch) {
        setLoginLoading(false);
      }
    }
  };

  const handlePasscodeVerifySubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!passcodeGate) return;
    const cleaned = passcodeInput.replace(/\D/g, '').slice(0, 4);
    if (!/^\d{4}$/.test(cleaned)) {
      setLoginError('Please enter your 4-digit passcode.');
      return;
    }

    const epoch = authEpochRef.current;
    setLoginLoading(true);
    setLoginError(null);
    try {
      const res = await fetch('/api/guests/verify-passcode', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestId: passcodeGate.guestId,
          passcode: cleaned,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | (GuestLookupResult & { error?: string })
        | null;
      if (authEpochRef.current !== epoch) return;
      if (!res.ok || !data || data.status !== 'whitelist') {
        setLoginError(
          data?.error || 'Incorrect 4-digit passcode. Contact an Admin or Developer for a Passcode Reset.'
        );
        return;
      }

      if (passcodeGate.backupSettings) {
        onApplyBackupSettings?.(passcodeGate.backupSettings);
      }
      if (passcodeGate.fromRecovery) {
        setRecoverBanner(
          passcodeGate.wasDeleted
            ? 'Your deleted account and saved settings have been restored.'
            : 'Your account, saved settings, and active session have been restored.'
        );
      }
      const targetName = data.guest?.fullName || passcodeGate.fullName;
      setPasscodeGate(null);
      setPasscodeInput('');
      lastQueriedNameRef.current = targetName;
      shouldScrollToSurveyRef.current = true;
      applyLookupResult(data, targetName);
    } catch {
      if (authEpochRef.current === epoch) {
        setLoginError(copy.portal.connectionError);
      }
    } finally {
      if (authEpochRef.current === epoch) {
        setLoginLoading(false);
      }
    }
  };

  const handleSurveySubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (view.kind !== 'whitelist' || !view.data.guest) return;

    if (attending === null) {
      setSurveyError(copy.portal.selectAttendingError);
      return;
    }
    if (!attending && !absenceReason.trim()) {
      setSurveyError(copy.portal.needAbsenceReasonError);
      return;
    }

    setSurveySubmitting(true);
    setSurveyError(null);
    try {
      const res = await fetch('/api/guests/survey', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestId: view.data.guest.id,
          attending,
          absenceReason: attending ? '' : absenceReason.trim(),
          partySize: undefined,
          attendanceScope: attending ? attendanceScope : undefined,
          dietaryNotes: undefined,
          songRequest: attending ? songRequest.trim() : undefined,
          coupleMessage: coupleMessage.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSurveyError(data?.error || copy.portal.saveRsvpError);
        return;
      }

      setView({
        kind: 'whitelist',
        justSubmitted: true,
        data: {
          ...view.data,
          guest: data.guest,
          surveyResponse: data.response,
        },
      });
    } catch {
      setSurveyError(copy.portal.saveRsvpNetworkError);
    } finally {
      setSurveySubmitting(false);
    }
  };

  const handleAccessRequestSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (view.kind !== 'unknown') return;

    const trimmed = requestName.trim();
    if (!trimmed) {
      setRequestError(copy.portal.provideNameError);
      return;
    }

    setRequestSubmitting(true);
    setRequestError(null);
    try {
      const res = await fetch('/api/guests/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestName: trimmed,
          note: requestNote.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRequestError(data?.error || copy.portal.requestError);
        return;
      }

      lastQueriedNameRef.current = trimmed;
      setView({
        kind: 'unknown',
        data: {
          ...view.data,
          queriedName: trimmed,
          guest: data.guest ?? view.data.guest,
          pendingRequest: data.request,
        },
      });
    } catch {
      setRequestError(copy.portal.requestNetworkError);
    } finally {
      setRequestSubmitting(false);
    }
  };

  const isStillMotion = Boolean(prefersReducedMotion) || visualIntensity === 'lowest';
  const motionDepth = visualIntensity === 'full' ? 1 : visualIntensity === 'medium' ? 0.5 : 0;

  const revealY = (distance = 22) => (isStillMotion ? 0 : distance * (0.45 + 0.55 * motionDepth));
  const revealTransition = (delay = 0) => ({
    duration: isStillMotion ? 0.18 : 0.62 + 0.2 * motionDepth,
    delay: isStillMotion ? 0 : delay * (0.4 + 0.6 * motionDepth),
    ease: SMOOTH_EASE,
  });
  const revealProps = (delay = 0, distance = 22) => ({
    initial: { opacity: 0, y: revealY(distance) },
    animate: { opacity: 1, y: 0 },
    transition: revealTransition(delay),
  });

  const goToPage = (next: PortalPageId) => {
    if (next === activePage) {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
      return;
    }
    const fromIndex = PORTAL_PAGE_IDS.indexOf(activePage);
    const toIndex = PORTAL_PAGE_IDS.indexOf(next);
    setPageDirection(toIndex >= fromIndex ? 1 : -1);
    setActivePage(next);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const activePhoto = settings.frontPhotoData || burgundyBouquetImg;
  const activeVenuePhoto = settings.venuePhotoData || vineyardEstateImg;
  // Editorial date seal + couple monogram helpers
  const eventDateObj = new Date(settings.eventDate);
  const hasValidEventDate = !Number.isNaN(eventDateObj.getTime());
  const sealMonth = hasValidEventDate
    ? eventDateObj.toLocaleDateString('en-US', { month: 'short' })
    : '';
  const sealDay = hasValidEventDate ? String(eventDateObj.getDate()) : '';
  const sealYear = hasValidEventDate ? String(eventDateObj.getFullYear()) : '';
  const partnerNameParts = settings.partnerNames.split(/\s*&\s*/);
  const partnerNameOne = partnerNameParts[0] || settings.partnerNames;
  const partnerNameTwo =
    partnerNameParts.length > 1 ? partnerNameParts.slice(1).join(' & ') : '';
  const monogramChars = partnerNameParts
    .map((part) => part.trim().charAt(0).toUpperCase())
    .filter(Boolean)
    .slice(0, 2);

  const isLoggedInGuest = view.kind === 'whitelist' && Boolean(view.data.guest);
  const rawLoggedInGuest = isLoggedInGuest && view.kind === 'whitelist' ? view.data.guest : null;
  const loggedInGuest =
    rawLoggedInGuest && guestProfile && guestProfile.id === rawLoggedInGuest.id
      ? { ...rawLoggedInGuest, ...guestProfile }
      : rawLoggedInGuest;
  const activeRole =
    loggedInGuest?.isDeveloper || loggedInGuest?.isMonika
      ? 'developer'
      : loggedInGuest?.role || 'normal';

  const handleToggleDeveloperSetting = async (
    key: string,
    patch: Record<string, unknown>
  ) => {
    try {
      setDevBusyKey(key);
      await onUpdateRuntimeState(patch as Parameters<typeof onUpdateRuntimeState>[0]);
    } finally {
      setDevBusyKey(null);
    }
  };

  useEffect(() => {
    if (activeRole !== 'developer' || !guestToken) return;
    let active = true;
    setDevGuestsLoading(true);
    fetch('/api/developer/guests', {
      cache: 'no-store',
      headers: { 'x-guest-token': guestToken },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.guests) return;
        const list = (data.guests as GuestDTO[]).filter((g) => !g.isDeveloper && !g.isMonika);
        setDevGuests(list);
        if (list.length > 0 && !devSelectedGuestId) {
          setDevSelectedGuestId(String(list[0].id));
          setDevGuestMsgDraft(list[0].developerMessage || '');
          setDevGuestMsgMode(list[0].developerMessageMode || 'message');
          setDevGuestPopupHeadline(list[0].developerPopupHeadline || '');
        }
      })
      .catch(() => {
        // Ignore transient network errors
      })
      .finally(() => {
        if (active) setDevGuestsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeRole, guestToken, registryVersion, devSelectedGuestId]);

  const handleSaveDevGlobalMessage = async (nextText: string) => {
    setDevGlobalStatus(null);
    try {
      setDevBusyKey('globalMessage');
      await onUpdateRuntimeState({ globalMessage: nextText.trim() });
      setDevGlobalDraft(nextText.trim());
      setDevGlobalStatus(
        nextText.trim()
          ? 'Announcement published to every screen.'
          : 'Announcement cleared.'
      );
    } catch {
      setDevGlobalStatus('We couldn’t publish that announcement just now.');
    } finally {
      setDevBusyKey(null);
    }
  };

  const handleSendDevGuestMessage = async (messageText: string) => {
    if (!guestToken || !devSelectedGuestId) return;
    const trimmedMsg = messageText.trim();
    const trimmedHeadline = devGuestPopupHeadline.trim();
    if (trimmedMsg && devGuestMsgMode === 'popup' && !trimmedHeadline) {
      setDevGuestMsgStatus('Add a headline for the pop-up note first.');
      return;
    }
    setDevGuestMsgStatus(null);
    try {
      setDevBusyKey('devGuestMsg');
      const res = await fetch(`/api/developer/guests/${devSelectedGuestId}/message`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-guest-token': guestToken,
        },
        body: JSON.stringify({
          developerMessage: trimmedMsg,
          mode: trimmedMsg ? devGuestMsgMode : 'message',
          headline: trimmedMsg && devGuestMsgMode === 'popup' ? trimmedHeadline : '',
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to save message.');
      }
      if (data?.guest) {
        setDevGuests((prev) =>
          prev.map((g) => (g.id === data.guest.id ? data.guest : g))
        );
      }
      setDevGuestMsgDraft(trimmedMsg);
      if (!trimmedMsg) {
        setDevGuestPopupHeadline('');
        setDevGuestMsgMode('message');
      }
      setDevGuestMsgStatus(
        trimmedMsg
          ? devGuestMsgMode === 'popup'
            ? 'Pop-up delivered — signed only “Developer”.'
            : 'Private note delivered — signed only “Developer”.'
          : 'Private note cleared.'
      );
    } catch (err) {
      setDevGuestMsgStatus(
        err instanceof Error ? err.message : 'We couldn’t deliver that note just now.'
      );
    } finally {
      setDevBusyKey(null);
    }
  };

  const loggedInDisplayName = loggedInGuest
    ? loggedInGuest.isDeveloper
      ? copy.common.developerLabel
      : formatPersonName(loggedInGuest.fullName, language)
    : '';
  const roleShortLabel =
    copy.roles.short[activeRole as 'normal' | 'vip' | 'admin' | 'developer'] || activeRole;
  const roleStripTitle = loggedInGuest?.isMonika
    ? 'Bypass Mode Active'
    : activeRole === 'developer'
      ? copy.portal.roleStripTitleDev
      : activeRole === 'admin'
        ? copy.portal.roleStripTitleAdmin
        : activeRole === 'vip'
          ? copy.portal.roleStripTitleVip
          : copy.portal.roleStripTitleNormal;
  const roleStripDesc = loggedInGuest?.isMonika
    ? 'Single-user lock verified · Guardian, gallery lock, and maintenance bypass enabled.'
    : activeRole === 'developer'
      ? copy.portal.roleDescDev
      : activeRole === 'admin'
        ? copy.portal.roleDescAdmin
        : activeRole === 'vip'
          ? copy.portal.roleDescVip
          : copy.portal.roleDescNormal;
  const roleIcon =
    activeRole === 'developer' ? (
      <Code2 className="h-3 w-3 shrink-0" aria-hidden="true" />
    ) : activeRole === 'admin' ? (
      <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
    ) : activeRole === 'vip' ? (
      <Crown className="h-3 w-3 shrink-0" aria-hidden="true" />
    ) : (
      <UserCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
    );
  const monogramMark = (
    <span className="inline-flex items-center" aria-hidden="true">
      {monogramChars[0] || 'R'}
      <span className="rk-amp mx-[0.06em] text-[1.15em]">&amp;</span>
      {monogramChars[1] || 'K'}
    </span>
  );
  const devToggleDefs = [
    {
      key: 'pictureUploadFreeze',
      label: copy.portal.devToggles.pictureUploadFreeze,
    },
    {
      key: 'guardianStrictWeddingOnly',
      label: copy.portal.devToggles.guardianStrictWeddingOnly,
    },
    {
      key: 'allowVipDuringMaintenance',
      label: copy.portal.devToggles.allowVipDuringMaintenance,
    },
    {
      key: 'disablePublicReports',
      label: copy.portal.devToggles.disablePublicReports,
    },
    {
      key: 'showLiveLatencyHud',
      label: copy.portal.devToggles.showLiveLatencyHud,
    },
    {
      key: 'justMonikaEnabled',
      label: 'Just.Monika',
    },
  ] as const;

  const portalPages: {
    id: PortalPageId;
    label: string;
    icon: ReactNode;
  }[] = [
    {
      id: 'invitation',
      label: copy.nav.invitation,
      icon: <Heart className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'venue',
      label: copy.nav.whereToMeet,
      icon: <MapPin className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'dress',
      label: copy.nav.dressCode,
      icon: <Palette className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'gallery',
      label: copy.nav.gallery,
      icon: <Images className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'rsvp',
      label: copy.nav.rsvp,
      icon: <Send className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'credits',
      label: copy.nav.credits,
      icon: <Award className="h-3.5 w-3.5" aria-hidden="true" />,
    },
  ];
  const activePageIndex = Math.max(0, PORTAL_PAGE_IDS.indexOf(activePage));
  const prevPage = portalPages[(activePageIndex - 1 + portalPages.length) % portalPages.length];
  const nextPage = portalPages[(activePageIndex + 1) % portalPages.length];

  const pageVariants: Variants = {
    enter: (direction: number) => ({
      opacity: 0,
      x: isStillMotion ? 0 : direction * (18 + 18 * motionDepth),
      scale: isStillMotion ? 1 : 0.994,
    }),
    center: {
      opacity: 1,
      x: 0,
      scale: 1,
      transition: { duration: isStillMotion ? 0.2 : 0.52 + 0.1 * motionDepth, ease: SMOOTH_EASE },
    },
    exit: (direction: number) => ({
      opacity: 0,
      x: isStillMotion ? 0 : direction * -(12 + 12 * motionDepth),
      scale: isStillMotion ? 1 : 0.994,
      transition: { duration: isStillMotion ? 0.14 : 0.24, ease: SMOOTH_EASE },
    }),
  };

  return (
    <AnimatePresence mode="wait">
      {isLoggedInGuest && loggedInGuest ? (
        // =========================================================================
        // LOGGED-IN VIEW: EDITORIAL LUXURY GUEST PORTAL
        // =========================================================================
        <motion.div
          key="guest-portal-ui"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -14 }}
          transition={{ duration: 0.72, ease: SMOOTH_EASE }}
          className="rk-page relative z-10 flex min-h-screen flex-col transition-colors duration-300"
        >
          {/* Sticky deep-wine editorial masthead */}
          <header className="rk-header sticky top-0 z-30 border-b backdrop-blur-md">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-8">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <HamburgerMenu
                  language={language}
                  partnerNames={settings.partnerNames}
                  activeRoute="home"
                  inverted
                  onOpenHome={onOpenHome ?? (() => window.scrollTo({ top: 0, behavior: 'smooth' }))}
                  onOpenLogs={onOpenLogs}
                  onOpenCredits={onOpenCredits}
                  onOpenAdmin={onOpenAdmin}
                />
                <span className="hidden sm:inline-flex">
                  <span className="rk-monogram">{monogramMark}</span>
                </span>
                <span className="min-w-0 truncate font-serif text-xl font-medium tracking-tight text-[color:var(--rk-cream)] sm:text-[1.35rem]">
                  {formatPersonName(settings.partnerNames, language)}
                </span>
              </div>

              <nav className="hidden shrink-0 items-center gap-7 lg:flex" aria-label="Portal sections">
                <button
                  type="button"
                  onClick={() => scrollToSection('where-to-meet')}
                  className="rk-header-nav-btn"
                >
                  {copy.nav.whereToMeet}
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('dress-code')}
                  className="rk-header-nav-btn"
                >
                  {copy.nav.dressCode}
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('guest-rsvp')}
                  className="rk-header-nav-btn"
                >
                  {copy.nav.rsvp}
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('credits-section')}
                  className="rk-header-nav-btn"
                >
                  {copy.nav.credits}
                </button>
              </nav>

              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={isDark ? copy.nav.lightMode : copy.nav.darkMode}
                className="rk-icon-btn rk-icon-btn-on-dark shrink-0"
              >
                {isDark ? (
                  <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
                ) : (
                  <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
                )}
              </button>
            </div>
          </header>

          <main className="mx-auto w-full max-w-6xl flex-1 space-y-14 px-4 pt-6 pb-16 sm:space-y-16 sm:px-8 sm:pt-8">
            {recoverBanner && (
              <div className="rk-alert rk-alert-success flex items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{recoverBanner}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setRecoverBanner(null)}
                  aria-label="Dismiss restoration message"
                  className="rounded-full p-1.5 opacity-75 transition-opacity hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Global Broadcast & Anonymous Developer Message Cards */}
            {runtimeState?.globalMessage?.trim() && (
              <section
                aria-label="Message from Global"
                className="rk-card rounded-2xl p-5 sm:p-6"
              >
                <div className="flex items-start gap-3.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[color:var(--rk-line)] bg-[var(--rk-paper-2)] text-[color:var(--rk-gold-ink)]">
                    <Megaphone className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="rk-kicker rk-kicker-sm">
                        <span className="rk-kicker-line rk-kicker-line-sm" aria-hidden="true" />
                        Message from Global
                      </p>
                      {runtimeState.globalMessageUpdatedAt && (
                        <span className="font-mono text-[11px] text-[color:var(--rk-ink-soft)]">
                          {new Date(runtimeState.globalMessageUpdatedAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-sm leading-relaxed whitespace-pre-wrap text-[color:var(--rk-ink)]">
                      {runtimeState.globalMessage}
                    </p>
                  </div>
                </div>
              </section>
            )}

            {loggedInGuest.developerMessage?.trim() && (
              <section aria-label="Message from Developer" className="rk-card-wine p-5 sm:p-6">
                <div className="relative flex items-start gap-3.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[color:var(--rk-gold)]/40 bg-[rgba(255,247,236,0.08)] text-[color:var(--rk-gold-bright)]">
                    <Code2 className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="rk-kicker rk-kicker-on-dark rk-kicker-sm">
                        <span className="rk-kicker-line rk-kicker-line-sm" aria-hidden="true" />
                        Message from Developer
                        {loggedInGuest.developerMessageMode === 'popup' ? ' · Pop Up' : ''}
                      </p>
                      {loggedInGuest.developerMessageAt && (
                        <span className="font-mono text-[11px] text-[color:var(--rk-cream-soft)]">
                          {new Date(loggedInGuest.developerMessageAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                    {loggedInGuest.developerMessageMode === 'popup' &&
                      loggedInGuest.developerPopupHeadline?.trim() && (
                        <p className="mt-2 font-serif text-xl leading-snug font-medium text-[color:var(--rk-cream)]">
                          {loggedInGuest.developerPopupHeadline}
                        </p>
                      )}
                    <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-wrap text-[color:var(--rk-cream-soft)]">
                      {loggedInGuest.developerMessage}
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* 1. HERO — Editorial Invitation Split */}
            <section className="rk-hero grid lg:grid-cols-12">
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.78, delay: 0.05, ease: SMOOTH_EASE }}
                className="rk-hero-copy relative flex flex-col justify-between p-7 sm:p-10 lg:col-span-7 lg:p-12"
              >
                <div
                  className="pointer-events-none absolute -top-24 -left-20 h-72 w-72 rounded-full border border-[color:var(--rk-gold)]/20"
                  aria-hidden="true"
                />
                <div
                  className="pointer-events-none absolute -right-24 -bottom-28 h-80 w-80 rounded-full border border-[color:var(--rk-gold)]/15"
                  aria-hidden="true"
                />
                <div
                  className="rk-dots pointer-events-none absolute top-0 right-0 h-40 w-40 opacity-25"
                  aria-hidden="true"
                />

                <div className="relative">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
                    <span className="rk-kicker rk-kicker-on-dark">
                      <span className="rk-kicker-line" aria-hidden="true" />
                      {translateSettingText(settings.eyebrowText, language)}
                    </span>
                    <span aria-hidden="true" className="text-[color:var(--rk-gold)]">
                      ·
                    </span>
                    <span className="font-mono text-[10px] tracking-[0.18em] text-[color:var(--rk-cream-soft)] uppercase">
                      {settings.eventDate}
                    </span>
                  </div>

                  <p className="mt-7 font-serif text-2xl leading-none italic text-[color:var(--rk-gold-bright)] sm:text-[1.7rem]">
                    {copy.portal.welcomePrefix}
                  </p>
                  <h1 className="rk-display mt-1.5 text-[2.7rem] text-[color:var(--rk-cream)] sm:text-6xl lg:text-[4rem]">
                    {loggedInDisplayName}
                  </h1>

                  <p className="mt-4 max-w-xl text-[0.95rem] leading-relaxed text-[color:var(--rk-cream-soft)]">
                    {copy.portal.guestWelcomeSub}
                  </p>

                  <blockquote className="rk-quote mt-7 max-w-xl">
                    {translateSettingText(settings.invitationQuote, language)}
                  </blockquote>
                </div>

                <div className="relative mt-8 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => scrollToSection('guest-rsvp')}
                    className="rk-btn rk-btn-gold"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    {loggedInGuest.surveySubmitted
                      ? copy.portal.viewRsvpCta
                      : copy.portal.startRsvpCta}
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSection('where-to-meet')}
                    className="rk-btn rk-btn-outline-dark"
                  >
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                    {copy.nav.whereToMeet}
                  </button>
                </div>
              </motion.div>

              {/* Image folio with wax-seal date medallion */}
              <motion.aside
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.78, delay: 0.14, ease: SMOOTH_EASE }}
                className="relative min-h-[340px] overflow-hidden sm:min-h-[420px] lg:col-span-5 lg:min-h-0"
              >
                {!frontImgFailed ? (
                  <img
                    src={activePhoto}
                    alt={`${settings.partnerNames} wedding florals and invitation`}
                    referrerPolicy="no-referrer"
                    onError={() => setFrontImgFailed(true)}
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full min-h-[340px] flex-col items-center justify-center gap-3 bg-[#3b0a13] p-8 text-center">
                    <Heart
                      className="h-8 w-8 text-[color:var(--rk-gold-bright)]"
                      aria-hidden="true"
                    />
                    <p className="font-serif text-3xl text-[color:var(--rk-cream)]">
                      {formatPersonName(settings.partnerNames, language, 'formal')}
                    </p>
                  </div>
                )}
                <div
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#12030a]/90 via-[#12030a]/15 to-[#12030a]/35"
                  aria-hidden="true"
                />
                <div className="rk-frame" aria-hidden="true" />

                <div className="absolute top-6 left-6 lg:top-8 lg:left-8">
                  <span className="rk-chip rk-chip-glass">
                    <span
                      className="inline-block h-1.5 w-1.5 rounded-full bg-[color:var(--rk-gold-bright)]"
                      aria-hidden="true"
                    />
                    {formatPersonName(settings.partnerNames, language, 'formal')}
                  </span>
                </div>

                <div className="absolute right-5 bottom-5 sm:right-7 sm:bottom-7">
                  <div className="rk-seal" aria-label={settings.eventDate}>
                    {hasValidEventDate ? (
                      <>
                        <span className="relative z-10 text-[10px] font-semibold tracking-[0.26em] text-[color:var(--rk-gold-bright)] uppercase">
                          {sealMonth}
                        </span>
                        <span className="relative z-10 font-serif text-[2.6rem] leading-none font-semibold text-[color:var(--rk-cream)]">
                          {sealDay}
                        </span>
                        <span className="relative z-10 mt-1 font-mono text-[10px] tracking-[0.16em] text-[color:var(--rk-cream-soft)]">
                          {sealYear}
                        </span>
                      </>
                    ) : (
                      <span className="relative z-10 px-3 text-center font-serif text-lg text-[color:var(--rk-cream)]">
                        {settings.eventDate}
                      </span>
                    )}
                  </div>
                </div>

                <div className="absolute bottom-6 left-6 max-w-[62%] sm:left-8 sm:bottom-8">
                  <p className="text-[10px] font-semibold tracking-[0.24em] text-[color:var(--rk-gold-bright)] uppercase">
                    The Celebration
                  </p>
                  <p className="mt-1 font-serif text-2xl leading-tight font-medium text-[color:var(--rk-cream)] sm:text-3xl">
                    {settings.venueName}
                  </p>
                  <p className="mt-0.5 text-xs text-[color:var(--rk-cream-soft)]">
                    {settings.venueLocation}
                  </p>
                </div>
              </motion.aside>
            </section>

            {/* 2. GUEST PASS — merged account, role, registry & developer controls */}
            <motion.section
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.78, delay: 0.2, ease: SMOOTH_EASE }}
              aria-label="Guest pass and account"
              className="rk-card rounded-[1.75rem] p-5 sm:p-6"
            >
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex min-w-0 items-start gap-4">
                  <PostCountAvatar
                    name={loggedInDisplayName}
                    avatarData={loggedInGuest.avatarData}
                    postCount={loggedInGuest.postCount}
                    roleLabel={roleShortLabel}
                    size="md"
                    onEditPfp={openAvatarModal}
                    editPfpLabel={copy.portal.editPfp}
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rk-kicker rk-kicker-sm">
                        <span className="rk-kicker-line rk-kicker-line-sm" aria-hidden="true" />
                        Guest Pass
                      </span>
                      <span
                        className="rk-chip rk-chip-gold rk-chip-xs font-semibold tracking-[0.14em] uppercase"
                        title={roleStripTitle}
                      >
                        {roleIcon}
                        {roleShortLabel}
                      </span>
                    </div>
                    <p className="mt-1.5 font-serif text-2xl leading-tight font-medium text-[color:var(--rk-ink)]">
                      {loggedInDisplayName}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-[color:var(--rk-ink-soft)]">
                      {loggedInGuest.isDeveloper ? (
                        <span>{copy.portal.nameCodeHidden}</span>
                      ) : (
                        <>
                          <span>{copy.portal.guestWelcomeKicker}</span>
                          {loggedInGuest.inviteCode && (
                            <>
                              <span aria-hidden="true" className="text-[color:var(--rk-gold)]">
                                ·
                              </span>
                              <span className="font-mono text-[11px] font-medium text-[color:var(--rk-cta-text)] tabular-nums">
                                {copy.portal.uniqueIdLabel}: {loggedInGuest.inviteCode}
                              </span>
                            </>
                          )}
                        </>
                      )}
                    </div>
                    <p className="mt-2 max-w-xl text-xs leading-relaxed text-[color:var(--rk-ink-soft)]">
                      {roleStripDesc}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 lg:max-w-[19rem] lg:justify-end">
                  <span className="rk-chip h-10 gap-2 px-3.5 text-xs">
                    <Users
                      className="h-3.5 w-3.5 text-[color:var(--rk-cta-text)]"
                      aria-hidden="true"
                    />
                    <span className="tabular-nums">
                      {totalPeopleInDb !== null
                        ? `${totalPeopleInDb} ${totalPeopleInDb === 1 ? 'Person' : 'People'} in Database`
                        : 'Counting database...'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={openAvatarModal}
                    className="rk-btn rk-btn-outline h-10 px-4 text-xs"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    {copy.portal.editPfp}
                  </button>
                  <div className="lg:hidden">
                    <button
                      type="button"
                      onClick={onToggleTheme}
                      aria-label={isDark ? copy.nav.lightMode : copy.nav.darkMode}
                      className="rk-btn rk-btn-outline h-10 px-4 text-xs"
                    >
                      {isDark ? (
                        <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {isDark ? copy.nav.lightMode : copy.nav.darkMode}
                    </button>
                  </div>
                  <p className="w-full text-[11px] leading-relaxed text-[color:var(--rk-ink-soft)] lg:hidden">
                    Use the Hamburger Menu to switch pages.
                  </p>
                </div>
              </div>

              {activeRole === 'developer' && (
                <div className="mt-5 border-t border-[color:var(--rk-line)] pt-5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={devBusyKey === 'sessionEnded'}
                      onClick={() =>
                        void handleToggleDeveloperSetting('sessionEnded', {
                          sessionEnded: !runtimeState?.sessionEnded,
                        })
                      }
                      className={`rk-btn px-4 text-xs ${
                        runtimeState?.sessionEnded ? 'rk-btn-success' : 'rk-btn-danger'
                      }`}
                    >
                      <Power className="h-3.5 w-3.5" aria-hidden="true" />
                      {runtimeState?.sessionEnded
                        ? copy.portal.resumeSession
                        : copy.portal.endSession}
                    </button>

                    <button
                      type="button"
                      disabled={devBusyKey === 'reset'}
                      onClick={() =>
                        void handleToggleDeveloperSetting('reset', {
                          triggerResetCountdown: true,
                        })
                      }
                      className="rk-btn rk-btn-amber px-4 text-xs"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${devBusyKey === 'reset' ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      {copy.portal.resetSessionBtn}
                    </button>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {devToggleDefs.map((item) => {
                      const active = Boolean(runtimeState?.[item.key]);
                      return (
                        <button
                          key={item.key}
                          type="button"
                          disabled={devBusyKey === item.key}
                          onClick={() =>
                            void handleToggleDeveloperSetting(item.key, { [item.key]: !active })
                          }
                          className="rk-dev-toggle"
                          data-active={active ? 'true' : 'false'}
                        >
                          <span className="truncate">{item.label}</span>
                          <span className="shrink-0 font-mono text-[10px] font-semibold uppercase">
                            {active ? 'ON' : 'OFF'}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Developer Messaging: Global Broadcast & Anonymous User Message */}
                  <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[color:var(--rk-line)] pt-4 lg:grid-cols-2">
                    <div className="rk-subcard">
                      <div className="rk-kicker rk-kicker-sm">
                        <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Message Global (Public + Logged-In)</span>
                      </div>
                      <textarea
                        rows={2}
                        value={devGlobalDraft}
                        onChange={(e) => setDevGlobalDraft(e.target.value)}
                        placeholder="Announcement shown on login screen & inside the portal..."
                        className="rk-mini-input mt-2"
                      />
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-[color:var(--rk-ink-soft)]">
                          {devGlobalStatus || 'Visible even before logging in.'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={devBusyKey === 'globalMessage'}
                            onClick={() => void handleSaveDevGlobalMessage('')}
                            className="rk-mini-btn"
                          >
                            Clear
                          </button>
                          <button
                            type="button"
                            disabled={devBusyKey === 'globalMessage'}
                            onClick={() => void handleSaveDevGlobalMessage(devGlobalDraft)}
                            className="rk-mini-btn rk-mini-btn-wine"
                          >
                            <Send className="h-3 w-3" aria-hidden="true" />
                            <span>Publish Global</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="rk-subcard">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="rk-kicker rk-kicker-sm">
                          <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Message from Developer (No Name)</span>
                        </div>
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDevGuestMsgMode('message')}
                            className={`rk-mini-btn ${
                              devGuestMsgMode === 'message' ? 'rk-mini-btn-wine' : ''
                            }`}
                          >
                            Message
                          </button>
                          <button
                            type="button"
                            onClick={() => setDevGuestMsgMode('popup')}
                            className={`rk-mini-btn ${
                              devGuestMsgMode === 'popup' ? 'rk-mini-btn-wine' : ''
                            }`}
                          >
                            Pop Up
                          </button>
                        </div>
                      </div>
                      <select
                        value={devSelectedGuestId}
                        disabled={devGuestsLoading}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setDevSelectedGuestId(nextId);
                          const found = devGuests.find((g) => String(g.id) === nextId);
                          setDevGuestMsgDraft(found?.developerMessage || '');
                          setDevGuestMsgMode(found?.developerMessageMode || 'message');
                          setDevGuestPopupHeadline(found?.developerPopupHeadline || '');
                          setDevGuestMsgStatus(null);
                        }}
                        className="rk-mini-input mt-2"
                      >
                        {devGuests.length === 0 ? (
                          <option value="">
                            {devGuestsLoading ? 'Loading guests...' : 'No guests found'}
                          </option>
                        ) : (
                          devGuests.map((g) => (
                            <option key={g.id} value={String(g.id)}>
                              {g.fullName}
                              {g.inviteCode ? ` · ID: ${g.inviteCode}` : ''}
                            </option>
                          ))
                        )}
                      </select>
                      {devGuestMsgMode === 'popup' && (
                        <input
                          type="text"
                          maxLength={140}
                          value={devGuestPopupHeadline}
                          onChange={(e) => setDevGuestPopupHeadline(e.target.value)}
                          placeholder="Pop Up Headline (required)..."
                          className="rk-mini-input mt-2"
                        />
                      )}
                      <textarea
                        rows={2}
                        value={devGuestMsgDraft}
                        onChange={(e) => setDevGuestMsgDraft(e.target.value)}
                        placeholder={
                          devGuestMsgMode === 'popup'
                            ? 'Pop Up Description shown inside the Pop Up screen...'
                            : "Private message displayed as 'Message from Developer' (no name)..."
                        }
                        className="rk-mini-input mt-2"
                      />
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-[color:var(--rk-ink-soft)]">
                          {devGuestMsgStatus || 'Sender name is strictly hidden.'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={devBusyKey === 'devGuestMsg' || !devSelectedGuestId}
                            onClick={() => void handleSendDevGuestMessage('')}
                            className="rk-mini-btn"
                          >
                            Clear
                          </button>
                          <button
                            type="button"
                            disabled={devBusyKey === 'devGuestMsg' || !devSelectedGuestId}
                            onClick={() => void handleSendDevGuestMessage(devGuestMsgDraft)}
                            className="rk-mini-btn rk-mini-btn-wine"
                          >
                            <Send className="h-3 w-3" aria-hidden="true" />
                            <span>
                              {devGuestMsgMode === 'popup' ? 'Send Pop Up' : 'Send Message'}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </motion.section>

            {/* 2b. COUNTDOWN — deep-wine countdown band */}
            <motion.section
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.78, ease: SMOOTH_EASE }}
              aria-label={copy.countdown.label}
              className="rk-card-wine p-6 sm:p-8 lg:px-10"
            >
              <div
                className="pointer-events-none absolute -top-20 -right-16 h-56 w-56 rounded-full border border-[color:var(--rk-gold)]/20"
                aria-hidden="true"
              />
              <div
                className="rk-dots pointer-events-none absolute bottom-0 left-0 h-32 w-32 opacity-20"
                aria-hidden="true"
              />
              <div className="relative grid gap-4 lg:grid-cols-12 lg:items-center lg:gap-10">
                <div className="lg:col-span-5">
                  <span className="rk-kicker rk-kicker-on-dark">
                    <span className="rk-kicker-line" aria-hidden="true" />
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    Save the Date
                  </span>
                  <h2 className="mt-3 font-serif text-[2rem] leading-[1.05] font-medium text-[color:var(--rk-cream)] sm:text-[2.4rem]">
                    Counting down to{' '}
                    <span className="font-normal text-[color:var(--rk-gold-bright)] italic">
                      forever
                    </span>
                    .
                  </h2>
                  <p className="mt-2.5 max-w-md text-xs leading-relaxed text-[color:var(--rk-cream-soft)]">
                    {settings.eventDate} · {settings.venueName}, {settings.venueLocation}
                  </p>
                </div>
                <div className="lg:col-span-7">
                  <WeddingCountdown
                    eventDate={settings.eventDate}
                    accentColor={settings.accentColor}
                    isDark={isDark}
                    language={language}
                    variant="burgundy"
                  />
                </div>
              </div>
            </motion.section>

            {/* 3. WHERE TO MEET — asymmetric editorial venue spread */}
            <motion.section
              id="where-to-meet"
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.12 }}
              transition={{ duration: 0.8, ease: SMOOTH_EASE }}
              className="scroll-mt-28 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center lg:gap-12"
            >
              <div className="relative order-1 lg:order-none lg:col-span-5">
                <div
                  className="pointer-events-none absolute -top-4 -left-4 hidden h-full w-full rounded-[1.8rem] border border-[color:var(--rk-line-strong)] lg:block"
                  aria-hidden="true"
                />
                <div className="rk-photo-frame aspect-[4/3] sm:aspect-[16/10] lg:aspect-[4/5]">
                  {!venueImgFailed ? (
                    <img
                      src={activeVenuePhoto}
                      alt={`${settings.venueName}, ${settings.venueLocation}`}
                      referrerPolicy="no-referrer"
                      onError={() => setVenueImgFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full min-h-[260px] flex-col items-center justify-center gap-3 bg-[var(--rk-wine)] p-8 text-center">
                      <MapPin
                        className="h-8 w-8 text-[color:var(--rk-gold-bright)]"
                        aria-hidden="true"
                      />
                      <p className="font-serif text-2xl text-[color:var(--rk-cream)]">
                        {settings.venueName}
                      </p>
                    </div>
                  )}
                  <div
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#14030a]/85 via-[#14030a]/10 to-transparent"
                    aria-hidden="true"
                  />
                  <div className="absolute inset-x-0 bottom-0 p-6 sm:p-7">
                    <p className="text-[10px] font-semibold tracking-[0.24em] text-[color:var(--rk-gold-bright)] uppercase">
                      {settings.eventDate}
                    </p>
                    <p className="mt-1 font-serif text-3xl leading-tight font-medium text-[color:var(--rk-cream)]">
                      {settings.venueName}
                    </p>
                    <p className="mt-0.5 text-xs text-[color:var(--rk-cream-soft)]">
                      {settings.venueLocation}
                    </p>
                  </div>
                </div>
              </div>

              <div className="order-2 lg:order-none lg:col-span-7">
                <span className="rk-kicker">
                  <span className="rk-kicker-line" aria-hidden="true" />
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  {copy.portal.whereToMeetKicker}
                </span>

                <h2 className="rk-display mt-3 text-[2.3rem] text-[color:var(--rk-ink)] sm:text-5xl">
                  {settings.venueName},{' '}
                  <span className="font-normal text-[color:var(--rk-wine-bright)] italic dark:text-[color:var(--rk-gold-bright)]">
                    {settings.venueLocation}
                  </span>
                </h2>

                <dl className="mt-7 border-t border-[color:var(--rk-line)]">
                  <div className="grid grid-cols-1 gap-1 border-b border-[color:var(--rk-line)] py-4 sm:grid-cols-12 sm:gap-4">
                    <dt className="font-mono text-[10px] font-medium tracking-[0.2em] text-[color:var(--rk-ink-soft)] uppercase sm:col-span-4">
                      {copy.portal.dateLabel}
                    </dt>
                    <dd className="text-sm font-semibold text-[color:var(--rk-ink)] sm:col-span-8">
                      {settings.eventDate}
                    </dd>
                  </div>
                  <div className="grid grid-cols-1 gap-1 border-b border-[color:var(--rk-line)] py-4 sm:grid-cols-12 sm:gap-4">
                    <dt className="font-mono text-[10px] font-medium tracking-[0.2em] text-[color:var(--rk-ink-soft)] uppercase sm:col-span-4">
                      {copy.portal.venueLabel}
                    </dt>
                    <dd className="text-sm font-semibold text-[color:var(--rk-ink)] sm:col-span-8">
                      {settings.venueName}
                    </dd>
                  </div>
                  <div className="grid grid-cols-1 gap-1 border-b border-[color:var(--rk-line)] py-4 sm:grid-cols-12 sm:gap-4">
                    <dt className="font-mono text-[10px] font-medium tracking-[0.2em] text-[color:var(--rk-ink-soft)] uppercase sm:col-span-4">
                      {copy.portal.cityLabel}
                    </dt>
                    <dd className="text-sm font-semibold text-[color:var(--rk-ink)] sm:col-span-8">
                      {settings.venueLocation}
                    </dd>
                  </div>
                  <div className="grid grid-cols-1 gap-1 border-b border-[color:var(--rk-line)] py-4 sm:grid-cols-12 sm:gap-4">
                    <dt className="font-mono text-[10px] font-medium tracking-[0.2em] text-[color:var(--rk-ink-soft)] uppercase sm:col-span-4">
                      {copy.portal.meetingNoteLabel}
                    </dt>
                    <dd className="text-sm leading-relaxed text-[color:var(--rk-ink-soft)] sm:col-span-8">
                      {copy.portal.meetingNoteBody}
                    </dd>
                  </div>
                </dl>

                {settings.facebookContacts.length > 0 && (
                  <div className="mt-6">
                    <p className="rk-kicker rk-kicker-sm">
                      <span className="rk-kicker-line rk-kicker-line-sm" aria-hidden="true" />
                      {copy.portal.fbAlternativeLabel}
                    </p>
                    <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {settings.facebookContacts.map((contact) => (
                        <a
                          key={contact.id}
                          href={contact.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group flex min-h-[2.9rem] min-w-0 items-center gap-2.5 rounded-xl border border-[color:var(--rk-line)] bg-[var(--rk-card)] px-3.5 py-2.5 text-xs transition-colors hover:border-[color:var(--rk-line-strong)]"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--rk-paper-2)] text-[color:var(--rk-cta-text)]">
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold text-[color:var(--rk-ink)] transition-colors group-hover:text-[color:var(--rk-cta-text)]">
                              {formatPersonName(contact.name, language)}
                            </span>
                            <span className="mt-0.5 block truncate font-mono text-[10px] text-[color:var(--rk-ink-soft)]">
                              {contact.url}
                            </span>
                          </span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </motion.section>

            {/* 4. DRESS CODE — atelier palette */}
            <motion.section
              id="dress-code"
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.1 }}
              transition={{ duration: 0.8, ease: SMOOTH_EASE }}
              className="scroll-mt-28"
            >
              <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center lg:gap-12">
                <div className="order-2 lg:order-1 lg:col-span-5">
                  <div className="rk-photo-frame aspect-[4/3] sm:aspect-[16/10] lg:aspect-[4/5]">
                    {!frontImgFailed ? (
                      <img
                        src={activePhoto}
                        alt={`${settings.partnerNames} main wedding color palette and florals`}
                        referrerPolicy="no-referrer"
                        onError={() => setFrontImgFailed(true)}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-3 bg-[var(--rk-paper-2)] p-8 text-center">
                        <Palette
                          className="h-8 w-8 text-[color:var(--rk-cta-text)]"
                          aria-hidden="true"
                        />
                        <p className="font-serif text-2xl text-[color:var(--rk-ink)]">
                          {formatPersonName(settings.partnerNames, language)}
                        </p>
                      </div>
                    )}
                    <div
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#14030a]/55 via-transparent to-transparent"
                      aria-hidden="true"
                    />
                    <div className="absolute bottom-5 left-5 flex items-center gap-1.5">
                      {DRESS_CODE_SWATCHES.map((swatch) => (
                        <span
                          key={swatch.id}
                          title={`${swatch.name} (${swatch.hex})`}
                          style={{ backgroundColor: swatch.hex }}
                          className="inline-block h-6 w-6 rounded-full border-2 border-white/85 shadow-sm"
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <div className="order-1 lg:order-2 lg:col-span-7">
                  <span className="rk-kicker">
                    <span className="rk-kicker-line" aria-hidden="true" />
                    <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                    {copy.portal.dressCodeKicker}
                  </span>

                  <h2 className="rk-display mt-3 text-[2.05rem] text-[color:var(--rk-ink)] sm:text-[2.75rem]">
                    {copy.portal.dressCodeTitle}
                  </h2>

                  <p className="mt-4 max-w-2xl text-[0.95rem] leading-relaxed text-[color:var(--rk-ink-soft)]">
                    {copy.portal.dressCodeSubtitle}
                  </p>
                </div>
              </div>

              <div className="mt-8 grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:mt-10 lg:grid-cols-5">
                {DRESS_CODE_SWATCHES.map((swatch, idx) => (
                  <article key={swatch.id} className="rk-swatch-card">
                    <div
                      style={{ backgroundColor: swatch.hex }}
                      className="relative h-24 sm:h-32"
                    >
                      <span
                        style={{ color: swatch.textOnSwatch }}
                        className="absolute right-3 bottom-2.5 font-serif text-2xl leading-none font-medium opacity-80"
                        aria-hidden="true"
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                    </div>
                    <div className="p-3.5">
                      <p className="text-[10px] leading-snug font-bold tracking-[0.16em] text-[color:var(--rk-ink)] uppercase">
                        {swatch.name}
                      </p>
                      <p className="mt-1 text-[11px] leading-snug text-[color:var(--rk-ink-soft)]">
                        {swatch.roleEn}
                      </p>
                      <p className="mt-2 font-mono text-[10px] font-medium tracking-wider text-[color:var(--rk-gold-ink)] tabular-nums">
                        {swatch.hex}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            </motion.section>

            {/* 5. PERMANENT GALLERY — wine postcard band */}
            <motion.section
              id="posts-images-banner"
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.12 }}
              transition={{ duration: 0.78, ease: SMOOTH_EASE }}
              className="rk-hero scroll-mt-28 grid lg:grid-cols-12"
            >
              <div className="relative z-10 flex flex-col justify-center p-7 sm:p-10 lg:col-span-7 lg:p-12">
                <span className="rk-kicker rk-kicker-on-dark">
                  <span className="rk-kicker-line" aria-hidden="true" />
                  <Images className="h-3.5 w-3.5" aria-hidden="true" />
                  {copy.portal.picturesSectionKicker}
                </span>
                <h2 className="rk-display mt-4 text-[2.5rem] text-[color:var(--rk-cream)] sm:text-5xl">
                  {copy.portal.picturesSectionTitle}
                </h2>
                <p className="mt-3.5 max-w-xl text-sm leading-relaxed text-[color:var(--rk-cream-soft)]">
                  {copy.portal.picturesSectionDesc}
                </p>
                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenPictures?.()}
                    className="rk-btn rk-btn-gold"
                  >
                    <Images className="h-4 w-4" aria-hidden="true" />
                    {copy.portal.openPicturesCta}
                  </button>
                </div>
              </div>

              <div className="relative min-h-[240px] overflow-hidden lg:col-span-5 lg:min-h-[360px]">
                <img
                  src={floralCrestImg}
                  alt={`${settings.partnerNames} floral crest and invitation stationery`}
                  loading="lazy"
                  className="absolute inset-0 h-full w-full origin-[30%_50%] scale-[1.5] object-cover"
                />
                <div
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#14030a]/70 via-transparent to-[#14030a]/20 lg:bg-gradient-to-r lg:from-[#14030a] lg:via-[#14030a]/15 lg:to-transparent"
                  aria-hidden="true"
                />
                <div className="rk-frame" aria-hidden="true" />
                <div className="absolute top-6 right-6 lg:top-8 lg:right-8">
                  <span className="rk-chip rk-chip-glass">
                    <span
                      className="inline-block h-1.5 w-1.5 rounded-full bg-[color:var(--rk-gold-bright)]"
                      aria-hidden="true"
                    />
                    Permanent Archive
                  </span>
                </div>
              </div>
            </motion.section>

            {/* 6. PERSONAL RSVP — two-tone wine rail + paper response folio */}
            <motion.section
              id="guest-rsvp"
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.08 }}
              transition={{ duration: 0.82, ease: SMOOTH_EASE }}
              className="rk-card scroll-mt-28 grid overflow-hidden rounded-[2rem] lg:grid-cols-12"
            >
              <aside className="rk-hero-copy relative flex flex-col justify-between gap-8 p-7 sm:p-9 lg:col-span-4">
                <div
                  className="pointer-events-none absolute -top-16 -right-16 h-52 w-52 rounded-full border border-[color:var(--rk-gold)]/20"
                  aria-hidden="true"
                />
                <div
                  className="rk-dots pointer-events-none absolute right-0 bottom-0 h-32 w-32 opacity-20"
                  aria-hidden="true"
                />
                <div className="relative">
                  <span className="rk-kicker rk-kicker-on-dark">
                    <span className="rk-kicker-line" aria-hidden="true" />
                    {copy.portal.quickSurveyKicker}
                  </span>
                  <p className="mt-5 font-serif text-[2.1rem] leading-[1.02] font-medium text-[color:var(--rk-cream)] sm:text-[2.5rem]">
                    {partnerNameOne}{' '}
                    {partnerNameTwo && (
                      <>
                        <span className="rk-amp text-[0.85em]">&amp;</span> {partnerNameTwo}
                      </>
                    )}
                  </p>
                  <p className="mt-4 text-xs leading-relaxed text-[color:var(--rk-cream-soft)]">
                    {settings.eventDate} · {settings.venueName}, {settings.venueLocation}
                  </p>
                </div>

                <div className="relative border-t border-[rgba(255,247,236,0.18)] pt-5">
                  <span className="rk-chip rk-chip-on-dark">
                    {loggedInGuest.surveySubmitted ? (
                      <Check
                        className="h-3.5 w-3.5 text-[color:var(--rk-gold-bright)]"
                        aria-hidden="true"
                      />
                    ) : (
                      <Clock
                        className="h-3.5 w-3.5 text-[color:var(--rk-gold-bright)]"
                        aria-hidden="true"
                      />
                    )}
                    {loggedInGuest.surveySubmitted
                      ? view.kind === 'whitelist' && view.justSubmitted
                        ? copy.portal.rsvpConfirmed
                        : copy.portal.finalRecorded
                      : 'Awaiting your reply'}
                  </span>
                  <p className="mt-3 font-mono text-[10px] tracking-[0.16em] text-[color:var(--rk-cream-soft)] uppercase">
                    {loggedInGuest.isDeveloper
                      ? `Startsurvey · ${copy.common.developerLabel} · ${copy.portal.nameCodeHidden}`
                      : loggedInGuest.inviteCode
                        ? `/${loggedInGuest.inviteCode} · ${copy.portal.uniqueIdLabel}: ${loggedInGuest.inviteCode}`
                        : 'Startsurvey'}
                  </p>
                </div>
              </aside>

              <div className="relative p-7 sm:p-10 lg:col-span-8">
                {view.kind === 'whitelist' && view.justSubmitted && <CelebrationBurst />}

                {/* Opening Animation (Before Survey) & Closing Animation (After Survey) */}
                <AnimatePresence mode="wait">
                  {loggedInGuest.surveySubmitted ? (
                    <motion.div
                      key="after-survey-closed"
                      initial={{ opacity: 0, y: 26, scale: 0.975 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -16, scale: 0.97 }}
                      transition={{ duration: 0.85, delay: 0.08, ease: SMOOTH_EASE }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <span className="flex h-12 w-12 items-center justify-center rounded-full border border-[color:var(--rk-gold)]/60 bg-[var(--rk-cta)] text-[color:var(--rk-cta-ink)] shadow-[0_14px_28px_-16px_rgba(56,7,15,0.6)]">
                            {view.kind === 'whitelist' && view.justSubmitted ? (
                              <Heart className="h-5 w-5" aria-hidden="true" />
                            ) : (
                              <Lock className="h-5 w-5" aria-hidden="true" />
                            )}
                          </span>
                          <div>
                            <p className="rk-kicker rk-kicker-sm">
                              <span
                                className="rk-kicker-line rk-kicker-line-sm"
                                aria-hidden="true"
                              />
                              {view.kind === 'whitelist' && view.justSubmitted
                                ? copy.portal.rsvpConfirmed
                                : copy.portal.finalRecorded}
                            </p>
                            <p className="mt-1 font-mono text-[10px] tracking-[0.18em] text-[color:var(--rk-ink-soft)] uppercase">
                              Sealed &amp; recorded
                            </p>
                          </div>
                        </div>
                        <span className="rk-chip rk-chip-gold font-mono text-[10px] tracking-[0.16em] uppercase">
                          Final
                        </span>
                      </div>

                      <h2 className="rk-display mt-5 text-[2.1rem] text-[color:var(--rk-ink)] sm:text-[2.6rem]">
                        {view.kind === 'whitelist' && view.justSubmitted
                          ? `${copy.portal.thankYouPrefix} ${loggedInDisplayName}`
                          : `${copy.portal.welcomeBackPrefix} ${loggedInDisplayName}`}
                      </h2>

                      <p className="mt-3 max-w-xl text-sm leading-relaxed text-[color:var(--rk-ink-soft)]">
                        {copy.portal.alreadyRecordedMsg}
                      </p>

                      {view.kind === 'whitelist' && view.data.surveyResponse && (
                        <motion.div
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.72, delay: 0.18, ease: SMOOTH_EASE }}
                          className="mt-6 border-t border-[color:var(--rk-line)] pt-2 text-sm"
                        >
                          <div className="rk-response-row">
                            <span className="text-[color:var(--rk-ink-soft)]">
                              {copy.portal.attendanceLabel}
                            </span>
                            <span className="text-right font-semibold text-[color:var(--rk-ink)]">
                              {view.data.surveyResponse.attending
                                ? copy.portal.attendingValue
                                : copy.portal.declinedValue}
                            </span>
                          </div>

                          {view.data.surveyResponse.attending &&
                            view.data.surveyResponse.attendanceScope && (
                              <div className="rk-response-row">
                                <span className="text-[color:var(--rk-ink-soft)]">
                                  {copy.portal.joiningLabel}
                                </span>
                                <span className="text-right font-semibold text-[color:var(--rk-ink)]">
                                  {copy.portal.scopeOptions.find(
                                    (opt) =>
                                      opt.value === view.data.surveyResponse?.attendanceScope
                                  )?.label ?? view.data.surveyResponse.attendanceScope}
                                </span>
                              </div>
                            )}

                          {view.data.surveyResponse.attending &&
                            view.data.surveyResponse.partySize && (
                              <div className="rk-response-row">
                                <span className="text-[color:var(--rk-ink-soft)]">
                                  {copy.portal.partySizeLabel}
                                </span>
                                <span className="font-mono font-semibold text-[color:var(--rk-ink)] tabular-nums">
                                  {view.data.surveyResponse.partySize}{' '}
                                  {view.data.surveyResponse.partySize === 1
                                    ? copy.portal.guestUnitSingular
                                    : copy.portal.guestUnitPlural}
                                </span>
                              </div>
                            )}

                          {view.data.surveyResponse.attending &&
                            view.data.surveyResponse.dietaryNotes && (
                              <div className="rk-response-row">
                                <span className="text-[color:var(--rk-ink-soft)]">
                                  {copy.portal.dietaryLabel}
                                </span>
                                <span className="text-right font-semibold text-[color:var(--rk-ink)]">
                                  {copy.portal.dietaryPresets.find(
                                    (p) => p.value === view.data.surveyResponse?.dietaryNotes
                                  )?.label ?? view.data.surveyResponse.dietaryNotes}
                                </span>
                              </div>
                            )}

                          {view.data.surveyResponse.attending &&
                            view.data.surveyResponse.songRequest && (
                              <div className="rk-response-row">
                                <span className="text-[color:var(--rk-ink-soft)]">
                                  {copy.portal.songRequestLabel}
                                </span>
                                <span className="text-right font-semibold text-[color:var(--rk-ink)]">
                                  {view.data.surveyResponse.songRequest}
                                </span>
                              </div>
                            )}

                          {!view.data.surveyResponse.attending &&
                            view.data.surveyResponse.absenceReason && (
                              <div className="py-3">
                                <span className="block text-[11px] font-semibold tracking-[0.16em] text-[color:var(--rk-ink-soft)] uppercase">
                                  {copy.portal.absenceNoteLabel}
                                </span>
                                <p className="mt-1.5 text-sm leading-relaxed text-[color:var(--rk-ink)]">
                                  {view.data.surveyResponse.absenceReason}
                                </p>
                              </div>
                            )}

                          {view.data.surveyResponse.coupleMessage && (
                            <div className="mt-4 rounded-2xl border border-[color:var(--rk-line)] bg-[var(--rk-paper)] p-4">
                              <span className="block text-[11px] font-semibold tracking-[0.16em] text-[color:var(--rk-ink-soft)] uppercase">
                                {copy.portal.messageForPrefix}{' '}
                                {formatPersonName(settings.partnerNames, language)}
                              </span>
                              <p className="mt-1.5 font-serif text-lg leading-relaxed text-[color:var(--rk-ink)] italic">
                                “{view.data.surveyResponse.coupleMessage}”
                              </p>
                            </div>
                          )}
                        </motion.div>
                      )}
                    </motion.div>
                  ) : (
                    <motion.div
                      key="before-survey-open"
                      initial={{ opacity: 0, y: 28, scale: 0.975 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -24, scale: 0.955, filter: 'blur(3px)' }}
                      transition={{ duration: 0.78, ease: SMOOTH_EASE }}
                    >
                      <p className="font-serif text-2xl text-[color:var(--rk-wine-bright)] italic dark:text-[color:var(--rk-gold-bright)]">
                        {copy.portal.welcomePrefix}
                      </p>
                      <h2 className="rk-display mt-1 text-[2.2rem] text-[color:var(--rk-ink)] sm:text-[2.7rem]">
                        {loggedInDisplayName}
                      </h2>
                      <p className="mt-3 max-w-xl text-sm leading-relaxed text-[color:var(--rk-ink-soft)]">
                        {copy.portal.surveyIntro}
                      </p>

                      <form onSubmit={handleSurveySubmit} className="mt-7 space-y-6">
                        <div>
                          <p className="mb-3 text-sm font-semibold text-[color:var(--rk-ink)]">
                            {copy.portal.q1}
                          </p>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <button
                              type="button"
                              onClick={() => {
                                setAttending(true);
                                setSurveyError(null);
                              }}
                              data-selected={attending === true ? 'true' : 'false'}
                              className="rk-choice min-h-[3.5rem] px-4 py-3.5 text-sm whitespace-nowrap"
                            >
                              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                              {copy.portal.yesAttend}
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setAttending(false);
                                setSurveyError(null);
                              }}
                              data-selected={attending === false ? 'true' : 'false'}
                              className="rk-choice min-h-[3.5rem] px-4 py-3.5 text-sm whitespace-nowrap"
                            >
                              <X className="h-4 w-4 shrink-0" aria-hidden="true" />
                              {copy.portal.noDecline}
                            </button>
                          </div>
                        </div>

                        <AnimatePresence initial={false}>
                          {attending === true && (
                            <motion.div
                              key="attending-details-block"
                              initial={{ opacity: 0, height: 0, y: -8 }}
                              animate={{ opacity: 1, height: 'auto', y: 0 }}
                              exit={{ opacity: 0, height: 0, y: -8 }}
                              transition={{ duration: 0.52, ease: SMOOTH_EASE }}
                              className="space-y-5 overflow-hidden"
                            >
                              <div>
                                <p className="mb-2.5 text-sm font-semibold text-[color:var(--rk-ink)]">
                                  {copy.portal.q2Scope}
                                </p>
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                  {copy.portal.scopeOptions.map((scope) => (
                                    <button
                                      key={scope.value}
                                      type="button"
                                      onClick={() => setAttendanceScope(scope.value)}
                                      data-selected={
                                        attendanceScope === scope.value ? 'true' : 'false'
                                      }
                                      className="rk-choice min-h-[2.85rem] px-3 py-2.5 text-xs whitespace-nowrap"
                                    >
                                      {scope.label}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div>
                                <label
                                  htmlFor="song-request"
                                  className="mb-2 block text-sm font-semibold text-[color:var(--rk-ink)]"
                                >
                                  {copy.portal.q5Song}
                                </label>
                                <input
                                  id="song-request"
                                  type="text"
                                  value={songRequest}
                                  onChange={(e) => setSongRequest(e.target.value)}
                                  placeholder={copy.portal.songPlaceholder}
                                  className="rk-input"
                                />
                              </div>
                            </motion.div>
                          )}

                          {attending === false && (
                            <motion.div
                              key="absence-reason-block"
                              initial={{ opacity: 0, height: 0, y: -8 }}
                              animate={{ opacity: 1, height: 'auto', y: 0 }}
                              exit={{ opacity: 0, height: 0, y: -8 }}
                              transition={{ duration: 0.52, ease: SMOOTH_EASE }}
                              className="overflow-hidden"
                            >
                              <label
                                htmlFor="absence-reason"
                                className="mb-2 block text-sm font-semibold text-[color:var(--rk-ink)]"
                              >
                                {copy.portal.qAbsence}
                              </label>
                              <textarea
                                id="absence-reason"
                                rows={3}
                                value={absenceReason}
                                onChange={(e) => {
                                  setAbsenceReason(e.target.value);
                                  if (surveyError) setSurveyError(null);
                                }}
                                placeholder={copy.portal.qAbsencePlaceholder}
                                className="rk-input"
                              />
                            </motion.div>
                          )}
                        </AnimatePresence>

                        <div>
                          <label
                            htmlFor="couple-message"
                            className="mb-2 block text-sm font-semibold text-[color:var(--rk-ink)]"
                          >
                            {attending === true ? '4.' : attending === false ? '3.' : '2.'}{' '}
                            {copy.portal.qMessageTitle}
                          </label>
                          <textarea
                            id="couple-message"
                            rows={3}
                            value={coupleMessage}
                            onChange={(e) => setCoupleMessage(e.target.value)}
                            placeholder={`${copy.portal.qMessagePlaceholderPrefix} ${formatPersonName(settings.partnerNames, language)}...`}
                            className="rk-input"
                          />
                        </div>

                        {surveyError && <p className="rk-alert">{surveyError}</p>}

                        <button
                          type="submit"
                          disabled={surveySubmitting}
                          className="rk-btn rk-btn-wine w-full text-sm"
                        >
                          <Send className="h-4 w-4" aria-hidden="true" />
                          {surveySubmitting ? copy.portal.recordingRsvp : copy.portal.submitRsvp}
                        </button>
                      </form>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.section>

            {/* 7. CREDITS */}
            <motion.section
              id="credits-section"
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.1 }}
              transition={{ duration: 0.82, ease: SMOOTH_EASE }}
              className="scroll-mt-28"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <span className="rk-kicker">
                    <span className="rk-kicker-line" aria-hidden="true" />
                    <Award className="h-3.5 w-3.5" aria-hidden="true" />
                    {copy.credits.eyebrow}
                  </span>
                  <h2 className="rk-display mt-3 text-[2.2rem] text-[color:var(--rk-ink)] sm:text-[2.75rem]">
                    {copy.credits.heading}
                  </h2>
                  <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[color:var(--rk-ink-soft)]">
                    {copy.credits.subtitlePrefix}{' '}
                    {formatPersonName(settings.partnerNames, language, 'formal')}.
                  </p>
                </div>
                <Heart
                  className="hidden h-8 w-8 shrink-0 text-[color:var(--rk-gold)] sm:block"
                  aria-hidden="true"
                />
              </div>

              <div className="mt-7 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {settings.credits.map((item, idx) => (
                  <article
                    key={item.id}
                    className="rk-card rounded-2xl p-5 transition-transform duration-300 hover:-translate-y-0.5 motion-reduce:transform-none motion-reduce:transition-none"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="font-mono text-[10px] font-medium tracking-[0.18em] text-[color:var(--rk-gold-ink)]">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span
                        className="inline-block h-1.5 w-1.5 rounded-full bg-[color:var(--rk-gold)]"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="mt-3 text-[10px] font-bold tracking-[0.2em] text-[color:var(--rk-ink-soft)] uppercase">
                      {translateCreditRole(item.role, language)}
                    </p>
                    <p className="mt-1.5 font-serif text-xl leading-snug font-medium text-[color:var(--rk-ink)]">
                      {formatPersonName(item.names, language, 'credit')}
                    </p>
                  </article>
                ))}
              </div>
            </motion.section>

            {/* Deep-wine footer band */}
            <PortalFooter
              venueLine={settings.footerVenueLine}
              language={language}
              partnerNames={settings.partnerNames}
              onOpenLogs={onOpenLogs}
              onOpenCredits={onOpenCredits}
            />
          </main>
        </motion.div>
      ) : (
        // =========================================================================
        // FIRST-TIME / LOG-IN SCREEN — split editorial invitation cover
        // =========================================================================
        <motion.div
          key="guest-login-gate"
          initial={{ opacity: 0, scale: 0.985 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.98, y: -12 }}
          transition={{ duration: 0.65, ease: SMOOTH_EASE }}
          className="rk-login relative z-10 h-dvh w-full overflow-hidden transition-colors duration-300"
        >
          <div className="grid h-full w-full grid-rows-[auto_minmax(0,1fr)] lg:grid-cols-12 lg:grid-rows-1">
            {/* Cover — image-led editorial invitation */}
            <aside className="rk-login-cover relative order-1 flex flex-col justify-between overflow-hidden px-5 pt-4 pb-6 sm:px-8 sm:pt-5 sm:pb-8 lg:col-span-7 lg:h-full lg:px-12 lg:py-10">
              {!frontImgFailed ? (
                <img
                  src={activePhoto}
                  alt={`${settings.partnerNames} wedding florals`}
                  referrerPolicy="no-referrer"
                  onError={() => setFrontImgFailed(true)}
                  className="rk-cover-img"
                />
              ) : null}

              <div className="rk-frame z-[2]" aria-hidden="true" />

              <div className="relative z-10 flex items-center justify-between gap-3">
                <HamburgerMenu
                  language={language}
                  partnerNames={settings.partnerNames}
                  activeRoute="home"
                  inverted
                  onOpenHome={onOpenHome ?? resetToLogin}
                  onOpenLogs={onOpenLogs}
                  onOpenCredits={onOpenCredits}
                  onOpenAdmin={onOpenAdmin}
                />
                <button
                  type="button"
                  onClick={onToggleTheme}
                  aria-label={isDark ? copy.nav.lightMode : copy.nav.darkMode}
                  className="inline-flex h-11 items-center gap-2 rounded-full border border-[rgba(255,247,236,0.28)] bg-[rgba(255,247,236,0.06)] px-4 text-xs font-medium text-[color:var(--rk-cream)] transition-colors hover:border-[color:var(--rk-gold-bright)] hover:bg-[rgba(255,247,236,0.14)]"
                >
                  {isDark ? (
                    <Sun className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Moon className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">
                    {isDark ? copy.nav.lightMode : copy.nav.darkMode}
                  </span>
                </button>
              </div>

              <div className="relative z-10 mt-7 lg:mt-0">
                <span className="rk-kicker rk-kicker-on-dark">
                  <span className="rk-kicker-line" aria-hidden="true" />
                  {translateSettingText(settings.eyebrowText, language)}
                </span>
                <h1 className="rk-cover-names mt-4">
                  <span className="block">{partnerNameOne}</span>
                  {partnerNameTwo && (
                    <span className="mt-1 flex items-baseline gap-2.5 sm:gap-4">
                      <span className="rk-amp">&amp;</span>
                      <span>{partnerNameTwo}</span>
                    </span>
                  )}
                </h1>
                <div className="mt-5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[10px] font-semibold tracking-[0.2em] text-[color:var(--rk-cream-soft)] uppercase sm:text-[11px]">
                  <span>{settings.eventDate}</span>
                  <span
                    aria-hidden="true"
                    className="inline-block h-1 w-1 rounded-full bg-[color:var(--rk-gold-bright)]"
                  />
                  <span>{settings.venueName}</span>
                  <span
                    aria-hidden="true"
                    className="inline-block h-1 w-1 rounded-full bg-[color:var(--rk-gold-bright)]"
                  />
                  <span>{settings.venueLocation}</span>
                </div>
              </div>

              <div className="relative z-10 mt-8 hidden lg:block">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[10px] font-semibold tracking-[0.24em] text-[color:var(--rk-gold-bright)] uppercase">
                    Dress Palette
                  </span>
                  <span className="font-mono text-[10px] tracking-[0.14em] text-[color:var(--rk-cream-soft)]">
                    {DRESS_CODE_SWATCHES.length} Signature Shades
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-5 gap-2">
                  {DRESS_CODE_SWATCHES.map((swatch) => (
                    <div key={swatch.id} className="min-w-0">
                      <div
                        title={`${swatch.name} (${swatch.hex})`}
                        style={{ backgroundColor: swatch.hex }}
                        className="h-8 rounded-lg border border-[rgba(255,247,236,0.2)] shadow-[0_10px_24px_-12px_rgba(0,0,0,0.7)]"
                      />
                      <p className="mt-2 truncate text-[10px] font-medium text-[color:var(--rk-cream-soft)]">
                        {swatch.name}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </aside>

            {/* Access panel — invitation code / guest name gate */}
            <section className="rk-login-access relative order-2 flex min-h-0 flex-col overflow-hidden lg:col-span-5 lg:h-full">
              <div className="rk-watermark hidden lg:block" aria-hidden="true">
                &amp;
              </div>

              <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-7 sm:px-9 sm:py-10 lg:px-12 lg:py-12">
                <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
                  <div className="mb-8 hidden items-center gap-3 lg:flex">
                    <span className="rk-monogram">{monogramMark}</span>
                    <div className="min-w-0">
                      <p className="rk-kicker rk-kicker-sm">
                        <span className="rk-kicker-line rk-kicker-line-sm" aria-hidden="true" />
                        {formatPersonName(settings.partnerNames, language, 'formal')}
                      </p>
                      <p className="mt-1 font-serif text-lg leading-tight font-medium text-[color:var(--rk-ink)]">
                        {settings.venueName} · {settings.venueLocation}
                      </p>
                    </div>
                  </div>

                  {restoringSession ? (
                    <div className="mx-auto w-full max-w-md py-8 text-center">
                      <ColorSliderLoader language={language} label={copy.portal.checkingList} />
                    </div>
                  ) : (
                    <AnimatePresence mode="wait">
                      {view.kind === 'login' && (
                        <motion.div
                          key="login-view"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -14 }}
                          transition={{ duration: 0.52, ease: SMOOTH_EASE }}
                          className="mx-auto w-full max-w-md"
                        >
                          <span className="rk-kicker">
                            <span className="rk-kicker-line" aria-hidden="true" />
                            {translateSettingText(settings.loginKicker, language)}
                          </span>
                          <h2 className="rk-display mt-3 text-[2.2rem] text-[color:var(--rk-ink)] sm:text-[2.65rem]">
                            {translateSettingText(settings.loginHeading, language)}
                          </h2>
                          <p className="mt-3 text-sm leading-relaxed text-[color:var(--rk-ink-soft)]">
                            {translateSettingText(settings.loginSubtext, language)}
                          </p>

                          {runtimeState?.globalMessage?.trim() && (
                            <div className="rk-note rk-note-gold mt-4">
                              <div className="rk-kicker rk-kicker-sm">
                                <Megaphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>Message from Global</span>
                              </div>
                              <p className="mt-1.5 text-xs leading-relaxed whitespace-pre-wrap text-[color:var(--rk-ink)]">
                                {runtimeState.globalMessage}
                              </p>
                            </div>
                          )}

                          {passcodeGate ? (
                            <form onSubmit={handlePasscodeVerifySubmit} className="mt-6 space-y-4">
                              <div className="rk-note">
                                <div className="rk-kicker rk-kicker-sm">
                                  <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span>4-Digit Passcode Required</span>
                                </div>
                                <p className="mt-2 text-xs leading-relaxed text-[color:var(--rk-ink-soft)]">
                                  Welcome back,{' '}
                                  <strong className="font-semibold text-[color:var(--rk-ink)]">
                                    {passcodeGate.fullName}
                                  </strong>
                                  . Enter your 4-digit passcode to unlock your invitation.
                                </p>
                                <input
                                  id="guest-four-digit-passcode"
                                  type="password"
                                  inputMode="numeric"
                                  maxLength={4}
                                  autoFocus
                                  value={passcodeInput}
                                  onChange={(e) => {
                                    setPasscodeInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                                    if (loginError) setLoginError(null);
                                  }}
                                  placeholder="••••"
                                  autoComplete="one-time-code"
                                  aria-label="4-digit passcode"
                                  className="rk-input rk-input-code mt-3"
                                />
                                <p className="mt-2 text-[11px] leading-relaxed text-[color:var(--rk-ink-soft)]">
                                  Forgot your 4-digit passcode? Please contact an Admin or Developer
                                  for a Passcode Reset.
                                </p>
                              </div>

                              {loginError && (
                                <motion.p
                                  initial={{ opacity: 0, y: -6 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  transition={{ duration: 0.4, ease: SMOOTH_EASE }}
                                  className="rk-alert"
                                >
                                  {loginError}
                                </motion.p>
                              )}

                              <div className="flex gap-2.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPasscodeGate(null);
                                    setPasscodeInput('');
                                    setLoginError(null);
                                  }}
                                  className="rk-btn rk-btn-outline px-5 text-xs"
                                >
                                  Back
                                </button>
                                <button
                                  type="submit"
                                  disabled={loginLoading}
                                  className="rk-btn rk-btn-wine flex-1 text-sm"
                                >
                                  <Lock className="h-4 w-4" aria-hidden="true" />
                                  <span>{loginLoading ? 'Verifying...' : 'Unlock Account'}</span>
                                </button>
                              </div>
                            </form>
                          ) : monikaGate ? (
                            <form onSubmit={handleMonikaUnlockSubmit} className="mt-6 space-y-4">
                              <div className="rk-note">
                                <div className="rk-kicker rk-kicker-sm">
                                  <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span>
                                    {monikaGate === 'claim'
                                      ? 'Single-User Lock Setup'
                                      : 'Private Key Required'}
                                  </span>
                                </div>
                                <p className="mt-2 text-xs leading-relaxed text-[color:var(--rk-ink-soft)]">
                                  {monikaGate === 'claim'
                                    ? 'Set a private key (6+ chars) to bind this hidden account exclusively to you.'
                                    : 'Verify your private key to unlock your bound session.'}
                                </p>
                                <input
                                  id="monika-secret-key"
                                  type="password"
                                  autoFocus
                                  value={monikaSecretInput}
                                  onChange={(e) => {
                                    setMonikaSecretInput(e.target.value);
                                    if (loginError) setLoginError(null);
                                  }}
                                  placeholder={
                                    monikaGate === 'claim'
                                      ? 'Create private key (min 6 chars)'
                                      : 'Enter private key'
                                  }
                                  autoComplete="current-password"
                                  aria-label="Private key"
                                  className="rk-input mt-3"
                                />
                              </div>

                              {loginError && (
                                <motion.p
                                  initial={{ opacity: 0, y: -6 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  transition={{ duration: 0.4, ease: SMOOTH_EASE }}
                                  className="rk-alert"
                                >
                                  {loginError}
                                </motion.p>
                              )}

                              <div className="flex gap-2.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMonikaGate(null);
                                    setMonikaSecretInput('');
                                    setLoginError(null);
                                  }}
                                  className="rk-btn rk-btn-outline px-5 text-xs"
                                >
                                  Back
                                </button>
                                <button
                                  type="submit"
                                  disabled={loginLoading}
                                  className="rk-btn rk-btn-wine flex-1 text-sm"
                                >
                                  <Lock className="h-4 w-4" aria-hidden="true" />
                                  <span>
                                    {loginLoading
                                      ? 'Verifying...'
                                      : monikaGate === 'claim'
                                        ? 'Lock & Enter'
                                        : 'Unlock'}
                                  </span>
                                </button>
                              </div>
                            </form>
                          ) : recoverMode ? (
                            <form onSubmit={handleRecoverAccountSubmit} className="mt-6 space-y-4">
                              <div>
                                <label htmlFor="backup-recovery-code" className="rk-field-label">
                                  Backup PDF Recovery Code
                                </label>
                                <input
                                  id="backup-recovery-code"
                                  type="text"
                                  maxLength={12}
                                  value={backupCodeInput}
                                  onChange={(e) => {
                                    setBackupCodeInput(e.target.value.toUpperCase());
                                    if (loginError) setLoginError(null);
                                  }}
                                  placeholder="e.g. K7M4P9"
                                  autoComplete="off"
                                  className="rk-input font-mono tracking-[0.22em] uppercase placeholder:tracking-normal placeholder:normal-case"
                                />
                                <p className="mt-2 text-xs leading-relaxed text-[color:var(--rk-ink-soft)]">
                                  Enter the simple recovery code from your downloaded Backup PDF to
                                  restore an accidentally deleted account and your saved UI settings.
                                </p>
                              </div>

                              {loginError && (
                                <motion.p
                                  initial={{ opacity: 0, y: -6 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  transition={{ duration: 0.4, ease: SMOOTH_EASE }}
                                  className="rk-alert"
                                >
                                  {loginError}
                                </motion.p>
                              )}

                              <div className="flex gap-2.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRecoverMode(false);
                                    setBackupCodeInput('');
                                    setLoginError(null);
                                  }}
                                  className="rk-btn rk-btn-outline px-5 text-xs"
                                >
                                  Back
                                </button>
                                <button
                                  type="submit"
                                  disabled={loginLoading}
                                  className="rk-btn rk-btn-wine flex-1 text-sm whitespace-normal"
                                >
                                  <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
                                  <span>
                                    {loginLoading ? 'Restoring...' : 'Recover Account & Settings'}
                                  </span>
                                </button>
                              </div>
                            </form>
                          ) : (
                            <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
                              <div>
                                <label htmlFor="guest-full-name" className="rk-field-label">
                                  {copy.portal.fullNameLabel}
                                </label>
                                <input
                                  id="guest-full-name"
                                  type="text"
                                  value={fullNameInput}
                                  onChange={(e) => {
                                    setFullNameInput(e.target.value);
                                    if (loginError) setLoginError(null);
                                  }}
                                  placeholder={copy.portal.fullNamePlaceholder}
                                  autoComplete="name"
                                  className="rk-input rk-input-lg text-base"
                                />

                                <div className="rk-note mt-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.14em] text-[color:var(--rk-ink-soft)] uppercase">
                                      <Users
                                        className="h-3.5 w-3.5 text-[color:var(--rk-cta-text)]"
                                        aria-hidden="true"
                                      />
                                      Database Registry
                                    </span>
                                    <span className="font-mono text-xs font-semibold text-[color:var(--rk-ink)] tabular-nums">
                                      {totalPeopleInDb !== null
                                        ? `${totalPeopleInDb} ${totalPeopleInDb === 1 ? 'Person' : 'People'} in Database`
                                        : 'Loading count...'}
                                    </span>
                                  </div>
                                  <p className="mt-1 text-xs leading-relaxed text-[color:var(--rk-ink-soft)]">
                                    {copy.portal.nameHint}
                                  </p>
                                </div>
                              </div>

                              {loginError && (
                                <motion.p
                                  initial={{ opacity: 0, y: -6 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  transition={{ duration: 0.4, ease: SMOOTH_EASE }}
                                  className="rk-alert"
                                >
                                  {loginError}
                                </motion.p>
                              )}

                              <button
                                type="submit"
                                disabled={loginLoading}
                                className="rk-btn rk-btn-wine w-full text-sm"
                              >
                                <UserCheck className="h-4 w-4" aria-hidden="true" />
                                {loginLoading
                                  ? copy.portal.checkingList
                                  : translateSettingText(settings.loginCtaLabel, language)}
                              </button>

                              <div className="pt-1 text-center">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRecoverMode(true);
                                    setLoginError(null);
                                  }}
                                  className="inline-flex min-h-[2.75rem] items-center gap-1.5 text-xs font-semibold text-[color:var(--rk-cta-text)] underline-offset-4 transition-colors hover:underline"
                                >
                                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Recover Deleted Account with Backup Code</span>
                                </button>
                              </div>
                            </form>
                          )}
                        </motion.div>
                      )}

                      {view.kind === 'unknown' && (
                        <motion.div
                          key="unknown-view"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -14 }}
                          transition={{ duration: 0.52, ease: SMOOTH_EASE }}
                          className="mx-auto w-full max-w-md"
                        >
                          <button
                            type="button"
                            onClick={resetToLogin}
                            className="mb-4 inline-flex min-h-[2.5rem] items-center gap-1.5 text-xs font-semibold text-[color:var(--rk-ink-soft)] transition-colors hover:text-[color:var(--rk-cta-text)]"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                            {copy.portal.tryAnotherName}
                          </button>

                          {view.data.pendingRequest ? (
                            <div className="rk-card rounded-3xl p-6 sm:p-7">
                              <div className="flex items-center gap-3">
                                <span className="flex h-11 w-11 items-center justify-center rounded-full border border-[color:var(--rk-gold)]/55 bg-[var(--rk-paper-2)] text-[color:var(--rk-gold-ink)]">
                                  <Clock className="h-5 w-5" aria-hidden="true" />
                                </span>
                                <p className="rk-kicker rk-kicker-sm">
                                  <span
                                    className="rk-kicker-line rk-kicker-line-sm"
                                    aria-hidden="true"
                                  />
                                  {copy.portal.pendingReviewKicker}
                                </p>
                              </div>

                              <h2 className="rk-display mt-4 text-[2rem] text-[color:var(--rk-ink)] sm:text-3xl">
                                {copy.portal.requestUnderReview}
                              </h2>

                              <p className="mt-3 text-sm leading-relaxed text-[color:var(--rk-ink-soft)]">
                                {copy.portal.requestPendingDesc}
                              </p>

                              <div className="mt-5 border-t border-[color:var(--rk-line)] pt-3 text-xs text-[color:var(--rk-ink-soft)]">
                                {copy.portal.submittedFor}{' '}
                                <strong className="font-semibold text-[color:var(--rk-ink)]">
                                  {view.data.pendingRequest.guestName}
                                </strong>
                              </div>
                            </div>
                          ) : (
                            <div>
                              <span className="rk-kicker">
                                <span className="rk-kicker-line" aria-hidden="true" />
                                {copy.portal.nameNotFoundKicker}
                              </span>
                              <h2 className="rk-display mt-3 text-[2rem] text-[color:var(--rk-ink)] sm:text-[2.2rem]">
                                {copy.portal.nameNotFoundHeadingPrefix} “{view.data.queriedName}”{' '}
                                {copy.portal.nameNotFoundHeadingSuffix}
                              </h2>
                              <p className="mt-3 text-sm leading-relaxed text-[color:var(--rk-ink-soft)]">
                                {copy.portal.nameNotFoundDesc}
                              </p>

                              <form onSubmit={handleAccessRequestSubmit} className="mt-6 space-y-4">
                                <div>
                                  <label htmlFor="request-full-name" className="rk-field-label">
                                    {copy.portal.yourFullName}
                                  </label>
                                  <input
                                    id="request-full-name"
                                    type="text"
                                    value={requestName}
                                    onChange={(e) => {
                                      setRequestName(e.target.value);
                                      if (requestError) setRequestError(null);
                                    }}
                                    placeholder={copy.portal.fullNamePlaceholder}
                                    className="rk-input"
                                  />
                                </div>

                                <div>
                                  <label htmlFor="request-note" className="rk-field-label">
                                    {copy.portal.optionalNote}
                                  </label>
                                  <textarea
                                    id="request-note"
                                    rows={2}
                                    value={requestNote}
                                    onChange={(e) => setRequestNote(e.target.value)}
                                    placeholder={`${copy.portal.howDoYouKnow} ${formatPersonName(settings.partnerNames, language)}?`}
                                    className="rk-input"
                                  />
                                </div>

                                {requestError && <p className="rk-alert">{requestError}</p>}

                                <button
                                  type="submit"
                                  disabled={requestSubmitting}
                                  className="rk-btn rk-btn-wine w-full text-sm"
                                >
                                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                                  {requestSubmitting
                                    ? copy.portal.submittingRequest
                                    : copy.portal.submitRequest}
                                </button>
                              </form>
                            </div>
                          )}
                        </motion.div>
                      )}

                      {view.kind === 'blacklist' && (
                        <motion.div
                          key="blacklist-view"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -14 }}
                          transition={{ duration: 0.52, ease: SMOOTH_EASE }}
                          className="mx-auto w-full max-w-md"
                        >
                          <button
                            type="button"
                            onClick={resetToLogin}
                            className="mb-4 inline-flex min-h-[2.5rem] items-center gap-1.5 text-xs font-semibold text-[color:var(--rk-ink-soft)] transition-colors hover:text-[color:var(--rk-cta-text)]"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                            {copy.portal.backToLogin}
                          </button>

                          <div className="rk-card rounded-3xl p-6 sm:p-7">
                            <div className="flex items-center gap-3">
                              <span className="flex h-11 w-11 items-center justify-center rounded-full border border-[color:var(--rk-gold)]/55 bg-[var(--rk-paper-2)] text-[color:var(--rk-cta-text)]">
                                <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                              </span>
                              <p className="rk-kicker rk-kicker-sm">
                                <span
                                  className="rk-kicker-line rk-kicker-line-sm"
                                  aria-hidden="true"
                                />
                                {copy.portal.blacklistKicker}
                              </p>
                            </div>

                            <h2 className="rk-display mt-4 text-[2rem] text-[color:var(--rk-ink)] sm:text-3xl">
                              {copy.portal.helloPrefix}{' '}
                              {formatPersonName(view.data.guest?.fullName || '', language)}
                            </h2>

                            <p className="mt-3 text-sm leading-relaxed text-[color:var(--rk-ink-soft)]">
                              {copy.portal.blacklistDesc}
                            </p>

                            {view.data.guest?.adminMessage && (
                              <div className="mt-5 rounded-2xl border border-[color:var(--rk-line)] bg-[var(--rk-paper)] p-4">
                                <p className="font-mono text-[10px] font-semibold tracking-[0.18em] text-[color:var(--rk-ink-soft)] uppercase">
                                  {copy.portal.messageFromOrganizers}
                                </p>
                                <p className="mt-2 font-serif text-lg leading-relaxed text-[color:var(--rk-ink)] italic">
                                  “{view.data.guest.adminMessage}”
                                </p>
                              </div>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  )}
                </div>

                <p className="mt-8 text-center text-[10px] font-medium tracking-[0.22em] text-[color:var(--rk-ink-soft)] uppercase">
                  By invitation · {formatPersonName(settings.partnerNames, language, 'formal')}
                </p>
              </div>
            </section>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
