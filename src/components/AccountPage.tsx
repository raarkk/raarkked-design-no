import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Camera,
  Check,
  Clock,
  Copy,
  Download,
  KeyRound,
  Lock,
  LogOut,
  Moon,
  Palette,
  RefreshCw,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  Users,
  XCircle,
  Zap,
} from 'lucide-react';
import { useGuestSession } from '../lib/guest-session-context';
import { formatPersonName, getUiCopy, type AppLanguage } from '../lib/i18n';
import { downloadUserBackupPdf } from '../lib/pdf-export';
import type {
  AccountBackupPayloadDTO,
  DesignPreset,
  GuestDTO,
  GuestLookupResult,
  WeddingSettingsDTO,
} from '../types/wedding';
import { HamburgerMenu } from './HamburgerMenu';
import { PortalFooter } from './PortalFooter';
import { PostCountAvatar } from './PostCountAvatar';

interface AccountPageProps {
  settings: WeddingSettingsDTO;
  isDark: boolean;
  language: AppLanguage;
  guestProfile: GuestDTO | null;
  guestToken: string | null;
  onToggleTheme: () => void;
  onOpenAvatarModal: () => void;
  onGuestUpdated: (guest: GuestDTO) => void;
  onSwitchGuest: (result: GuestLookupResult) => void;
  onSignOut: () => void;
  onOpenHome: () => void;
  onOpenLogs: () => void;
  onOpenCredits: () => void;
  onOpenAdmin: () => void;
}

const PRESET_DEFINITIONS: Array<{
  id: DesignPreset;
  swatches: [string, string, string];
}> = [
  { id: 'classic', swatches: ['#FFFFFF', '#6B0F1A', '#C49243'] },
  { id: 'neon', swatches: ['#070B18', '#22D3EE', '#E879F9'] },
  { id: 'cinematic', swatches: ['#090807', '#E5B84B', '#2A2218'] },
  { id: 'plain', swatches: ['#F8FAFC', '#1E293B', '#94A3B8'] },
  { id: 'rose', swatches: ['#FFF5F7', '#BE185D', '#F9A8D4'] },
  { id: 'midnight', swatches: ['#0C1222', '#4F46E5', '#A5B4FC'] },
];

const COOLDOWN_DAYS = 30;
const COOLDOWN_MS = COOLDOWN_DAYS * 24 * 60 * 60 * 1000;

export function AccountPage({
  settings,
  isDark,
  language,
  guestProfile,
  guestToken,
  onToggleTheme,
  onOpenAvatarModal,
  onGuestUpdated,
  onSwitchGuest,
  onSignOut,
  onOpenHome,
  onOpenLogs,
  onOpenCredits,
  onOpenAdmin,
}: AccountPageProps) {
  const {
    designPreset,
    onChangeDesignPreset,
    preloadEnabled,
    onTogglePreloadEnabled,
    preloadingActive,
    preloadProgress,
    preloadLastCompleted,
    triggerPreloadPages,
  } = useGuestSession();

  const copy = getUiCopy(language);
  const acc = copy.account;

  const [refreshingCode, setRefreshingCode] = useState(false);
  const [codeNotice, setCodeNotice] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const [switchInput, setSwitchInput] = useState('');
  const [switchLoading, setSwitchLoading] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [switchSuccess, setSwitchSuccess] = useState<string | null>(null);
  const [switchMonikaGate, setSwitchMonikaGate] = useState<'claim' | 'verify' | null>(null);
  const [switchMonikaSecret, setSwitchMonikaSecret] = useState('');
  const [switchPasscodeGate, setSwitchPasscodeGate] = useState<{
    guestId: number;
    fullName: string;
  } | null>(null);
  const [switchPasscodeInput, setSwitchPasscodeInput] = useState('');

  const [pinCurrent, setPinCurrent] = useState('');
  const [pinNew, setPinNew] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinAck, setPinAck] = useState(false);
  const [pinSaving, setPinSaving] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinNotice, setPinNotice] = useState<string | null>(null);

  const [backupDownloading, setBackupDownloading] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [copiedBackupCode, setCopiedBackupCode] = useState(false);

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteConfirmName, setDeleteConfirmName] = useState('');
  const [deleteConfirmCode, setDeleteConfirmCode] = useState('');
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const isAuthenticated = Boolean(guestToken && guestProfile);
  const isProtectedAccount = Boolean(guestProfile?.isDeveloper || guestProfile?.isMonika);

  useEffect(() => {
    if (!guestProfile?.pendingDeleteAt) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [guestProfile?.pendingDeleteAt]);

  useEffect(() => {
    if (!guestProfile?.pendingDeleteAt || !guestToken) return;
    const dueMs = new Date(guestProfile.pendingDeleteAt).getTime();
    if (!Number.isFinite(dueMs) || dueMs > nowMs) return;

    let active = true;
    const pollSession = async () => {
      try {
        const res = await fetch('/api/guests/session', {
          cache: 'no-store',
          headers: { 'x-guest-token': guestToken },
        });
        if (!active) return;
        if (res.status === 401) {
          onSignOut();
        }
      } catch {
        // Ignore transient poll failure
      }
    };
    const timer = window.setInterval(() => {
      void pollSession();
    }, 4000);
    void pollSession();

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [guestProfile?.pendingDeleteAt, guestToken, nowMs, onSignOut]);

  const lastCodeChangeMs = guestProfile?.codeUpdatedAt
    ? new Date(guestProfile.codeUpdatedAt).getTime()
    : 0;
  const nextEligibleMs = lastCodeChangeMs > 0 ? lastCodeChangeMs + COOLDOWN_MS : 0;
  const cooldownRemainingMs = Math.max(0, nextEligibleMs - Date.now());
  const isInsideCooldown = cooldownRemainingMs > 0;
  const remainingDays = Math.ceil(cooldownRemainingMs / (24 * 60 * 60 * 1000));

  const roleLabels: Record<string, string> = {
    normal: copy.roles.normal,
    vip: copy.roles.vip,
    admin: copy.roles.admin,
    developer: copy.roles.developer,
  };

  const handleRefreshCode = async () => {
    if (!guestProfile || !guestToken || refreshingCode) return;
    setRefreshingCode(true);
    setCodeError(null);
    setCodeNotice(null);
    try {
      const res = await fetch(`/api/guests/${guestProfile.id}/refresh-code`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-guest-token': guestToken,
        },
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.guest) {
          onGuestUpdated(data.guest);
        }
        setCodeError(data?.error || 'Could not update your invitation code right now.');
        return;
      }
      if (data?.guest) {
        onGuestUpdated(data.guest);
      }
      setCodeNotice(
        'Your 6-digit personal invitation code has been updated. Your next self-service refresh unlocks in 30 days.'
      );
    } catch {
      setCodeError('Network error while updating your invitation code.');
    } finally {
      setRefreshingCode(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!guestProfile?.inviteCode) return;
    const url = `${window.location.origin}/${guestProfile.inviteCode}`;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
      }
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore copy failure
    }
  };

  const handleSwitchAccount = async (e: FormEvent) => {
    e.preventDefault();
    if (switchMonikaGate) {
      const secret = switchMonikaSecret.trim();
      if (!secret) {
        setSwitchError('Enter the private secret key.');
        return;
      }
      setSwitchLoading(true);
      setSwitchError(null);
      setSwitchSuccess(null);
      try {
        const res = await fetch('/api/guests/monika-unlock', {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ secret }),
        });
        const data = (await res.json()) as GuestLookupResult & { error?: string };
        if (!res.ok) {
          setSwitchError(data?.error || 'Could not unlock account.');
          return;
        }
        if (data.monikaDeviceToken) {
          try {
            window.localStorage.setItem('wedding_monika_device_token', data.monikaDeviceToken);
          } catch {
            // ignore storage errors
          }
        }
        if (data.status !== 'whitelist' || !data.guest) {
          setSwitchError(data?.error || 'Could not switch account.');
          return;
        }
        onSwitchGuest(data);
        setSwitchInput('');
        setSwitchMonikaGate(null);
        setSwitchMonikaSecret('');
        setSwitchSuccess(`Switched session to ${formatPersonName(data.guest.fullName, language)}.`);
      } catch {
        setSwitchError('ERR-503: Network error while switching guest account.');
      } finally {
        setSwitchLoading(false);
      }
      return;
    }

    if (switchPasscodeGate) {
      const cleanedPin = switchPasscodeInput.replace(/\D/g, '').slice(0, 4);
      if (!/^\d{4}$/.test(cleanedPin)) {
        setSwitchError('Enter the 4-digit passcode for this guest account.');
        return;
      }
      setSwitchLoading(true);
      setSwitchError(null);
      setSwitchSuccess(null);
      try {
        const res = await fetch('/api/guests/verify-passcode', {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            guestId: switchPasscodeGate.guestId,
            passcode: cleanedPin,
          }),
        });
        const data = (await res.json().catch(() => null)) as
          | (GuestLookupResult & { error?: string })
          | null;
        if (!res.ok || !data || data.status !== 'whitelist' || !data.guest) {
          setSwitchError(
            data?.error ||
              'Incorrect 4-digit passcode. Contact an Admin or Developer if you need a Passcode Reset.'
          );
          return;
        }
        onSwitchGuest(data);
        setSwitchInput('');
        setSwitchPasscodeGate(null);
        setSwitchPasscodeInput('');
        setSwitchSuccess(
          `Switched session to ${formatPersonName(data.guest.fullName, language)}.`
        );
      } catch {
        setSwitchError('ERR-503: Network error while verifying 4-digit passcode.');
      } finally {
        setSwitchLoading(false);
      }
      return;
    }

    const trimmed = switchInput.trim();
    if (!trimmed) {
      setSwitchError('ERR-101: Enter another 6-digit Unique ID or guest full name.');
      return;
    }

    setSwitchLoading(true);
    setSwitchError(null);
    setSwitchSuccess(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      try {
        const deviceToken = window.localStorage.getItem('wedding_monika_device_token');
        if (deviceToken) headers['x-monika-device-token'] = deviceToken;
      } catch {
        // ignore storage errors
      }
      const res = await fetch('/api/guests/lookup', {
        method: 'POST',
        cache: 'no-store',
        headers,
        body: JSON.stringify({ fullName: trimmed }),
      });
      const data = (await res.json()) as GuestLookupResult & { error?: string };
      if (!res.ok) {
        setSwitchError(data?.error || 'ERR-102: Could not switch account right now.');
        return;
      }
      if (data.monikaGate) {
        setSwitchMonikaGate(data.monikaGate);
        setSwitchMonikaSecret('');
        return;
      }
      if (data.monikaDeviceToken) {
        try {
          window.localStorage.setItem('wedding_monika_device_token', data.monikaDeviceToken);
        } catch {
          // ignore storage errors
        }
      }
      if (data.invalidInviteCode) {
        setSwitchError(copy.portal.invalidCodeError);
        return;
      }
      if (data.ambiguousFirstName) {
        setSwitchError(copy.portal.ambiguousHint);
        return;
      }
      if (data.status === 'blacklist') {
        setSwitchError('ERR-104: This guest account is currently restricted.');
        return;
      }
      if (data.passcodeGate && data.guest) {
        setSwitchPasscodeGate({
          guestId: data.guest.id,
          fullName: data.guest.fullName,
        });
        setSwitchPasscodeInput('');
        setSwitchError(null);
        return;
      }
      if (data.status !== 'whitelist' || !data.guest) {
        setSwitchError('ERR-103: Name or Unique ID was not found on the invited guest list.');
        return;
      }

      onSwitchGuest(data);
      setSwitchInput('');
      setSwitchSuccess(
        `Switched session to ${
          data.guest.isDeveloper
            ? copy.common.developerLabel
            : formatPersonName(data.guest.fullName, language)
        }.`
      );
    } catch {
      setSwitchError('ERR-503: Network error while switching guest account.');
    } finally {
      setSwitchLoading(false);
    }
  };

  const handleSelfPasscodeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!guestProfile || !guestToken || isProtectedAccount || pinSaving) return;

    const cleanedNew = pinNew.replace(/\D/g, '').slice(0, 4);
    const cleanedConfirm = pinConfirm.replace(/\D/g, '').slice(0, 4);
    const cleanedCurrent = pinCurrent.replace(/\D/g, '').slice(0, 4);

    if (guestProfile.hasPasscode && !/^\d{4}$/.test(cleanedCurrent)) {
      setPinError('Enter your current 4-digit passcode first.');
      return;
    }
    if (!/^\d{4}$/.test(cleanedNew)) {
      setPinError('Choose a new 4-digit passcode (0000-9999).');
      return;
    }
    if (cleanedNew !== cleanedConfirm) {
      setPinError('Both new 4-digit passcode fields must match.');
      return;
    }
    if (!guestProfile.hasPasscode && !pinAck) {
      setPinError(
        'Please confirm that you will contact an Admin or Developer if you ever need a Passcode Reset.'
      );
      return;
    }

    setPinSaving(true);
    setPinError(null);
    setPinNotice(null);
    try {
      const res = await fetch('/api/guests/change-passcode', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-guest-token': guestToken,
        },
        body: JSON.stringify({
          currentPasscode: guestProfile.hasPasscode ? cleanedCurrent : undefined,
          newPasscode: cleanedNew,
          confirmedResetPolicy: guestProfile.hasPasscode ? true : pinAck,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setPinError(data?.error || 'Could not update your 4-digit passcode.');
        return;
      }
      if (data?.guest) {
        onGuestUpdated(data.guest as GuestDTO);
      }
      setPinCurrent('');
      setPinNew('');
      setPinConfirm('');
      setPinAck(false);
      setPinNotice(
        guestProfile.hasPasscode
          ? 'Your 4-digit passcode has been updated.'
          : 'Your personal 4-digit passcode is now active!'
      );
    } catch {
      setPinError('Network error while saving your 4-digit passcode.');
    } finally {
      setPinSaving(false);
    }
  };

  const handleDownloadBackupPdf = async () => {
    if (!guestProfile || !guestToken || backupDownloading || isProtectedAccount) return;
    setBackupDownloading(true);
    setBackupError(null);
    setBackupNotice(null);
    try {
      const res = await fetch(`/api/guests/${guestProfile.id}/backup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-guest-token': guestToken,
        },
        body: JSON.stringify({
          settings: {
            isDark,
            designPreset,
            preloadEnabled,
            language: 'en',
          },
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        backup?: AccountBackupPayloadDTO;
        guest?: GuestDTO;
        error?: string;
      } | null;
      if (!res.ok || !data?.backup) {
        setBackupError(data?.error || 'Could not generate your backup PDF right now.');
        return;
      }
      if (data.guest) {
        onGuestUpdated(data.guest);
      }
      downloadUserBackupPdf(data.backup, settings.partnerNames, window.location.origin);
      setBackupNotice(
        `Backup PDF downloaded. Recovery Code: ${data.backup.backupCode} — keep it safe to restore your account & settings anytime.`
      );
    } catch {
      setBackupError('Network error while exporting your backup PDF.');
    } finally {
      setBackupDownloading(false);
    }
  };

  const handleCopyBackupCode = async () => {
    if (!guestProfile?.backupCode) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(guestProfile.backupCode);
      }
      setCopiedBackupCode(true);
      window.setTimeout(() => setCopiedBackupCode(false), 2000);
    } catch {
      // Ignore copy failure
    }
  };

  const handleRequestDeletion = async (e: FormEvent) => {
    e.preventDefault();
    if (!guestProfile || !guestToken || deleteLoading || isProtectedAccount) return;
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/guests/${guestProfile.id}/request-delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-guest-token': guestToken,
        },
        body: JSON.stringify({
          confirmName: deleteConfirmName.trim(),
          confirmCode: deleteConfirmCode.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.guest) {
        setDeleteError(data?.error || 'Could not schedule account deletion.');
        return;
      }
      onGuestUpdated(data.guest);
      setDeleteConfirmOpen(false);
      setDeleteConfirmName('');
      setDeleteConfirmCode('');
    } catch {
      setDeleteError('Network error while scheduling account deletion.');
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleCancelDeletion = async () => {
    if (!guestProfile || !guestToken || deleteLoading) return;
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/guests/${guestProfile.id}/cancel-delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-guest-token': guestToken,
        },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.guest) {
        setDeleteError(data?.error || 'Could not cancel scheduled deletion.');
        return;
      }
      onGuestUpdated(data.guest);
    } catch {
      setDeleteError('Network error while cancelling account deletion.');
    } finally {
      setDeleteLoading(false);
    }
  };

  const pendingDeleteMs = guestProfile?.pendingDeleteAt
    ? Math.max(0, new Date(guestProfile.pendingDeleteAt).getTime() - nowMs)
    : 0;
  const pendingMinutes = Math.floor(pendingDeleteMs / 60000);
  const pendingSeconds = Math.floor((pendingDeleteMs % 60000) / 1000);
  const formattedCountdown = `${String(pendingMinutes).padStart(2, '0')}:${String(pendingSeconds).padStart(2, '0')}`;
  const isDeleteConfirmReady = Boolean(
    guestProfile &&
      deleteConfirmName.trim().toLowerCase() === guestProfile.fullName.trim().toLowerCase() &&
      deleteConfirmCode.trim() === (guestProfile.inviteCode || '')
  );

  const displayName = guestProfile
    ? guestProfile.isDeveloper
      ? copy.common.developerLabel
      : formatPersonName(guestProfile.fullName, language)
    : '';

  return (
    <div className="relative z-10 min-h-screen w-full overflow-x-clip pb-28">
      <header className="sticky top-0 z-30 border-b border-[#E5C28E]/70 bg-white/94 backdrop-blur-md dark:border-[#3D1D22] dark:bg-[#110709]/92">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <HamburgerMenu
              language={language}
              partnerNames={settings.partnerNames}
              activeRoute="account"
              onOpenHome={onOpenHome}
              onOpenLogs={onOpenLogs}
              onOpenCredits={onOpenCredits}
              onOpenAdmin={onOpenAdmin}
            />
            <span className="truncate font-serif text-lg font-medium tracking-tight text-[#2A080C] dark:text-[#FAF2F2]">
              {acc.pageTitle}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? copy.common.lightModeAria : copy.common.darkModeAria}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E5C28E] bg-white text-[#6B0F1A] transition-colors hover:bg-[#FCE7E5] dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#FAF2F2] dark:hover:bg-[#261116] shrink-0"
            >
              {isDark ? <Sun className="h-4 w-4 text-[#C49243]" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        {!isAuthenticated || !guestProfile ? (
          <div className="mx-auto max-w-md rounded-2xl border border-[#dfc8cb] bg-white p-8 text-center shadow-sm dark:border-[#382b2d] dark:bg-[#1c1614]">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#dfc8cb] bg-[#FAF4F2] text-[#63212B] dark:border-[#4b383b] dark:bg-[#281b1e] dark:text-[#E8C1CA]">
              <Lock className="h-6 w-6" />
            </div>
            <h1 className="mt-5 font-serif text-3xl font-medium text-[#1c1917] dark:text-[#f5ede4]">
              {acc.pleaseLogInFirst}
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-[#57534e] dark:text-[#bfb3a9]">
              {acc.pleaseLogInDesc} Open Home from the Hamburger Menu to sign in.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <div>
              <p className="text-xs font-medium tracking-[0.2em] uppercase text-[#63212B] dark:text-[#E8C1CA]">
                {formatPersonName(settings.partnerNames, language, 'formal')} · Account
              </p>
              <h1 className="mt-1.5 font-serif text-3xl font-medium text-[#1c1917] sm:text-4xl dark:text-[#f5ede4]">
                {acc.pageTitle}
              </h1>
              <p className="mt-1.5 text-sm text-[#57534e] dark:text-[#bfb3a9]">
                {acc.pageSubtitle}
              </p>
            </div>

            {/* Profile Avatar & Identity Card */}
            <section className="rounded-2xl border border-[#e5ddd2] bg-white p-6 sm:p-7 dark:border-[#342a27] dark:bg-[#1c1614]">
              <div className="flex flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
                <div className="flex items-center gap-4">
                  <PostCountAvatar
                    name={displayName}
                    avatarData={guestProfile.avatarData}
                    postCount={guestProfile.postCount}
                    roleLabel={roleLabels[guestProfile.role] || copy.roles.normal}
                    size="lg"
                    onEditPfp={onOpenAvatarModal}
                    editPfpLabel={acc.changePfpBtn}
                  />

                  <div className="min-w-0">
                    <h2 className="font-serif text-2xl font-medium text-[#1c1917] dark:text-[#f5ede4]">
                      {displayName}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#57534e] dark:text-[#bfb3a9]">
                      <span className="inline-flex items-center gap-1 font-medium text-[#63212B] dark:text-[#E8C1CA]">
                        <Shield className="h-3.5 w-3.5" />
                        {roleLabels[guestProfile.role] || copy.roles.normal}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {guestProfile.surveySubmitted ? acc.rsvpSubmitted : acc.rsvpPending}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onOpenAvatarModal}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#63212B] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#4e1820] dark:bg-[#984A57] dark:hover:bg-[#7d3944] whitespace-nowrap shrink-0"
                >
                  <Camera className="h-4 w-4" />
                  {acc.changePfpBtn}
                </button>
              </div>
            </section>

            {/* Design Preset Themes Selector */}
            <section className="rounded-2xl border border-[#e5ddd2] bg-white p-6 sm:p-7 dark:border-[#342a27] dark:bg-[#1c1614]">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs font-medium tracking-wider uppercase text-[#78716c] dark:text-[#a89b91]">
                    <Palette className="h-3.5 w-3.5 text-[#63212B] dark:text-[#E8C1CA]" />
                    <span>{acc.designPresetLabel}</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#57534e] dark:text-[#bfb3a9]">
                    {acc.designPresetDesc}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-md border border-[#dfd5c8] bg-[#fdfbf7] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#63212B] dark:border-[#3b302c] dark:bg-[#14100f] dark:text-[#E8C1CA] shrink-0">
                  <Sparkles className="h-3 w-3" />
                  {acc.presets[designPreset].name}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {PRESET_DEFINITIONS.map((preset) => {
                  const selected = designPreset === preset.id;
                  const meta = acc.presets[preset.id];
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onChangeDesignPreset(preset.id)}
                      aria-pressed={selected}
                      className={`group flex flex-col justify-between rounded-xl border p-4 text-left transition-all ${
                        selected
                          ? 'border-[#63212B] bg-[#FAF4F2] ring-2 ring-[#63212B]/25 dark:border-[#E8C1CA] dark:bg-[#281b1e] dark:ring-[#E8C1CA]/25'
                          : 'border-[#e5ddd2] bg-[#fdfbf7] hover:border-[#63212B]/40 hover:bg-white dark:border-[#2c2320] dark:bg-[#14100f] dark:hover:border-[#E8C1CA]/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          {preset.swatches.map((hex) => (
                            <span
                              key={hex}
                              className="h-4 w-4 rounded-full border border-black/15 dark:border-white/20"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        {selected && (
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#63212B] text-white dark:bg-[#E8C1CA] dark:text-[#120f0e]">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </div>

                      <div className="mt-3">
                        <p className="text-sm font-semibold text-[#1c1917] dark:text-[#f5ede4]">
                          {meta.name}
                        </p>
                        <p className="mt-0.5 text-[11px] leading-snug text-[#57534e] dark:text-[#bfb3a9]">
                          {meta.tagline}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Preload Pages & Effects Controller */}
            <section className="rounded-2xl border border-[#e5ddd2] bg-white p-6 sm:p-7 dark:border-[#342a27] dark:bg-[#1c1614]">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <div className="flex items-center gap-2 text-xs font-medium tracking-wider uppercase text-[#78716c] dark:text-[#a89b91]">
                    <Zap className="h-3.5 w-3.5 text-[#63212B] dark:text-[#E8C1CA]" />
                    <span>{acc.preloadPagesLabel}</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#57534e] dark:text-[#bfb3a9]">
                    {acc.preloadPagesDesc}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onTogglePreloadEnabled(!preloadEnabled)}
                    aria-pressed={preloadEnabled}
                    className={`inline-flex h-10 items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      preloadEnabled
                        ? 'border-[#2f6f4e]/35 bg-[#eef6f1] text-[#1f5137] dark:border-[#4ade80]/30 dark:bg-[#143322]/45 dark:text-[#bbf7d0]'
                        : 'border-[#dfd5c8] bg-[#fdfbf7] text-[#57534e] dark:border-[#3b302c] dark:bg-[#14100f] dark:text-[#bfb3a9]'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        preloadEnabled ? 'bg-[#2f6f4e] dark:bg-[#4ade80]' : 'bg-[#a8a29e]'
                      }`}
                    />
                    <span>{preloadEnabled ? acc.preloadEnabled : acc.preloadDisabled}</span>
                  </button>

                  <button
                    type="button"
                    disabled={preloadingActive}
                    onClick={() => void triggerPreloadPages(true)}
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#63212B] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#4e1820] disabled:opacity-60 dark:bg-[#984A57] dark:hover:bg-[#7d3944] whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${preloadingActive ? 'animate-spin' : ''}`} />
                    <span>{preloadingActive ? acc.preloadingNow : acc.runPreloadNow}</span>
                  </button>
                </div>
              </div>

              {(preloadingActive || preloadLastCompleted) && (
                <div className="mt-4 space-y-1.5 border-t border-[#efe7dc] pt-4 dark:border-[#2c2320]">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#efe7dc] dark:bg-[#2a211e]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#63212B] via-[#984A57] to-[#C99F3B] transition-all duration-300"
                      style={{ width: `${preloadProgress}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#57534e] dark:text-[#bfb3a9]">
                    <span>
                      {preloadingActive ? acc.preloadingNow : acc.preloadComplete}
                    </span>
                    <span className="font-mono font-semibold tabular-nums">{preloadProgress}%</span>
                  </div>
                </div>
              )}
            </section>

            {/* Invitation Code & 30-Day Refresh Card */}
            <section className="rounded-2xl border border-[#e5ddd2] bg-white p-6 sm:p-7 dark:border-[#342a27] dark:bg-[#1c1614]">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div>
                  <div className="flex items-center gap-2 text-xs font-medium tracking-wider uppercase text-[#78716c] dark:text-[#a89b91]">
                    <KeyRound className="h-3.5 w-3.5 text-[#63212B] dark:text-[#E8C1CA]" />
                    <span>{acc.codeSectionLabel}</span>
                  </div>
                  <h2 className="mt-1.5 font-serif text-2xl font-medium text-[#1c1917] dark:text-[#f5ede4]">
                    {guestProfile.isDeveloper || guestProfile.isMonika
                      ? acc.codeHiddenDev
                      : `${acc.uniqueIdPrefix} ${guestProfile.inviteCode || '------'}`}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#57534e] dark:text-[#bfb3a9]">
                    {acc.codeCooldownDesc}
                  </p>
                </div>

                {!guestProfile.isDeveloper && !guestProfile.isMonika && guestProfile.inviteCode && (
                  <button
                    type="button"
                    onClick={handleCopyInviteLink}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] px-3.5 text-xs font-medium text-[#1c1917] hover:bg-[#f4ece2] dark:border-[#3b302c] dark:bg-[#14100f] dark:text-[#f5ede4] dark:hover:bg-[#231c1a] whitespace-nowrap shrink-0"
                  >
                    {copiedLink ? <Check className="h-3.5 w-3.5 text-[#2f6f4e]" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedLink ? acc.copiedLink : acc.copyInviteLink}</span>
                  </button>
                )}
              </div>

              <div className="mt-5 flex flex-col justify-between gap-4 border-t border-[#efe7dc] pt-4 sm:flex-row sm:items-center dark:border-[#2c2320]">
                <div className="space-y-1 text-xs text-[#57534e] dark:text-[#bfb3a9]">
                  <p className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-[#8f6c71]" />
                    {guestProfile.codeUpdatedAt ? (
                      <span>
                        {acc.lastRefreshed}{' '}
                        <span className="font-mono tabular-nums">
                          {new Date(guestProfile.codeUpdatedAt).toLocaleDateString()}
                        </span>
                      </span>
                    ) : (
                      <span>{acc.eligibleNow}</span>
                    )}
                  </p>
                  {isInsideCooldown && (
                    <p className="font-medium text-[#b45309] dark:text-[#fbbf24]">
                      {acc.cooldownActive} {remainingDays} {acc.dayWord} ({acc.unlocksOn}{' '}
                      {new Date(nextEligibleMs).toLocaleDateString()})
                    </p>
                  )}
                </div>

                {!guestProfile.isDeveloper && !guestProfile.isMonika && (
                  <button
                    type="button"
                    disabled={refreshingCode || isInsideCooldown}
                    onClick={handleRefreshCode}
                    className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#63212B]/35 bg-[#FAF4F2] px-4 text-xs font-semibold text-[#63212B] transition-colors hover:bg-[#EFE0E2] disabled:cursor-not-allowed disabled:opacity-55 dark:border-[#E8C1CA]/35 dark:bg-[#281b1e] dark:text-[#E8C1CA] dark:hover:bg-[#382328] whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${refreshingCode ? 'animate-spin' : ''}`} />
                    <span>
                      {refreshingCode
                        ? acc.refreshingCode
                        : isInsideCooldown
                          ? `${acc.waitDaysPrefix} (${remainingDays}d)`
                          : acc.changeCodeBtn}
                    </span>
                  </button>
                )}
              </div>

              {codeError && (
                <p className="mt-3 rounded-lg border border-[#dc2626]/25 bg-[#dc2626]/5 px-3.5 py-2.5 text-xs text-[#991b1b] dark:border-[#f87171]/30 dark:bg-[#7f1d1d]/25 dark:text-[#fecaca]">
                  {codeError}
                </p>
              )}
              {codeNotice && (
                <p className="mt-3 rounded-lg border border-[#2f6f4e]/25 bg-[#eef6f1] px-3.5 py-2.5 text-xs text-[#1f5137] dark:border-[#4ade80]/25 dark:bg-[#143322]/40 dark:text-[#bbf7d0]">
                  {codeNotice}
                </p>
              )}
            </section>

            {/* Self-Managed 4-Digit Passcode Card */}
            {!isProtectedAccount && (
              <section className="rounded-2xl border border-[#e5ddd2] bg-white p-6 sm:p-7 dark:border-[#342a27] dark:bg-[#1c1614]">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-medium tracking-wider uppercase text-[#78716c] dark:text-[#a89b91]">
                      <Lock className="h-3.5 w-3.5 text-[#63212B] dark:text-[#E8C1CA]" />
                      <span>4-Digit Passcode (Self-Managed)</span>
                    </div>
                    <h2 className="mt-1.5 font-serif text-xl font-medium text-[#1c1917] dark:text-[#f5ede4]">
                      {guestProfile.hasPasscode
                        ? 'Change Your 4-Digit Passcode'
                        : 'Create Your Own 4-Digit Passcode'}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#57534e] dark:text-[#bfb3a9]">
                      {guestProfile.hasPasscode
                        ? 'Update your personal 4-digit passcode anytime without waiting on an admin.'
                        : 'Set your own 4-digit passcode right here—no admin needed.'}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                      guestProfile.hasPasscode
                        ? 'border-[#2f6f4e]/35 bg-[#eef6f1] text-[#1f5137] dark:border-[#74c69d]/35 dark:bg-[#143322]/45 dark:text-[#bbf7d0]'
                        : 'border-[#d97706]/35 bg-[#fbf6ec] text-[#92400e] dark:border-[#fbbf24]/35 dark:bg-[#451a03]/30 dark:text-[#fde68a]'
                    }`}
                  >
                    {guestProfile.hasPasscode ? 'PIN Active' : 'No PIN Set'}
                  </span>
                </div>

                <form onSubmit={handleSelfPasscodeSubmit} className="mt-4 space-y-3">
                  <div
                    className={`grid grid-cols-1 gap-3 ${
                      guestProfile.hasPasscode ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                    }`}
                  >
                    {guestProfile.hasPasscode && (
                      <div>
                        <label
                          htmlFor="account-current-pin"
                          className="mb-1 block text-xs font-medium text-[#1c1917] dark:text-[#f5ede4]"
                        >
                          Current 4-Digit PIN
                        </label>
                        <input
                          id="account-current-pin"
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          value={pinCurrent}
                          onChange={(e) => {
                            setPinCurrent(e.target.value.replace(/\D/g, '').slice(0, 4));
                            if (pinError) setPinError(null);
                            if (pinNotice) setPinNotice(null);
                          }}
                          placeholder="••••"
                          className="h-10 w-full rounded-xl border border-[#dfd5c8] bg-[#fdfbf7] px-3 text-center font-mono text-base tracking-[0.35em] text-[#1c1917] focus:border-[#63212B] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4]"
                        />
                      </div>
                    )}
                    <div>
                      <label
                        htmlFor="account-new-pin"
                        className="mb-1 block text-xs font-medium text-[#1c1917] dark:text-[#f5ede4]"
                      >
                        {guestProfile.hasPasscode ? 'New 4-Digit PIN' : 'Choose 4-Digit PIN'}
                      </label>
                      <input
                        id="account-new-pin"
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        value={pinNew}
                        onChange={(e) => {
                          setPinNew(e.target.value.replace(/\D/g, '').slice(0, 4));
                          if (pinError) setPinError(null);
                          if (pinNotice) setPinNotice(null);
                        }}
                        placeholder="••••"
                        className="h-10 w-full rounded-xl border border-[#dfd5c8] bg-[#fdfbf7] px-3 text-center font-mono text-base tracking-[0.35em] text-[#1c1917] focus:border-[#63212B] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="account-confirm-pin"
                        className="mb-1 block text-xs font-medium text-[#1c1917] dark:text-[#f5ede4]"
                      >
                        Confirm 4-Digit PIN
                      </label>
                      <input
                        id="account-confirm-pin"
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        value={pinConfirm}
                        onChange={(e) => {
                          setPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 4));
                          if (pinError) setPinError(null);
                          if (pinNotice) setPinNotice(null);
                        }}
                        placeholder="••••"
                        className="h-10 w-full rounded-xl border border-[#dfd5c8] bg-[#fdfbf7] px-3 text-center font-mono text-base tracking-[0.35em] text-[#1c1917] focus:border-[#63212B] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4]"
                      />
                    </div>
                  </div>

                  {!guestProfile.hasPasscode && (
                    <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#efe7dc] bg-[#fdfbf7] p-3 text-xs leading-relaxed text-[#57534e] dark:border-[#2c2320] dark:bg-[#14100f] dark:text-[#bfb3a9]">
                      <input
                        type="checkbox"
                        checked={pinAck}
                        onChange={(e) => {
                          setPinAck(e.target.checked);
                          if (pinError) setPinError(null);
                        }}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[#63212B]"
                      />
                      <span>
                        I confirm that if I ever forget my 4-digit passcode, I will contact an <strong>Admin or Developer</strong> for a Passcode Reset.
                      </span>
                    </label>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={pinSaving}
                      className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#63212B] px-5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      <span>
                        {pinSaving
                          ? 'Saving...'
                          : guestProfile.hasPasscode
                            ? 'Update 4-Digit Passcode'
                            : 'Save My 4-Digit Passcode'}
                      </span>
                    </button>
                  </div>
                </form>

                {pinError && (
                  <p className="mt-3 rounded-lg border border-[#dc2626]/25 bg-[#dc2626]/5 px-3.5 py-2.5 text-xs text-[#991b1b] dark:border-[#f87171]/30 dark:bg-[#7f1d1d]/25 dark:text-[#fecaca]">
                    {pinError}
                  </p>
                )}
                {pinNotice && (
                  <p className="mt-3 rounded-lg border border-[#2f6f4e]/25 bg-[#eef6f1] px-3.5 py-2.5 text-xs text-[#1f5137] dark:border-[#4ade80]/25 dark:bg-[#143322]/40 dark:text-[#bbf7d0]">
                    {pinNotice}
                  </p>
                )}
              </section>
            )}

            {/* Preferences & Session Actions */}
            <section className="rounded-2xl border border-[#e5ddd2] bg-white p-6 sm:p-7 dark:border-[#342a27] dark:bg-[#1c1614]">
              <h2 className="font-serif text-xl font-medium text-[#1c1917] dark:text-[#f5ede4]">
                {acc.preferencesHeading}
              </h2>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[#efe7dc] bg-[#fdfbf7] p-4 dark:border-[#2c2320] dark:bg-[#14100f]">
                  <div>
                    <p className="text-xs font-semibold text-[#1c1917] dark:text-[#f5ede4]">
                      {acc.languageLabel}
                    </p>
                    <p className="text-[11px] text-[#78716c] dark:text-[#a89b91]">
                      English Only
                    </p>
                  </div>
                  <span className="inline-flex h-9 items-center rounded-lg border border-[#dfd5c8] bg-white px-3 text-xs font-medium text-[#1c1917] dark:border-[#3b302c] dark:bg-[#1c1614] dark:text-[#f5ede4]">
                    EN
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-xl border border-[#efe7dc] bg-[#fdfbf7] p-4 dark:border-[#2c2320] dark:bg-[#14100f]">
                  <div>
                    <p className="text-xs font-semibold text-[#1c1917] dark:text-[#f5ede4]">
                      {acc.themeModeLabel}
                    </p>
                    <p className="text-[11px] text-[#78716c] dark:text-[#a89b91]">
                      {isDark ? acc.darkInk : acc.warmParchment}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#dfd5c8] bg-white px-3.5 text-xs font-medium text-[#1c1917] hover:bg-[#f6efe6] dark:border-[#3b302c] dark:bg-[#1c1614] dark:text-[#f5ede4] dark:hover:bg-[#2a211e] whitespace-nowrap shrink-0"
                  >
                    {isDark ? <Sun className="h-3.5 w-3.5 text-[#e6b89c]" /> : <Moon className="h-3.5 w-3.5" />}
                    <span>{isDark ? copy.nav.lightMode : copy.nav.darkMode}</span>
                  </button>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#efe7dc] pt-4 dark:border-[#2c2320]">
                <span className="text-xs text-[#78716c] dark:text-[#a89b91]">
                  Use the Hamburger Menu to return to the portal or switch pages.
                </span>

                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#dc2626]/30 bg-[#fef2f2] px-4 text-xs font-semibold text-[#991b1b] hover:bg-[#fee2e2] dark:border-[#f87171]/30 dark:bg-[#7f1d1d]/30 dark:text-[#fca5a5] dark:hover:bg-[#7f1d1d]/50 whitespace-nowrap shrink-0"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{acc.signOutBtn}</span>
                </button>
              </div>
            </section>

            {/* Switch Account Card (relocated from top header) */}
            <section className="rounded-2xl border border-[#e5ddd2] bg-white p-6 sm:p-7 dark:border-[#342a27] dark:bg-[#1c1614]">
              <div className="flex items-center gap-2 text-xs font-medium tracking-wider uppercase text-[#78716c] dark:text-[#a89b91]">
                <Users className="h-3.5 w-3.5 text-[#63212B] dark:text-[#E8C1CA]" />
                <span>Switch Account</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#57534e] dark:text-[#bfb3a9]">
                Sign in as another invited guest using their 6-digit Unique ID or First &amp; Last Name without leaving Account Settings.
              </p>

              <form onSubmit={handleSwitchAccount} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                {switchMonikaGate ? (
                  <>
                    <input
                      type="password"
                      value={switchMonikaSecret}
                      onChange={(e) => {
                        setSwitchMonikaSecret(e.target.value);
                        if (switchError) setSwitchError(null);
                      }}
                      placeholder={
                        switchMonikaGate === 'claim'
                          ? 'Set Monika secret key (6+ chars)...'
                          : 'Enter Monika secret key...'
                      }
                      className="h-10 min-w-0 flex-1 rounded-xl border border-[#dfd5c8] bg-[#fdfbf7] px-3.5 text-sm text-[#1c1917] placeholder:text-[#a8a29e] focus:border-[#63212B] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4] dark:placeholder:text-[#7a6f67]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setSwitchMonikaGate(null);
                        setSwitchMonikaSecret('');
                        setSwitchError(null);
                      }}
                      className="inline-flex h-10 items-center justify-center rounded-xl border border-[#dfd5c8] px-3.5 text-xs font-medium text-[#57534e] hover:bg-[#f6efe6] dark:border-[#3b302c] dark:text-[#cfc3b8]"
                    >
                      Back
                    </button>
                  </>
                ) : switchPasscodeGate ? (
                  <>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      autoFocus
                      value={switchPasscodeInput}
                      onChange={(e) => {
                        setSwitchPasscodeInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                        if (switchError) setSwitchError(null);
                      }}
                      placeholder={`4-digit PIN for ${switchPasscodeGate.fullName}...`}
                      className="h-10 min-w-0 flex-1 rounded-xl border border-[#dfd5c8] bg-[#fdfbf7] px-3.5 font-mono text-sm tracking-[0.35em] text-[#1c1917] placeholder:font-sans placeholder:tracking-normal placeholder:text-[#a8a29e] focus:border-[#63212B] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4] dark:placeholder:text-[#7a6f67]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setSwitchPasscodeGate(null);
                        setSwitchPasscodeInput('');
                        setSwitchError(null);
                      }}
                      className="inline-flex h-10 items-center justify-center rounded-xl border border-[#dfd5c8] px-3.5 text-xs font-medium text-[#57534e] hover:bg-[#f6efe6] dark:border-[#3b302c] dark:text-[#cfc3b8]"
                    >
                      Back
                    </button>
                  </>
                ) : (
                  <input
                    type="text"
                    value={switchInput}
                    onChange={(e) => {
                      setSwitchInput(e.target.value);
                      if (switchError) setSwitchError(null);
                      if (switchSuccess) setSwitchSuccess(null);
                    }}
                    placeholder="Enter 6-digit Unique ID or Guest Name..."
                    className="h-10 min-w-0 flex-1 rounded-xl border border-[#dfd5c8] bg-[#fdfbf7] px-3.5 text-sm text-[#1c1917] placeholder:text-[#a8a29e] focus:border-[#63212B] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4] dark:placeholder:text-[#7a6f67]"
                  />
                )}
                <button
                  type="submit"
                  disabled={switchLoading}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#63212B] px-5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <span>
                    {switchLoading
                      ? 'Switching...'
                      : switchMonikaGate || switchPasscodeGate
                        ? 'Unlock & Switch'
                        : 'Switch Account'}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </form>

              {switchError && (
                <p className="mt-3 flex items-center gap-2 rounded-lg border border-[#dc2626]/25 bg-[#dc2626]/5 px-3.5 py-2.5 text-xs text-[#991b1b] dark:border-[#f87171]/30 dark:bg-[#7f1d1d]/25 dark:text-[#fecaca]">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{switchError}</span>
                </p>
              )}

              {switchSuccess && (
                <p className="mt-3 flex items-center gap-2 rounded-lg border border-[#2f6f4e]/25 bg-[#eef6f1] px-3.5 py-2.5 text-xs text-[#1f5137] dark:border-[#4ade80]/25 dark:bg-[#143322]/40 dark:text-[#bbf7d0]">
                  <Check className="h-4 w-4 shrink-0" />
                  <span>{switchSuccess}</span>
                </p>
              )}
            </section>

            {/* Downloadable Backup PDF (User Settings + Simple Recovery Code) */}
            {!isProtectedAccount && (
              <section className="rounded-2xl border border-[#e5ddd2] bg-white p-6 sm:p-7 dark:border-[#342a27] dark:bg-[#1c1614]">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-medium tracking-wider uppercase text-[#78716c] dark:text-[#a89b91]">
                      <Download className="h-3.5 w-3.5 text-[#63212B] dark:text-[#E8C1CA]" />
                      <span>Account Backup &amp; Recovery PDF</span>
                    </div>
                    <h2 className="mt-1.5 font-serif text-xl font-medium text-[#1c1917] dark:text-[#f5ede4]">
                      Save Your Settings &amp; Simple Recovery Code
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#57534e] dark:text-[#bfb3a9]">
                      Download a PDF containing your theme, design preset, preload preferences, and a simple recovery code so you can restore your account even if it is accidentally deleted.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={backupDownloading}
                    onClick={handleDownloadBackupPdf}
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#63212B] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#4e1820] disabled:opacity-60 dark:bg-[#984A57] dark:hover:bg-[#7d3944] whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{backupDownloading ? 'Preparing PDF...' : 'Download Backup (.pdf)'}</span>
                  </button>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#efe7dc] bg-[#fdfbf7] px-4 py-3 dark:border-[#2c2320] dark:bg-[#14100f]">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[#78716c] dark:text-[#a89b91]">
                      Simple Recovery Code
                    </p>
                    <p className="mt-0.5 font-mono text-lg font-bold tracking-[0.2em] text-[#63212B] dark:text-[#F3B6BE]">
                      {guestProfile.backupCode || 'TAP DOWNLOAD'}
                    </p>
                  </div>
                  {guestProfile.backupCode && (
                    <button
                      type="button"
                      onClick={handleCopyBackupCode}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#dfd5c8] bg-white px-3 text-xs font-medium text-[#1c1917] hover:bg-[#f6efe6] dark:border-[#3b302c] dark:bg-[#1c1614] dark:text-[#f5ede4] whitespace-nowrap shrink-0"
                    >
                      {copiedBackupCode ? (
                        <Check className="h-3.5 w-3.5 text-[#2f6f4e]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedBackupCode ? 'Copied Code' : 'Copy Code'}</span>
                    </button>
                  )}
                </div>

                {backupError && (
                  <p className="mt-3 rounded-lg border border-[#dc2626]/25 bg-[#dc2626]/5 px-3.5 py-2.5 text-xs text-[#991b1b] dark:border-[#f87171]/30 dark:bg-[#7f1d1d]/25 dark:text-[#fecaca]">
                    {backupError}
                  </p>
                )}
                {backupNotice && (
                  <p className="mt-3 rounded-lg border border-[#2f6f4e]/25 bg-[#eef6f1] px-3.5 py-2.5 text-xs text-[#1f5137] dark:border-[#4ade80]/25 dark:bg-[#143322]/40 dark:text-[#bbf7d0]">
                    {backupNotice}
                  </p>
                )}
              </section>
            )}

            {/* Delete Account (Name + Shown 6-Digit Code Confirmation & 10-Min Delay) */}
            {!isProtectedAccount && (
              <section className="rounded-2xl border border-[#dc2626]/30 bg-white p-6 sm:p-7 dark:border-[#f87171]/30 dark:bg-[#1c1614]">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold tracking-wider uppercase text-[#991b1b] dark:text-[#fca5a5]">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>Delete Account</span>
                    </div>
                    <h2 className="mt-1.5 font-serif text-xl font-medium text-[#1c1917] dark:text-[#f5ede4]">
                      {guestProfile.pendingDeleteAt
                        ? 'Account Deletion Scheduled (10-Minute Grace Period)'
                        : 'Remove Your Guest Account'}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#57534e] dark:text-[#bfb3a9]">
                      {guestProfile.pendingDeleteAt
                        ? 'Your account will be deleted when the timer reaches 00:00. You can cancel anytime before then, or use your Backup PDF recovery code afterward.'
                        : 'Deleting your account requires typing your Name and shown 6-digit Unique ID, followed by a 10-minute delay before full deletion completes.'}
                    </p>
                  </div>

                  {!guestProfile.pendingDeleteAt && !deleteConfirmOpen && (
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteConfirmOpen(true);
                        setDeleteConfirmName('');
                        setDeleteConfirmCode('');
                        setDeleteError(null);
                      }}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#dc2626]/40 bg-[#fef2f2] px-4 text-xs font-semibold text-[#991b1b] transition-colors hover:bg-[#fee2e2] dark:border-[#f87171]/35 dark:bg-[#7f1d1d]/30 dark:text-[#fca5a5] dark:hover:bg-[#7f1d1d]/50 whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete Account</span>
                    </button>
                  )}
                </div>

                {guestProfile.pendingDeleteAt ? (
                  <div className="mt-5 rounded-xl border border-[#dc2626]/35 bg-[#fef2f2] p-4 dark:border-[#f87171]/35 dark:bg-[#7f1d1d]/20">
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#991b1b] dark:text-[#fca5a5]">
                          Time Remaining Until Full Deletion
                        </p>
                        <p className="mt-1 font-mono text-3xl font-bold tabular-nums text-[#7f1d1d] dark:text-[#fecaca]">
                          {pendingDeleteMs > 0 ? formattedCountdown : 'Finalizing...'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={backupDownloading}
                          onClick={handleDownloadBackupPdf}
                          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#dfd5c8] bg-white px-3.5 text-xs font-semibold text-[#1c1917] hover:bg-[#f6efe6] dark:border-[#3b302c] dark:bg-[#1c1614] dark:text-[#f5ede4] whitespace-nowrap shrink-0"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Save Backup (.pdf)</span>
                        </button>
                        <button
                          type="button"
                          disabled={deleteLoading}
                          onClick={handleCancelDeletion}
                          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#2f6f4e] px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60 whitespace-nowrap shrink-0"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>{deleteLoading ? 'Cancelling...' : 'Cancel Deletion'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : deleteConfirmOpen ? (
                  <form
                    onSubmit={handleRequestDeletion}
                    className="mt-5 space-y-4 rounded-xl border border-[#dc2626]/25 bg-[#fff8f8] p-4 sm:p-5 dark:border-[#f87171]/25 dark:bg-[#140d0e]"
                  >
                    <div className="rounded-lg border border-[#e5ddd2] bg-white px-3.5 py-3 text-xs dark:border-[#3b302c] dark:bg-[#1c1614]">
                      <p className="font-semibold text-[#1c1917] dark:text-[#f5ede4]">
                        Type both details shown below to confirm deletion:
                      </p>
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <span className="text-[11px] uppercase tracking-wider text-[#78716c] dark:text-[#a89b91]">
                            Your Name
                          </span>
                          <p className="mt-0.5 font-medium text-[#63212B] dark:text-[#F3B6BE]">
                            {guestProfile.fullName}
                          </p>
                        </div>
                        <div>
                          <span className="text-[11px] uppercase tracking-wider text-[#78716c] dark:text-[#a89b91]">
                            Your 6-Digit Code
                          </span>
                          <p className="mt-0.5 font-mono text-sm font-bold tracking-widest text-[#63212B] dark:text-[#F3B6BE]">
                            {guestProfile.inviteCode || '------'}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="delete-confirm-name"
                          className="mb-1 block text-xs font-medium text-[#1c1917] dark:text-[#f5ede4]"
                        >
                          Confirm Full Name
                        </label>
                        <input
                          id="delete-confirm-name"
                          type="text"
                          value={deleteConfirmName}
                          onChange={(e) => {
                            setDeleteConfirmName(e.target.value);
                            if (deleteError) setDeleteError(null);
                          }}
                          placeholder={guestProfile.fullName}
                          className="h-10 w-full rounded-xl border border-[#dfd5c8] bg-white px-3 text-sm text-[#1c1917] placeholder:text-[#a8a29e] focus:border-[#dc2626] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="delete-confirm-code"
                          className="mb-1 block text-xs font-medium text-[#1c1917] dark:text-[#f5ede4]"
                        >
                          Confirm 6-Digit Code
                        </label>
                        <input
                          id="delete-confirm-code"
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={deleteConfirmCode}
                          onChange={(e) => {
                            setDeleteConfirmCode(e.target.value);
                            if (deleteError) setDeleteError(null);
                          }}
                          placeholder={guestProfile.inviteCode || '6-digit code'}
                          className="h-10 w-full rounded-xl border border-[#dfd5c8] bg-white px-3 font-mono text-sm tracking-widest text-[#1c1917] placeholder:text-[#a8a29e] focus:border-[#dc2626] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteConfirmOpen(false);
                          setDeleteError(null);
                        }}
                        className="inline-flex h-10 items-center rounded-xl border border-[#dfd5c8] bg-white px-4 text-xs font-medium text-[#57534e] hover:bg-[#f6efe6] dark:border-[#3b302c] dark:bg-[#1c1614] dark:text-[#cfc3b8]"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={!isDeleteConfirmReady || deleteLoading}
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#b91c1c] px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>
                          {deleteLoading
                            ? 'Scheduling...'
                            : 'Confirm Delete (10-Min Delay)'}
                        </span>
                      </button>
                    </div>
                  </form>
                ) : null}

                {deleteError && (
                  <p className="mt-3 rounded-lg border border-[#dc2626]/25 bg-[#dc2626]/5 px-3.5 py-2.5 text-xs text-[#991b1b] dark:border-[#f87171]/30 dark:bg-[#7f1d1d]/25 dark:text-[#fecaca]">
                    {deleteError}
                  </p>
                )}
              </section>
            )}
          </div>
        )}

        <div className="mt-10">
          <PortalFooter
            venueLine={settings.footerVenueLine}
            language={language}
            onOpenLogs={onOpenLogs}
            onOpenCredits={onOpenCredits}
          />
        </div>
      </main>
    </div>
  );
}
